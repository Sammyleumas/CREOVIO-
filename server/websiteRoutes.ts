import { randomUUID } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSignedDownloadUrl } from './supabaseStorage.ts';
import { hashIpAddress } from './fileSecurity.ts';
import { resolveProjectTeamAccess, trackAnalyticsEvent } from './teamAuth.ts';
import { hydrateClientDeliverables } from './clientPortalRoutes.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

const RESERVED_SLUGS = new Set([
  'auth',
  'onboarding',
  'workspace',
  'guest',
  'api',
  'admin',
  'login',
  'signup',
  'p',
]);

const ALLOWED_TEMPLATES = new Set([
  'photography',
  'videography',
  'graphic_design',
  'brand_identity',
  'web_design_dev',
]);

const ALLOWED_MEDIA_ROLES = new Set([
  'hero',
  'gallery',
  'video',
  'poster',
  'bts',
  'mockup',
  'before_image',
  'after_image',
  'logo_primary',
  'logo_secondary',
  'brand_mark',
  'brand_pattern',
  'brand_guideline',
  'screenshot',
  'handover_doc',
  'social_og',
]);

const BROWSER_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const BROWSER_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/ogg']);

export interface WebsiteAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface WebsiteRouterDeps {
  getSupabaseForRequest: (req: WebsiteAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  getSupabasePublicClient: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: WebsiteAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function sanitizeSafeUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function slugifyCandidate(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'project-site'}-${Math.random().toString(36).slice(2, 6)}`;
}

function validateSlug(raw: unknown): { slug?: string; error?: string } {
  if (typeof raw !== 'string') {
    return { error: 'Project website slug is required.' };
  }
  const clean = raw.trim().toLowerCase();
  if (!SLUG_RE.test(clean)) {
    return {
      error:
        'Slug must be 3-80 characters using lowercase letters, numbers, and hyphens (cannot start or end with a hyphen).',
    };
  }
  if (RESERVED_SLUGS.has(clean)) {
    return { error: `"${clean}" is reserved and cannot be used as a public project URL.` };
  }
  return { slug: clean };
}

async function resolveWebsiteProjectAccess(
  client: SupabaseClient,
  projectId: string,
  userId: string
): Promise<{
  project: Record<string, unknown>;
  workspace: Record<string, unknown>;
  canManage: boolean;
} | null> {
  const access = await resolveProjectTeamAccess(client, projectId, userId);
  if (!access) return null;
  return {
    project: access.project,
    workspace: access.workspace,
    canManage: access.canEdit,
  };
}

export async function hydrateWebsiteMedia(
  client: SupabaseClient,
  mediaRows: Array<Record<string, unknown>>
): Promise<Array<Record<string, unknown>>> {
  if (mediaRows.length === 0) return [];
  const fileIds = Array.from(new Set(mediaRows.map((m) => String(m.file_id)).filter(Boolean)));

  const [{ data: files }, { data: derivatives }] = await Promise.all([
    client
      .from('project_files')
      .select(
        'id, original_filename, display_name, file_extension, mime_type, file_size_bytes, file_category, storage_status, storage_key, deleted_at'
      )
      .in('id', fileIds)
      .is('deleted_at', null),
    client
      .from('file_derivatives')
      .select('original_file_id, derivative_type, storage_key, mime_type, processing_status')
      .in('original_file_id', fileIds)
      .eq('processing_status', 'ready'),
  ]);

  const fileMap = new Map<string, Record<string, unknown>>();
  for (const f of files ?? []) {
    fileMap.set(String(f.id), f as Record<string, unknown>);
  }

  const derivMap = new Map<string, Array<Record<string, unknown>>>();
  for (const d of derivatives ?? []) {
    const key = String(d.original_file_id);
    const list = derivMap.get(key) ?? [];
    list.push(d as Record<string, unknown>);
    derivMap.set(key, list);
  }

  const hydrated = await Promise.all(
    mediaRows.map(async (row) => {
      const file = fileMap.get(String(row.file_id));
      if (!file) {
        return { ...row, file: undefined };
      }

      const mime = String(file.mime_type || '').toLowerCase();
      const fileDerivs = derivMap.get(String(file.id)) ?? [];

      const imageDeriv =
        fileDerivs.find((d) => d.derivative_type === 'image_preview') ||
        fileDerivs.find((d) => d.derivative_type === 'thumbnail') ||
        fileDerivs.find((d) => d.derivative_type === 'pdf_preview');
      const videoDeriv = fileDerivs.find((d) => d.derivative_type === 'video_preview');
      const posterDeriv = fileDerivs.find((d) => d.derivative_type === 'video_poster');

      let previewUrl: string | null = null;
      let posterUrl: string | null = null;
      let isBrowserPlayableVideo = BROWSER_VIDEO_MIMES.has(mime);

      const origName = String(file.original_filename || 'preview');

      if (videoDeriv && typeof videoDeriv.storage_key === 'string') {
        const signed = await createSignedDownloadUrl(client, {
          storagePath: videoDeriv.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = signed.url;
        isBrowserPlayableVideo = true;
      } else if (imageDeriv && typeof imageDeriv.storage_key === 'string') {
        const signed = await createSignedDownloadUrl(client, {
          storagePath: imageDeriv.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = signed.url;
      } else if (
        typeof file.storage_key === 'string' &&
        (BROWSER_IMAGE_MIMES.has(mime) || BROWSER_VIDEO_MIMES.has(mime) || mime === 'application/pdf')
      ) {
        const signed = await createSignedDownloadUrl(client, {
          storagePath: file.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = signed.url;
      }

      if (posterDeriv && typeof posterDeriv.storage_key === 'string') {
        const signedPoster = await createSignedDownloadUrl(client, {
          storagePath: posterDeriv.storage_key,
          originalFilename: `${origName}-poster`,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        posterUrl = signedPoster.url;
      }

      return {
        ...row,
        file: {
          id: file.id,
          original_filename: file.original_filename,
          display_name: file.display_name || file.original_filename,
          file_extension: file.file_extension,
          mime_type: file.mime_type,
          file_size_bytes: file.file_size_bytes,
          file_category: file.file_category,
          storage_status: file.storage_status,
          preview_url: previewUrl,
          poster_url: posterUrl,
          is_browser_playable_video: isBrowserPlayableVideo,
          has_preview_derivative: Boolean(imageDeriv || videoDeriv || posterDeriv),
        },
      };
    })
  );

  return hydrated;
}

export function createWebsiteRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  getSupabasePublicClient,
  requireSupabaseUser,
}: WebsiteRouterDeps) {
  const router = Router();

  // 1. Get Project Website Bundle
  router.get('/projects/:projectId/website', requireSupabaseUser, async (req: WebsiteAuthRequest, res) => {
    const client = getSupabaseForRequest(req);
    if (!client || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
    if (!accessCtx) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }

    const { data: website, error: websiteErr } = await client
      .from('project_websites')
      .select('*')
      .eq('project_id', projectId)
      .maybeSingle();

    if (websiteErr) {
      if (websiteErr.code === 'PGRST205') {
        res.status(503).json({
          error:
            'Phase 4 tables (project_websites) are not initialized yet. Run migration 0004_phase4_project_website_builder.sql in Supabase SQL Editor.',
        });
        return;
      }
      res.status(500).json({ error: websiteErr.message });
      return;
    }

    if (!website) {
      res.json({
        status: 'not_created',
        website: null,
        sections: [],
        media: [],
        publicationLogs: [],
      });
      return;
    }

    const [{ data: sections }, { data: mediaRows }, { data: logs }] = await Promise.all([
      client
        .from('website_sections')
        .select('*')
        .eq('website_id', website.id)
        .order('sort_order', { ascending: true }),
      client
        .from('website_media')
        .select('*')
        .eq('website_id', website.id)
        .order('sort_order', { ascending: true }),
      client
        .from('website_publication_logs')
        .select('*')
        .eq('website_id', website.id)
        .order('published_at', { ascending: false })
        .limit(20),
    ]);

    const hydratedMedia = await hydrateWebsiteMedia(
      client,
      (mediaRows ?? []) as Array<Record<string, unknown>>
    );

    res.json({
      status: website.website_status,
      website,
      sections: sections ?? [],
      media: hydratedMedia,
      publicationLogs: logs ?? [],
    });
  });

  // 2. Initialize Project Website with Chosen Template
  router.post('/projects/:projectId/website', requireSupabaseUser, async (req: WebsiteAuthRequest, res) => {
    const client = getSupabaseForRequest(req);
    if (!client || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
    if (!accessCtx) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }
    if (!accessCtx.canManage) {
      res.status(403).json({ error: 'You do not have permission to build a website for this project.' });
      return;
    }

    const { data: existing } = await client
      .from('project_websites')
      .select('id')
      .eq('project_id', projectId)
      .maybeSingle();

    if (existing) {
      res.status(409).json({ error: 'A website already exists for this project.' });
      return;
    }

    const {
      templateType,
      websiteTitle,
      websiteDescription,
      slug: requestedSlug,
      themeSettings,
      layoutSettings,
      seoSettings,
      brandProfile,
      sections,
    } = req.body ?? {};

    const cleanTemplate = ALLOWED_TEMPLATES.has(String(templateType))
      ? String(templateType)
      : 'photography';

    const rawTitle =
      typeof websiteTitle === 'string' && websiteTitle.trim()
        ? websiteTitle.trim().slice(0, 140)
        : String(accessCtx.project.title || 'Project Presentation');

    let finalSlug = slugifyCandidate(rawTitle);
    if (typeof requestedSlug === 'string' && requestedSlug.trim()) {
      const check = validateSlug(requestedSlug);
      if (check.error) {
        res.status(400).json({ error: check.error });
        return;
      }
      finalSlug = check.slug!;
    }

    // Ensure unique slug
    const { data: slugCollision } = await client
      .from('project_websites')
      .select('id')
      .eq('slug', finalSlug)
      .maybeSingle();
    if (slugCollision) {
      finalSlug = slugifyCandidate(rawTitle);
    }

    const { data: created, error: createErr } = await client
      .from('project_websites')
      .insert({
        project_id: projectId,
        workspace_id: accessCtx.workspace.id,
        template_type: cleanTemplate,
        slug: finalSlug,
        website_title: rawTitle,
        website_description:
          typeof websiteDescription === 'string'
            ? websiteDescription.trim().slice(0, 1000)
            : String(accessCtx.project.description || ''),
        website_status: 'draft',
        theme_settings: themeSettings && typeof themeSettings === 'object' ? themeSettings : {},
        layout_settings: layoutSettings && typeof layoutSettings === 'object' ? layoutSettings : {},
        seo_settings: seoSettings && typeof seoSettings === 'object' ? seoSettings : {},
        brand_profile: brandProfile && typeof brandProfile === 'object' ? brandProfile : {},
        created_by: req.authUser.id,
      })
      .select('*')
      .single();

    if (createErr || !created) {
      res.status(500).json({ error: createErr?.message || 'Failed to initialize project website.' });
      return;
    }

    let insertedSections: unknown[] = [];
    if (Array.isArray(sections) && sections.length > 0) {
      const rows = sections.map((sec: Record<string, unknown>, idx: number) => ({
        id: typeof sec.id === 'string' && UUID_RE.test(sec.id) ? sec.id : randomUUID(),
        website_id: created.id,
        section_type: String(sec.section_type || 'custom_text').slice(0, 64),
        section_title: String(sec.section_title || 'Section').slice(0, 140),
        section_content:
          sec.section_content && typeof sec.section_content === 'object' ? sec.section_content : {},
        display_settings:
          sec.display_settings && typeof sec.display_settings === 'object' ? sec.display_settings : {},
        is_visible: sec.is_visible !== false,
        sort_order: idx,
      }));
      const { data: secRows } = await client.from('website_sections').insert(rows).select('*');
      insertedSections = secRows ?? [];
    }

    res.status(201).json({
      status: created.website_status,
      website: created,
      sections: insertedSections,
      media: [],
      publicationLogs: [],
    });
  });

  // 3. Check Slug Availability
  router.get('/projects/:projectId/website/check-slug', requireSupabaseUser, async (req: WebsiteAuthRequest, res) => {
    const client = getSupabaseForRequest(req);
    if (!client || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
    if (!accessCtx) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }

    const check = validateSlug(req.query.slug);
    if (check.error) {
      res.json({ available: false, reason: check.error });
      return;
    }

    const { data: existing } = await client
      .from('project_websites')
      .select('id, project_id')
      .eq('slug', check.slug!)
      .maybeSingle();

    const { data: shareExisting } = await client
      .from('project_shares')
      .select('id, project_id')
      .eq('share_slug', check.slug!)
      .maybeSingle();

    const takenByOther =
      (existing && existing.project_id !== projectId) ||
      (shareExisting && shareExisting.project_id !== projectId);

    res.json({
      available: !takenByOther,
      slug: check.slug,
      reason: takenByOther ? 'This URL slug is already claimed by another project.' : null,
    });
  });

  // 4. Save Draft Settings, Theme, Layout, SEO & Slug
  router.patch('/projects/:projectId/website', requireSupabaseUser, async (req: WebsiteAuthRequest, res) => {
    const client = getSupabaseForRequest(req);
    if (!client || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
    if (!accessCtx) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }
    if (!accessCtx.canManage) {
      res.status(403).json({ error: 'You do not have permission to edit this website.' });
      return;
    }

    const { data: website } = await client
      .from('project_websites')
      .select('*')
      .eq('project_id', projectId)
      .maybeSingle();

    if (!website) {
      res.status(404).json({ error: 'Project website has not been initialized yet.' });
      return;
    }

    const updates: Record<string, unknown> = {};
    const body = req.body ?? {};

    if (typeof body.websiteTitle === 'string') {
      const t = body.websiteTitle.trim();
      if (t.length < 2 || t.length > 140) {
        res.status(400).json({ error: 'Website title must be between 2 and 140 characters.' });
        return;
      }
      updates.website_title = t;
    }

    if (typeof body.websiteDescription === 'string') {
      updates.website_description = body.websiteDescription.trim().slice(0, 1200);
    }

    if (typeof body.slug === 'string') {
      const check = validateSlug(body.slug);
      if (check.error) {
        res.status(400).json({ error: check.error });
        return;
      }
      const { data: existing } = await client
        .from('project_websites')
        .select('id')
        .eq('slug', check.slug!)
        .neq('id', website.id)
        .maybeSingle();

      if (existing) {
        res.status(409).json({ error: 'This URL slug is already in use by another project.' });
        return;
      }
      updates.slug = check.slug;
    }

    if (typeof body.websiteStatus === 'string') {
      if (['draft', 'ready_to_publish'].includes(body.websiteStatus) && website.website_status !== 'published') {
        updates.website_status = body.websiteStatus;
      }
    }

    if (body.themeSettings && typeof body.themeSettings === 'object') {
      const ts = body.themeSettings as Record<string, unknown>;
      updates.theme_settings = {
        ...((website.theme_settings as Record<string, unknown>) || {}),
        ...ts,
        primaryColor: sanitizeColor(ts.primaryColor, '#171918'),
        secondaryColor: sanitizeColor(ts.secondaryColor, '#4F544F'),
        backgroundColor: sanitizeColor(ts.backgroundColor, '#F7F7F4'),
        surfaceColor: sanitizeColor(ts.surfaceColor, '#FFFFFF'),
        textColor: sanitizeColor(ts.textColor, '#171918'),
        accentColor: sanitizeColor(ts.accentColor, '#B7D96C'),
      };
    }

    if (body.layoutSettings && typeof body.layoutSettings === 'object') {
      updates.layout_settings = body.layoutSettings;
    }

    if (body.seoSettings && typeof body.seoSettings === 'object') {
      const seo = body.seoSettings as Record<string, unknown>;
      updates.seo_settings = {
        pageTitle: String(seo.pageTitle || '').trim().slice(0, 140),
        metaDescription: String(seo.metaDescription || '').trim().slice(0, 300),
        ogTitle: String(seo.ogTitle || '').trim().slice(0, 140),
        ogDescription: String(seo.ogDescription || '').trim().slice(0, 300),
        socialImageMediaId:
          typeof seo.socialImageMediaId === 'string' && UUID_RE.test(seo.socialImageMediaId)
            ? seo.socialImageMediaId
            : null,
        socialImageUrl: null,
        canonicalUrl: sanitizeSafeUrl(seo.canonicalUrl),
      };
    }

    if (body.brandProfile && typeof body.brandProfile === 'object') {
      const bp = body.brandProfile as Record<string, unknown>;
      updates.brand_profile = {
        creatorName: String(bp.creatorName || '').trim().slice(0, 100),
        studioName: String(bp.studioName || '').trim().slice(0, 100),
        creatorBio: String(bp.creatorBio || '').trim().slice(0, 1000),
        contactEmail: String(bp.contactEmail || '').trim().slice(0, 140),
        contactWebsite: sanitizeSafeUrl(bp.contactWebsite),
        location: String(bp.location || '').trim().slice(0, 120),
        projectDate: String(bp.projectDate || '').trim().slice(0, 80),
      };
    }

    if (Object.keys(updates).length === 0) {
      res.json({ website });
      return;
    }

    const { data: updated, error: updateErr } = await client
      .from('project_websites')
      .update(updates)
      .eq('id', website.id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      res.status(500).json({ error: updateErr?.message || 'Failed to save website draft.' });
      return;
    }

    res.json({ website: updated });
  });

  // 5. Sync Sections (Add, Edit, Delete, Hide/Show, Duplicate, Reorder)
  router.put('/projects/:projectId/website/sections', requireSupabaseUser, async (req: WebsiteAuthRequest, res) => {
    const client = getSupabaseForRequest(req);
    if (!client || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
    if (!accessCtx) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }
    if (!accessCtx.canManage) {
      res.status(403).json({ error: 'You do not have permission to edit sections.' });
      return;
    }

    const { data: website } = await client
      .from('project_websites')
      .select('id')
      .eq('project_id', projectId)
      .maybeSingle();

    if (!website) {
      res.status(404).json({ error: 'Project website not initialized.' });
      return;
    }

    const incoming = Array.isArray(req.body?.sections) ? req.body.sections : [];
    if (incoming.length > 40) {
      res.status(400).json({ error: 'Maximum of 40 sections per project website.' });
      return;
    }

    const normalizedRows = incoming.map((sec: Record<string, unknown>, index: number) => ({
      id: typeof sec.id === 'string' && UUID_RE.test(sec.id) ? sec.id : randomUUID(),
      website_id: website.id,
      section_type: String(sec.section_type || 'custom_text').trim().slice(0, 64),
      section_title: String(sec.section_title || 'Section').trim().slice(0, 140),
      section_content:
        sec.section_content && typeof sec.section_content === 'object' ? sec.section_content : {},
      display_settings:
        sec.display_settings && typeof sec.display_settings === 'object' ? sec.display_settings : {},
      is_visible: sec.is_visible !== false,
      sort_order: index,
    }));

    const { error: delErr } = await client
      .from('website_sections')
      .delete()
      .eq('website_id', website.id);

    if (delErr) {
      res.status(500).json({ error: delErr.message });
      return;
    }

    if (normalizedRows.length === 0) {
      res.json({ sections: [] });
      return;
    }

    const { data: inserted, error: insErr } = await client
      .from('website_sections')
      .insert(normalizedRows)
      .select('*')
      .order('sort_order', { ascending: true });

    if (insErr) {
      res.status(500).json({ error: insErr.message });
      return;
    }

    res.json({ sections: inserted ?? [] });
  });

  // 6. Switch Template Safely (Preserves project files & mapped content)
  router.post(
    '/projects/:projectId/website/switch-template',
    requireSupabaseUser,
    async (req: WebsiteAuthRequest, res) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project identifier.' });
        return;
      }

      const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { templateType, themeSettings, layoutSettings, sections } = req.body ?? {};
      if (!ALLOWED_TEMPLATES.has(String(templateType))) {
        res.status(400).json({ error: 'Invalid presentation template selection.' });
        return;
      }

      const { data: website } = await client
        .from('project_websites')
        .select('*')
        .eq('project_id', projectId)
        .maybeSingle();

      if (!website) {
        res.status(404).json({ error: 'Project website not initialized.' });
        return;
      }

      const { data: updated, error: updErr } = await client
        .from('project_websites')
        .update({
          template_type: String(templateType),
          ...(themeSettings && typeof themeSettings === 'object' ? { theme_settings: themeSettings } : {}),
          ...(layoutSettings && typeof layoutSettings === 'object'
            ? { layout_settings: layoutSettings }
            : {}),
        })
        .eq('id', website.id)
        .select('*')
        .single();

      if (updErr || !updated) {
        res.status(500).json({ error: updErr?.message || 'Failed to switch template.' });
        return;
      }

      let finalSections: unknown[] = [];
      if (Array.isArray(sections)) {
        await client.from('website_sections').delete().eq('website_id', website.id);
        if (sections.length > 0) {
          const rows = sections.map((sec: Record<string, unknown>, idx: number) => ({
            id: typeof sec.id === 'string' && UUID_RE.test(sec.id) ? sec.id : randomUUID(),
            website_id: website.id,
            section_type: String(sec.section_type || 'custom_text').slice(0, 64),
            section_title: String(sec.section_title || 'Section').slice(0, 140),
            section_content:
              sec.section_content && typeof sec.section_content === 'object' ? sec.section_content : {},
            display_settings:
              sec.display_settings && typeof sec.display_settings === 'object' ? sec.display_settings : {},
            is_visible: sec.is_visible !== false,
            sort_order: idx,
          }));
          const { data: inserted } = await client
            .from('website_sections')
            .insert(rows)
            .select('*')
            .order('sort_order', { ascending: true });
          finalSections = inserted ?? [];
        }
      }

      res.json({ website: updated, sections: finalSections });
    }
  );

  // 7. Attach Existing Authorized Project File to Website Media
  router.post(
    '/projects/:projectId/website/media',
    requireSupabaseUser,
    async (req: WebsiteAuthRequest, res) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project identifier.' });
        return;
      }

      const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { fileId, sectionId, mediaRole, caption, displaySettings } = req.body ?? {};
      if (typeof fileId !== 'string' || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Valid fileId is required.' });
        return;
      }

      const cleanRole = ALLOWED_MEDIA_ROLES.has(String(mediaRole)) ? String(mediaRole) : 'gallery';

      const [{ data: website }, { data: file }] = await Promise.all([
        client.from('project_websites').select('id, project_id, workspace_id').eq('project_id', projectId).maybeSingle(),
        client
          .from('project_files')
          .select('id, project_id, workspace_id, storage_status, deleted_at')
          .eq('id', fileId)
          .maybeSingle(),
      ]);

      if (!website) {
        res.status(404).json({ error: 'Initialize your project website before attaching media.' });
        return;
      }

      // Cross-tenant & project isolation guard
      if (
        !file ||
        file.project_id !== projectId ||
        file.workspace_id !== accessCtx.workspace.id ||
        file.deleted_at !== null
      ) {
        res.status(403).json({
          error: 'Selected file does not belong to this authorized project or is no longer available.',
        });
        return;
      }

      const { count } = await client
        .from('website_media')
        .select('id', { count: 'exact', head: true })
        .eq('website_id', website.id);

      const { data: createdMedia, error: mediaErr } = await client
        .from('website_media')
        .insert({
          website_id: website.id,
          section_id: typeof sectionId === 'string' && UUID_RE.test(sectionId) ? sectionId : null,
          file_id: fileId,
          media_role: cleanRole,
          caption: typeof caption === 'string' ? caption.trim().slice(0, 300) : null,
          display_settings:
            displaySettings && typeof displaySettings === 'object' ? displaySettings : {},
          sort_order: count ?? 0,
          is_public_approved: true,
        })
        .select('*')
        .single();

      if (mediaErr || !createdMedia) {
        res.status(500).json({ error: mediaErr?.message || 'Failed to attach media file.' });
        return;
      }

      const [hydrated] = await hydrateWebsiteMedia(client, [createdMedia as Record<string, unknown>]);
      res.status(201).json({ mediaItem: hydrated });
    }
  );

  // 8. Remove Website Media Link (Original file in creovio-files remains intact)
  router.delete(
    '/projects/:projectId/website/media/:mediaId',
    requireSupabaseUser,
    async (req: WebsiteAuthRequest, res) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const mediaId = String(req.params.mediaId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(mediaId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: website } = await client
        .from('project_websites')
        .select('id')
        .eq('project_id', projectId)
        .maybeSingle();

      if (!website) {
        res.status(404).json({ error: 'Website not found.' });
        return;
      }

      const { error } = await client
        .from('website_media')
        .delete()
        .eq('id', mediaId)
        .eq('website_id', website.id);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ removed: true, mediaId });
    }
  );

  // 9. Publish or Republish Project Website
  router.post(
    '/projects/:projectId/website/publish',
    requireSupabaseUser,
    async (req: WebsiteAuthRequest, res) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project identifier.' });
        return;
      }

      const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!accessCtx.canManage) {
        res.status(403).json({ error: 'Only workspace owners, admins, or editors can publish websites.' });
        return;
      }

      const { data: website } = await client
        .from('project_websites')
        .select('*')
        .eq('project_id', projectId)
        .maybeSingle();

      if (!website) {
        res.status(404).json({ error: 'Create and configure a project website before publishing.' });
        return;
      }

      if (!ALLOWED_TEMPLATES.has(String(website.template_type))) {
        res.status(400).json({ error: 'Select a valid creative presentation template before publishing.' });
        return;
      }

      if (!String(website.website_title || '').trim()) {
        res.status(400).json({ error: 'Website title is required before publishing.' });
        return;
      }

      const slugCheck = validateSlug(website.slug);
      if (slugCheck.error) {
        res.status(400).json({ error: slugCheck.error });
        return;
      }

      const { data: slugCollision } = await client
        .from('project_websites')
        .select('id')
        .eq('slug', slugCheck.slug!)
        .neq('id', website.id)
        .maybeSingle();

      if (slugCollision) {
        res.status(409).json({ error: 'Slug already belongs to another website. Choose a unique URL slug.' });
        return;
      }

      const [{ data: sections }, { data: mediaRows }] = await Promise.all([
        client
          .from('website_sections')
          .select('*')
          .eq('website_id', website.id)
          .order('sort_order', { ascending: true }),
        client
          .from('website_media')
          .select('*')
          .eq('website_id', website.id)
          .order('sort_order', { ascending: true }),
      ]);

      const visibleSections = (sections ?? []).filter((s) => s.is_visible !== false);
      if (visibleSections.length === 0) {
        res.status(400).json({ error: 'Enable at least one visible section before publishing.' });
        return;
      }

      // Verify all media references belong strictly to this project & are not deleted
      const mediaFileIds = (mediaRows ?? []).map((m) => String(m.file_id));
      if (mediaFileIds.length > 0) {
        const { data: validFiles } = await client
          .from('project_files')
          .select('id, project_id, workspace_id, deleted_at')
          .in('id', mediaFileIds);

        const validSet = new Set(
          (validFiles ?? [])
            .filter(
              (f) =>
                f.project_id === projectId &&
                f.workspace_id === accessCtx.workspace.id &&
                f.deleted_at === null
            )
            .map((f) => String(f.id))
        );

        const invalidRef = mediaFileIds.find((id) => !validSet.has(id));
        if (invalidRef) {
          res.status(400).json({
            error: 'One or more attached media references are deleted or belong to another project.',
          });
          return;
        }
      }

      const isRepublish = website.website_status === 'published' || Number(website.publication_version) > 0;
      const nextVersion = Number(website.publication_version || 0) + 1;
      const nowIso = new Date().toISOString();

      // Snapshot strictly sanitized presentation data (signed preview URLs are generated fresh on read)
      const snapshot = {
        slug: slugCheck.slug,
        template_type: website.template_type,
        website_title: website.website_title,
        website_description: website.website_description,
        theme_settings: website.theme_settings,
        layout_settings: website.layout_settings,
        seo_settings: website.seo_settings,
        brand_profile: website.brand_profile,
        studio: {
          name: accessCtx.workspace.studio_name,
          logo_url: accessCtx.workspace.logo_url ?? null,
          contact_email: accessCtx.workspace.contact_email ?? null,
          website_url: accessCtx.workspace.website_url ?? null,
        },
        project: {
          title: accessCtx.project.title,
          description: accessCtx.project.description,
          cover_image_url: accessCtx.project.cover_image_url ?? null,
        },
        sections: visibleSections.map((s) => ({
          id: s.id,
          section_type: s.section_type,
          section_title: s.section_title,
          section_content: s.section_content,
          display_settings: s.display_settings,
          is_visible: true,
          sort_order: s.sort_order,
        })),
        media_links: (mediaRows ?? [])
          .filter((m) => m.is_public_approved !== false)
          .map((m) => ({
            id: m.id,
            website_id: m.website_id,
            section_id: m.section_id,
            file_id: m.file_id,
            media_role: m.media_role,
            caption: m.caption,
            display_settings: m.display_settings,
            sort_order: m.sort_order,
            is_public_approved: true,
            created_at: m.created_at,
          })),
      };

      const { data: publishedSite, error: pubErr } = await client
        .from('project_websites')
        .update({
          website_status: 'published',
          published_snapshot: snapshot,
          publication_version: nextVersion,
          published_at: website.published_at || nowIso,
          last_published_at: nowIso,
        })
        .eq('id', website.id)
        .select('*')
        .single();

      if (pubErr || !publishedSite) {
        res.status(500).json({ error: pubErr?.message || 'Failed to publish project website.' });
        return;
      }

      await Promise.all([
        client
          .from('projects')
          .update({
            is_published: true,
            published_at: accessCtx.project.published_at || nowIso,
          })
          .eq('id', projectId),
        client.from('website_publication_logs').insert({
          website_id: website.id,
          published_by: req.authUser.id,
          publication_status: isRepublish ? 'republished' : 'published',
          publication_version: nextVersion,
          notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 240) : null,
          published_at: nowIso,
        }),
        (async () => {
          // Ensure published website media & stored project deliverables (without explicit visibility rules) are downloadable
          try {
            const approvedMediaIds = (mediaRows ?? [])
              .filter((m) => m.is_public_approved !== false && typeof m.file_id === 'string')
              .map((m) => String(m.file_id));
            const { data: storedProjectFiles } = await client
              .from('project_files')
              .select('id')
              .eq('project_id', projectId)
              .eq('storage_status', 'stored')
              .is('deleted_at', null);
            const allCandidateIds = Array.from(
              new Set([
                ...approvedMediaIds,
                ...(storedProjectFiles ?? []).map((f) => String(f.id)),
              ])
            );
            if (allCandidateIds.length > 0) {
              const { data: existingVis } = await client
                .from('project_client_visible_files')
                .select('file_id')
                .eq('project_id', projectId);
              const existingSet = new Set((existingVis ?? []).map((r) => String(r.file_id)));
              const toSeed = allCandidateIds
                .filter((fid) => !existingSet.has(fid))
                .map((fid) => ({
                  project_id: projectId,
                  workspace_id: accessCtx.workspace.id,
                  file_id: fid,
                  visibility_status: 'downloadable',
                  added_by: req.authUser!.id,
                }));
              if (toSeed.length > 0) {
                await client
                  .from('project_client_visible_files')
                  .upsert(toSeed, { onConflict: 'project_id,file_id' });
              }
            }
          } catch {
            // Best-effort sync; public endpoint also reads website media links safely
          }
        })(),
      ]);

      const { data: logs } = await client
        .from('website_publication_logs')
        .select('*')
        .eq('website_id', website.id)
        .order('published_at', { ascending: false })
        .limit(20);

      res.json({
        website: publishedSite,
        publicationLogs: logs ?? [],
        publicPath: `/p/${publishedSite.slug}`,
      });
    }
  );

  // 10. Unpublish Project Website
  router.post(
    '/projects/:projectId/website/unpublish',
    requireSupabaseUser,
    async (req: WebsiteAuthRequest, res) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project identifier.' });
        return;
      }

      const accessCtx = await resolveWebsiteProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: website } = await client
        .from('project_websites')
        .select('*')
        .eq('project_id', projectId)
        .maybeSingle();

      if (!website) {
        res.status(404).json({ error: 'Project website not found.' });
        return;
      }

      const nextVersion = Math.max(1, Number(website.publication_version || 1));
      const { data: updated, error: unpubErr } = await client
        .from('project_websites')
        .update({ website_status: 'unpublished' })
        .eq('id', website.id)
        .select('*')
        .single();

      if (unpubErr || !updated) {
        res.status(500).json({ error: unpubErr?.message || 'Failed to unpublish website.' });
        return;
      }

      await Promise.all([
        client.from('projects').update({ is_published: false }).eq('id', projectId),
        client.from('website_publication_logs').insert({
          website_id: website.id,
          published_by: req.authUser.id,
          publication_status: 'unpublished',
          publication_version: nextVersion,
          notes: 'Website taken offline by workspace manager.',
          published_at: new Date().toISOString(),
        }),
      ]);

      const { data: logs } = await client
        .from('website_publication_logs')
        .select('*')
        .eq('website_id', website.id)
        .order('published_at', { ascending: false })
        .limit(20);

      res.json({ website: updated, publicationLogs: logs ?? [] });
    }
  );

  // 11. Public Presentation Website Renderer Endpoint (Strictly blocks explicitly unpublished websites & archived projects)
  router.get('/public/websites/:slug', async (req, res) => {
    const slugCheck = validateSlug(req.params.slug);
    if (slugCheck.error) {
      res.status(404).json({ error: 'Published project website not found.' });
      return;
    }

    const reader = getSupabaseAdmin() ?? getSupabasePublicClient();
    if (!reader) {
      res.status(404).json({ error: 'Published project website not found.' });
      return;
    }

    const { data: site, error } = await reader
      .from('project_websites')
      .select(
        'id, project_id, workspace_id, slug, template_type, website_title, website_description, website_status, theme_settings, layout_settings, seo_settings, brand_profile, published_snapshot, published_at, last_published_at, publication_version, updated_at'
      )
      .eq('slug', slugCheck.slug!)
      .neq('website_status', 'unpublished')
      .maybeSingle();

    if (error || !site) {
      res.status(404).json({ error: 'Project website not found or currently unpublished.' });
      return;
    }

    const { data: projectRow } = site.project_id
      ? await reader
          .from('projects')
          .select('id, title, description, cover_image_url, status')
          .eq('id', site.project_id)
          .maybeSingle()
      : { data: null };

    if (projectRow?.status === 'archived') {
      res.status(404).json({ error: 'Project website is unavailable.' });
      return;
    }

    let snap =
      site.published_snapshot && typeof site.published_snapshot === 'object'
        ? (site.published_snapshot as Record<string, unknown>)
        : null;

    if (!snap) {
      const [{ data: liveSections }, { data: liveMedia }, { data: workspaceRow }] =
        await Promise.all([
          reader
            .from('website_sections')
            .select('*')
            .eq('website_id', site.id)
            .order('sort_order', { ascending: true }),
          reader
            .from('website_media')
            .select('*')
            .eq('website_id', site.id)
            .order('sort_order', { ascending: true }),
          site.workspace_id
            ? reader
                .from('workspaces')
                .select('studio_name, logo_url, contact_email, website_url')
                .eq('id', site.workspace_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

      snap = {
        slug: site.slug,
        template_type: site.template_type,
        website_title: site.website_title || projectRow?.title || 'Project Deliverables',
        website_description: site.website_description || projectRow?.description || '',
        theme_settings: site.theme_settings,
        layout_settings: site.layout_settings,
        seo_settings: site.seo_settings,
        brand_profile: site.brand_profile,
        studio: {
          name: workspaceRow?.studio_name || 'CREOVIO Studio',
          logo_url: workspaceRow?.logo_url ?? null,
          contact_email: workspaceRow?.contact_email ?? null,
          website_url: workspaceRow?.website_url ?? null,
        },
        project: {
          id: projectRow?.id ?? site.project_id,
          title: projectRow?.title ?? site.website_title,
          description: projectRow?.description ?? site.website_description,
          cover_image_url: projectRow?.cover_image_url ?? null,
          status: projectRow?.status ?? null,
        },
        sections: (liveSections ?? []).filter((s) => s.is_visible !== false),
        media_links: (liveMedia ?? []).filter((m) => m.is_public_approved !== false),
      };
    }

    const mediaLinks = Array.isArray(snap.media_links)
      ? (snap.media_links as Array<Record<string, unknown>>)
      : [];

    // Mint short-lived signed preview URLs strictly for explicitly approved media inside snapshot
    const signedMedia = await hydrateWebsiteMedia(reader, mediaLinks);

    // Track public project website view non-blockingly (deduplicated per visitor hash + hour)
    const forwardedFor = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : req.ip || 'unknown';
    const visitorHash = hashIpAddress(`${rawIp}:${req.headers['user-agent'] || ''}`);
    const hourKey = new Date().toISOString().slice(0, 13);
    if (site.project_id && site.workspace_id) {
      void trackAnalyticsEvent(reader, {
        workspaceId: String(site.workspace_id),
        projectId: String(site.project_id),
        eventType: 'project_website_view',
        visitorHash,
        resourceType: 'project_website',
        resourceId: String(site.id),
        dedupeKey: `website_view:${site.id}:${visitorHash}:${hourKey}`,
        metadata: { slug: site.slug },
      });
    }

    // Resolve social OG image if set
    const seo = ((snap.seo_settings as Record<string, unknown>) || {}) as Record<string, unknown>;
    const ogMediaId = typeof seo.socialImageMediaId === 'string' ? seo.socialImageMediaId : null;
    const ogMatch = ogMediaId
      ? signedMedia.find((m) => m.id === ogMediaId || m.file_id === ogMediaId)
      : null;
    const ogFile = ogMatch?.file as { preview_url?: string | null } | undefined;

    const approvedSnapshotFileIds = mediaLinks
      .filter((m) => m.is_public_approved !== false && typeof m.file_id === 'string')
      .map((m) => String(m.file_id));

    const deliverablesBundle = site.project_id
      ? await hydrateClientDeliverables(reader, String(site.project_id), {
          workspaceId: String(site.workspace_id || ''),
          clientUserId: null,
          fallbackFileIds: approvedSnapshotFileIds,
          includeProjectFilesIfUnconfigured: true,
          defaultFallbackVisibility: 'downloadable',
        }).catch((hydrationErr) => {
          console.error('[websiteRoutes] Failed to hydrate public website deliverables:', hydrationErr);
          return {
            deliverables: [],
            deliverySummary: {
              zipDownloadEnabled: false,
              defaultExpiration: null,
              deliveryInstructions: null,
            },
          };
        })
      : {
          deliverables: [],
          deliverySummary: {
            zipDownloadEnabled: false,
            defaultExpiration: null,
            deliveryInstructions: null,
          },
        };

    const snapProject =
      snap.project && typeof snap.project === 'object'
        ? (snap.project as Record<string, unknown>)
        : null;

    res.json({
      slug: site.slug,
      template_type: snap.template_type || site.template_type,
      website_title: snap.website_title || site.website_title,
      website_description: snap.website_description || site.website_description,
      theme_settings: snap.theme_settings || site.theme_settings,
      layout_settings: snap.layout_settings || site.layout_settings,
      seo_settings: {
        ...seo,
        socialImageUrl: ogFile?.preview_url || null,
      },
      brand_profile: snap.brand_profile || site.brand_profile,
      published_at: site.last_published_at || site.published_at || site.updated_at,
      publication_version: site.publication_version,
      studio: snap.studio || { name: 'CREOVIO Studio', logo_url: null, contact_email: null, website_url: null },
      project: {
        ...(snapProject || {
          title: site.website_title,
          description: site.website_description,
          cover_image_url: null,
        }),
        id: snapProject?.id ?? projectRow?.id ?? site.project_id,
        status: snapProject?.status ?? projectRow?.status ?? null,
      },
      sections: Array.isArray(snap.sections) ? snap.sections : [],
      media: signedMedia,
      deliverables: deliverablesBundle.deliverables,
      deliverySummary: deliverablesBundle.deliverySummary,
    });
  });

  return router;
}
