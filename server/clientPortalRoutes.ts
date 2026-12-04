import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSignedDownloadUrl, isSupabaseStorageConfigured } from './supabaseStorage.ts';
import { hashIpAddress } from './fileSecurity.ts';
import { hydrateWebsiteMedia } from './websiteRoutes.ts';
import {
  authorizeAndSignSingleDownload,
  loadProjectDownloadContext,
  resolveEffectiveFileDownloadPolicy,
} from './deliveryService.ts';
import { registerGuestSessionProofValidator } from './deliveryRoutes.ts';
import { resolveProjectTeamAccess, trackAnalyticsEvent } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_HEX_RE = /^[0-9a-f]{32,128}$/i;

const EPHEMERAL_GUEST_SECRET = randomBytes(32);

function getGuestSessionSecret(): Buffer {
  const configured =
    process.env.GUEST_SESSION_SECRET?.trim() || process.env.SESSION_SECRET?.trim() || '';
  if (configured.length >= 16) {
    return createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_GUEST_SECRET;
}

export function generateSecureTokenHex(): string {
  return randomBytes(32).toString('hex');
}

export function hashTokenSha256(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function hashGuestPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyGuestPasswordScrypt(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, storedHex] = storedHash.split(':');
  if (!salt || !storedHex) return false;
  try {
    const derived = scryptSync(password, salt, 32);
    const storedBuf = Buffer.from(storedHex, 'hex');
    return derived.length === storedBuf.length && timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function signGuestSessionProof(guestAccessId: string, tokenHash: string, ttlSeconds = 3600): string {
  const payload = {
    aid: guestAccessId,
    th: tokenHash.slice(0, 16),
    exp: Date.now() + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', getGuestSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyGuestSessionProof(
  proofToken: string,
  expectedAccessId: string,
  expectedTokenHash: string
): boolean {
  if (!proofToken || !proofToken.includes('.')) return false;
  const [encoded, sig] = proofToken.split('.');
  if (!encoded || !sig) return false;
  try {
    const expectedSig = createHmac('sha256', getGuestSessionSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      aid?: string;
      th?: string;
      exp?: number;
    };
    if (
      parsed.aid !== expectedAccessId ||
      parsed.th !== expectedTokenHash.slice(0, 16) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && /^https?:\/\//i.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  if (typeof host === 'string' && host) {
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

export interface ClientPortalAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface ClientPortalRouterDeps {
  getSupabaseForRequest: (req: ClientPortalAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: ClientPortalAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

const BROWSER_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const BROWSER_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/ogg']);

async function resolveCreatorProjectAccess(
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
    canManage: access.canManageProject,
  };
}

async function ensureClientProfileRow(
  client: SupabaseClient,
  userId: string,
  email: string,
  fallbackName?: string
) {
  const { data: existing } = await client
    .from('client_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) return existing;

  const { data: prof } = await client
    .from('profiles')
    .select('full_name, phone, avatar_url, email')
    .eq('id', userId)
    .maybeSingle();

  const resolvedEmail = (prof?.email || email || '').toLowerCase();
  const resolvedName =
    (typeof prof?.full_name === 'string' && prof.full_name.trim()) ||
    fallbackName?.trim() ||
    resolvedEmail.split('@')[0] ||
    'Client';

  const { data: inserted } = await client
    .from('client_profiles')
    .upsert(
      {
        user_id: userId,
        full_name: resolvedName,
        email: resolvedEmail,
        phone: prof?.phone ?? null,
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .maybeSingle();

  return inserted;
}

export async function hydrateClientDeliverables(
  client: SupabaseClient,
  projectId: string,
  options?: {
    workspaceId?: string;
    clientUserId?: string | null;
    guestAccessId?: string | null;
    guestExpiresAt?: string | null;
    fallbackFileIds?: string[];
    includeProjectFilesIfUnconfigured?: boolean;
    defaultFallbackVisibility?: 'downloadable' | 'preview_only';
  }
): Promise<{
  deliverables: Array<Record<string, unknown>>;
  deliverySummary: {
    zipDownloadEnabled: boolean;
    defaultExpiration: string | null;
    deliveryInstructions: string | null;
    paymentRequired: boolean;
    paymentAmountKobo: number;
    paymentCurrency: string;
    paymentDescription: string | null;
    paymentVerified: boolean;
  };
}> {
  const { data: allVisRows } = await client
    .from('project_client_visible_files')
    .select('file_id, visibility_status, created_at')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false });

  const hiddenSet = new Set<string>();
  const visMap = new Map<string, string>();
  const fileIdOrder: string[] = [];

  for (const row of allVisRows ?? []) {
    const fid = String(row.file_id);
    const vis = String(row.visibility_status);
    if (vis === 'hidden') {
      hiddenSet.add(fid);
    } else if (vis === 'preview_only' || vis === 'downloadable') {
      if (!visMap.has(fid)) {
        visMap.set(fid, vis);
        fileIdOrder.push(fid);
      }
    }
  }

  const fallbackVisibility = options?.defaultFallbackVisibility ?? 'downloadable';
  for (const rawId of options?.fallbackFileIds ?? []) {
    const fid = String(rawId || '').trim();
    if (!fid || hiddenSet.has(fid) || visMap.has(fid)) continue;
    visMap.set(fid, fallbackVisibility);
    fileIdOrder.push(fid);
  }

  if (options?.includeProjectFilesIfUnconfigured) {
    const { data: allProjectFiles } = await client
      .from('project_files')
      .select('id')
      .eq('project_id', projectId)
      .eq('storage_status', 'stored')
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    for (const pf of allProjectFiles ?? []) {
      const fid = String(pf.id);
      if (!hiddenSet.has(fid) && !visMap.has(fid)) {
        visMap.set(fid, fallbackVisibility);
        fileIdOrder.push(fid);
      }
    }
  }

  let workspaceId = options?.workspaceId ?? '';
  if (!workspaceId) {
    const { data: pRow } = await client
      .from('projects')
      .select('workspace_id')
      .eq('id', projectId)
      .maybeSingle();
    workspaceId = String(pRow?.workspace_id || '');
  }

  if (fileIdOrder.length === 0) {
    const emptyCtx = workspaceId
      ? await loadProjectDownloadContext(client, projectId, workspaceId, [])
      : null;
    return {
      deliverables: [],
      deliverySummary: {
        zipDownloadEnabled: Boolean(
          emptyCtx?.projectSettings.zip_download_enabled && emptyCtx?.projectSettings.downloads_enabled
        ),
        defaultExpiration: emptyCtx?.projectSettings.default_expiration ?? null,
        deliveryInstructions: emptyCtx?.projectSettings.delivery_instructions ?? null,
        paymentRequired: Boolean(emptyCtx?.projectSettings.payment_required),
        paymentAmountKobo: Number(emptyCtx?.projectSettings.payment_amount_kobo ?? 0),
        paymentCurrency: emptyCtx?.projectSettings.payment_currency ?? 'NGN',
        paymentDescription: emptyCtx?.projectSettings.payment_description ?? null,
        paymentVerified: false,
      },
    };
  }

  const fileIds = fileIdOrder;

  const [{ data: files }, { data: derivatives }, deliveryCtx] = await Promise.all([
    client
      .from('project_files')
      .select(
        'id, workspace_id, original_filename, display_name, file_extension, mime_type, file_size_bytes, version_number, file_category, sha256_checksum, storage_status, storage_key, created_at, deleted_at, metadata_json'
      )
      .in('id', fileIds)
      .eq('project_id', projectId)
      .eq('storage_status', 'stored')
      .is('deleted_at', null),
    client
      .from('file_derivatives')
      .select('original_file_id, derivative_type, storage_key, mime_type, processing_status')
      .in('original_file_id', fileIds)
      .eq('processing_status', 'ready'),
    workspaceId
      ? loadProjectDownloadContext(client, projectId, workspaceId, fileIds)
      : Promise.resolve(null),
  ]);

  const derivMap = new Map<string, Array<Record<string, unknown>>>();
  for (const d of derivatives ?? []) {
    const key = String(d.original_file_id);
    const list = derivMap.get(key) ?? [];
    list.push(d as Record<string, unknown>);
    derivMap.set(key, list);
  }

  const hydrated = await Promise.all(
    (files ?? []).map(async (f) => {
      const mime = String(f.mime_type || '').toLowerCase();
      const fileDerivs = derivMap.get(String(f.id)) ?? [];
      const meta = (f.metadata_json ?? {}) as Record<string, unknown>;

      const imgDeriv =
        fileDerivs.find((d) => d.derivative_type === 'image_preview') ||
        fileDerivs.find((d) => d.derivative_type === 'thumbnail') ||
        fileDerivs.find((d) => d.derivative_type === 'pdf_preview');
      const vidDeriv = fileDerivs.find((d) => d.derivative_type === 'video_preview');
      const posterDeriv = fileDerivs.find((d) => d.derivative_type === 'video_poster');

      let previewUrl: string | null = null;
      let posterUrl: string | null = null;
      const origName = String(f.original_filename || 'deliverable');

      if (vidDeriv && typeof vidDeriv.storage_key === 'string') {
        const s = await createSignedDownloadUrl(client, {
          storagePath: vidDeriv.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = s.url;
      } else if (imgDeriv && typeof imgDeriv.storage_key === 'string') {
        const s = await createSignedDownloadUrl(client, {
          storagePath: imgDeriv.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = s.url;
      } else if (
        typeof f.storage_key === 'string' &&
        meta.isActiveUntrusted !== true &&
        (BROWSER_IMAGE_MIMES.has(mime) || BROWSER_VIDEO_MIMES.has(mime) || mime === 'application/pdf')
      ) {
        const s = await createSignedDownloadUrl(client, {
          storagePath: f.storage_key,
          originalFilename: origName,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        previewUrl = s.url;
      }

      if (posterDeriv && typeof posterDeriv.storage_key === 'string') {
        const sp = await createSignedDownloadUrl(client, {
          storagePath: posterDeriv.storage_key,
          originalFilename: `${origName}-poster`,
          forceAttachment: false,
          expiresInSeconds: 1800,
        });
        posterUrl = sp.url;
      }

      const fid = String(f.id);
      const versionNumber = Number(f.version_number ?? 1);
      const visStatus = (visMap.get(fid) || 'preview_only') as 'preview_only' | 'downloadable';

      const evaluation = deliveryCtx
        ? resolveEffectiveFileDownloadPolicy({
            file: {
              id: fid,
              version_number: versionNumber,
              storage_status: String(f.storage_status || ''),
              storage_key: (f.storage_key as string | null) ?? null,
              deleted_at: (f.deleted_at as string | null) ?? null,
            },
            visibilityStatus: visStatus,
            projectSettings: deliveryCtx.projectSettings,
            fileSettings: deliveryCtx.fileSettingsMap.get(fid) ?? null,
            approval: deliveryCtx.approvalMap.get(`${fid}:${versionNumber}`) ?? null,
            entitlements: deliveryCtx.entitlements,
            clientUserId: options?.clientUserId ?? null,
            guestAccessId: options?.guestAccessId ?? null,
            guestExpiresAt: options?.guestExpiresAt ?? null,
          })
        : null;

      return {
        id: f.id,
        original_filename: f.original_filename,
        display_name: f.display_name || f.original_filename,
        file_extension: f.file_extension,
        mime_type: f.mime_type,
        file_size_bytes: Number(f.file_size_bytes ?? 0),
        version_number: versionNumber,
        file_category: f.file_category,
        sha256_checksum: f.sha256_checksum,
        visibility_status: visStatus,
        preview_url: previewUrl,
        poster_url: posterUrl,
        created_at: f.created_at,
        download_evaluation: evaluation,
      };
    })
  );

  const paymentVerified = hydrated.some(
    (item) => item.download_evaluation?.paymentRequired && item.download_evaluation?.isPaymentVerified
  );

  return {
    deliverables: hydrated,
    deliverySummary: {
      zipDownloadEnabled: Boolean(
        deliveryCtx?.projectSettings.zip_download_enabled && deliveryCtx?.projectSettings.downloads_enabled
      ),
      defaultExpiration: deliveryCtx?.projectSettings.default_expiration ?? null,
      deliveryInstructions: deliveryCtx?.projectSettings.delivery_instructions ?? null,
      paymentRequired: Boolean(deliveryCtx?.projectSettings.payment_required),
      paymentAmountKobo: Number(deliveryCtx?.projectSettings.payment_amount_kobo ?? 0),
      paymentCurrency: deliveryCtx?.projectSettings.payment_currency ?? 'NGN',
      paymentDescription: deliveryCtx?.projectSettings.payment_description ?? null,
      paymentVerified,
    },
  };
}

async function loadPublishedWebsitePayload(
  client: SupabaseClient,
  projectId: string
): Promise<Record<string, unknown> | null> {
  const { data: site } = await client
    .from('project_websites')
    .select(
      'id, slug, template_type, website_title, website_description, website_status, theme_settings, layout_settings, seo_settings, brand_profile, published_snapshot, published_at, last_published_at, publication_version'
    )
    .eq('project_id', projectId)
    .eq('website_status', 'published')
    .maybeSingle();

  if (!site || !site.published_snapshot) return null;

  const snap = site.published_snapshot as Record<string, unknown>;
  const mediaLinks = Array.isArray(snap.media_links)
    ? (snap.media_links as Array<Record<string, unknown>>)
    : [];
  const signedMedia = await hydrateWebsiteMedia(client, mediaLinks);

  const seo = ((snap.seo_settings as Record<string, unknown>) || {}) as Record<string, unknown>;
  const ogMediaId = typeof seo.socialImageMediaId === 'string' ? seo.socialImageMediaId : null;
  const ogMatch = ogMediaId
    ? signedMedia.find((m) => m.id === ogMediaId || m.file_id === ogMediaId)
    : null;
  const ogFile = ogMatch?.file as { preview_url?: string | null } | undefined;

  return {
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
    published_at: site.last_published_at || site.published_at,
    publication_version: site.publication_version,
    studio: snap.studio || { name: 'CREOVIO Studio', logo_url: null, contact_email: null, website_url: null },
    project: snap.project || { title: site.website_title, description: site.website_description, cover_image_url: null },
    sections: Array.isArray(snap.sections) ? snap.sections : [],
    media: signedMedia,
  };
}

function sanitizeImageDataOrUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/assets/aistudio/')
  ) {
    return trimmed.slice(0, 14_500_000);
  }
  return null;
}

export function createClientPortalRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  requireSupabaseUser,
}: ClientPortalRouterDeps) {
  const router = Router();
  registerGuestSessionProofValidator(verifyGuestSessionProof);

  function readPrivilegedOrUserClient(req: ClientPortalAuthRequest): SupabaseClient | null {
    return getSupabaseAdmin() ?? getSupabaseForRequest(req);
  }

  // ===========================================================================
  // A. CREATOR PROJECT CLIENT ACCESS MANAGEMENT
  // ===========================================================================
  router.get(
    '/projects/:projectId/client-access',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }

      const [
        { data: accessRows, error: accessErr },
        { data: inviteRows },
        { data: guestRows },
        { data: projectFiles },
        { data: visibleRows },
        { data: logRows },
      ] = await Promise.all([
        client
          .from('project_client_access')
          .select('id, project_id, workspace_id, client_user_id, client_record_id, access_type, access_status, granted_at, revoked_at')
          .eq('project_id', projectId)
          .order('granted_at', { ascending: false }),
        client
          .from('project_invitations')
          .select('id, project_id, workspace_id, client_record_id, recipient_name, recipient_email, invitation_type, invitation_status, message, expires_at, accepted_at, created_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        client
          .from('project_guest_access')
          .select('id, project_id, workspace_id, label, password_hash, require_email_verification, guest_email, guest_verified_at, expires_at, revoked_at, created_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        client
          .from('project_files')
          .select('id, original_filename, display_name, file_extension, mime_type, file_size_bytes, version_number, file_category, sha256_checksum, created_at')
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null)
          .order('created_at', { ascending: false }),
        client
          .from('project_client_visible_files')
          .select('file_id, visibility_status')
          .eq('project_id', projectId),
        client
          .from('client_access_logs')
          .select('id, project_id, client_user_id, guest_access_id, access_action, accessed_at, metadata_json')
          .eq('project_id', projectId)
          .order('accessed_at', { ascending: false })
          .limit(20),
      ]);

      if (accessErr) {
        if (accessErr.code === 'PGRST205') {
          res.status(503).json({
            error:
              'Phase 5 tables are not initialized yet. Run migration 0005_phase5_client_portal_and_access.sql in your Supabase SQL Editor.',
          });
          return;
        }
        res.status(500).json({ error: accessErr.message });
        return;
      }

      // Enrich client access rows with user name/email safely
      const clientUserIds = Array.from(
        new Set((accessRows ?? []).map((a) => String(a.client_user_id)).filter(Boolean))
      );
      const userMap = new Map<string, { full_name: string; email: string }>();
      if (clientUserIds.length > 0) {
        const [{ data: profs }, { data: cProfs }] = await Promise.all([
          client.from('profiles').select('id, full_name, email').in('id', clientUserIds),
          client.from('client_profiles').select('user_id, full_name, email').in('user_id', clientUserIds),
        ]);
        for (const p of profs ?? []) {
          userMap.set(String(p.id), {
            full_name: String(p.full_name || p.email || 'Client'),
            email: String(p.email || ''),
          });
        }
        for (const cp of cProfs ?? []) {
          userMap.set(String(cp.user_id), {
            full_name: String(cp.full_name || userMap.get(String(cp.user_id))?.full_name || 'Client'),
            email: String(cp.email || userMap.get(String(cp.user_id))?.email || ''),
          });
        }
      }

      const nowMs = Date.now();
      const visMap = new Map((visibleRows ?? []).map((v) => [String(v.file_id), String(v.visibility_status)]));

      res.json({
        project: {
          id: accessCtx.project.id,
          title: accessCtx.project.title,
          status: accessCtx.project.status,
          is_published: Boolean(accessCtx.project.is_published),
          client_scope_summary: accessCtx.project.client_scope_summary ?? null,
          client_instructions: accessCtx.project.client_instructions ?? null,
          client_visible_notes: accessCtx.project.client_visible_notes ?? null,
          start_date: accessCtx.project.start_date ?? null,
          deadline: accessCtx.project.deadline ?? null,
        },
        accessList: (accessRows ?? []).map((row) => {
          const info = userMap.get(String(row.client_user_id));
          return {
            ...row,
            client_name: info?.full_name || 'Client',
            client_email: info?.email || '',
          };
        }),
        invitations: (inviteRows ?? []).map((inv) => {
          const isExpired =
            inv.invitation_status === 'pending' && new Date(inv.expires_at).getTime() < nowMs;
          return {
            ...inv,
            invitation_status: isExpired ? 'expired' : inv.invitation_status,
          };
        }),
        guestLinks: (guestRows ?? []).map((g) => {
          const expired = Boolean(g.expires_at && new Date(g.expires_at).getTime() < nowMs);
          const revoked = Boolean(g.revoked_at);
          return {
            id: g.id,
            project_id: g.project_id,
            workspace_id: g.workspace_id,
            label: g.label,
            has_password: Boolean(g.password_hash),
            require_email_verification: Boolean(g.require_email_verification),
            guest_email: g.guest_email,
            guest_verified_at: g.guest_verified_at,
            expires_at: g.expires_at,
            revoked_at: g.revoked_at,
            is_active: !expired && !revoked,
            created_at: g.created_at,
          };
        }),
        deliverables: (projectFiles ?? []).map((f) => ({
          file_id: f.id,
          original_filename: f.original_filename,
          display_name: f.display_name || f.original_filename,
          file_extension: f.file_extension,
          mime_type: f.mime_type,
          file_size_bytes: Number(f.file_size_bytes ?? 0),
          version_number: Number(f.version_number ?? 1),
          file_category: f.file_category,
          sha256_checksum: f.sha256_checksum,
          created_at: f.created_at,
          visibility_status: visMap.get(String(f.id)) || 'downloadable',
        })),
        accessLogs: logRows ?? [],
      });
    }
  );

  // Send / Create Client Invitation
  router.post(
    '/projects/:projectId/client-access/invite',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!accessCtx.canManage) {
        res.status(403).json({ error: 'Insufficient permissions to invite clients.' });
        return;
      }

      const { recipientEmail, recipientName, invitationType, expiresInDays, message, clientRecordId } =
        req.body ?? {};

      if (typeof recipientEmail !== 'string' || !EMAIL_RE.test(recipientEmail.trim())) {
        res.status(400).json({ error: 'Please provide a valid client email address.' });
        return;
      }

      const normalizedEmail = recipientEmail.trim().toLowerCase();
      const safeType = invitationType === 'guest' ? 'guest' : 'authenticated';
      const safeDays =
        typeof expiresInDays === 'number' && Number.isFinite(expiresInDays)
          ? Math.max(1, Math.min(90, Math.floor(expiresInDays)))
          : 14;
      const expiresAt = new Date(Date.now() + safeDays * 86_400_000).toISOString();
      const workspaceId = String(accessCtx.workspace.id);

      // Ensure client directory record exists
      let resolvedClientId: string | null = null;
      if (typeof clientRecordId === 'string' && UUID_RE.test(clientRecordId)) {
        const { data: cRow } = await client
          .from('clients')
          .select('id')
          .eq('id', clientRecordId)
          .eq('workspace_id', workspaceId)
          .maybeSingle();
        resolvedClientId = cRow?.id ?? null;
      }

      if (!resolvedClientId) {
        const { data: existingClient } = await client
          .from('clients')
          .select('id')
          .eq('workspace_id', workspaceId)
          .ilike('email', normalizedEmail)
          .maybeSingle();

        if (existingClient) {
          resolvedClientId = existingClient.id;
        } else {
          const cleanName =
            typeof recipientName === 'string' && recipientName.trim().length >= 2
              ? recipientName.trim().slice(0, 100)
              : normalizedEmail.split('@')[0];
          const { data: createdClient } = await client
            .from('clients')
            .insert({
              workspace_id: workspaceId,
              full_name: cleanName,
              email: normalizedEmail,
              invite_status: 'invited',
              invited_at: new Date().toISOString(),
            })
            .select('id')
            .maybeSingle();
          resolvedClientId = createdClient?.id ?? null;
        }
      }

      if (resolvedClientId) {
        await client
          .from('clients')
          .update({ invite_status: 'invited', invited_at: new Date().toISOString() })
          .eq('id', resolvedClientId)
          .eq('workspace_id', workspaceId);
      }

      const rawToken = generateSecureTokenHex();
      const tokenHash = hashTokenSha256(rawToken);
      const appOrigin = resolveAppOrigin(req);
      const inviteUrl = `${appOrigin}/invite/${rawToken}`;

      const cleanMessage =
        typeof message === 'string' && message.trim() ? message.trim().slice(0, 1000) : null;
      const cleanRecipientName =
        typeof recipientName === 'string' && recipientName.trim()
          ? recipientName.trim().slice(0, 100)
          : null;

      const { data: createdInvite, error: invErr } = await client
        .from('project_invitations')
        .insert({
          project_id: projectId,
          workspace_id: workspaceId,
          client_record_id: resolvedClientId,
          recipient_name: cleanRecipientName,
          recipient_email: normalizedEmail,
          invitation_type: safeType,
          invitation_token_hash: tokenHash,
          invitation_status: 'pending',
          message: cleanMessage,
          invited_by: req.authUser.id,
          expires_at: expiresAt,
        })
        .select(
          'id, project_id, workspace_id, client_record_id, recipient_name, recipient_email, invitation_type, invitation_status, message, expires_at, accepted_at, created_at'
        )
        .single();

      if (invErr || !createdInvite) {
        res.status(500).json({ error: invErr?.message || 'Failed to create client invitation.' });
        return;
      }

      // Check if recipient already has a CREOVIO profile to surface in-app notification
      const admin = getSupabaseAdmin();
      const lookupClient = admin ?? client;
      const { data: recipientProfile } = await lookupClient
        .from('profiles')
        .select('id')
        .ilike('email', normalizedEmail)
        .maybeSingle();

      await lookupClient.from('client_notifications').insert({
        user_id: recipientProfile?.id ?? null,
        recipient_email: normalizedEmail,
        project_id: projectId,
        workspace_id: workspaceId,
        notification_type: 'new_invitation',
        title: `Project invitation from ${String(accessCtx.workspace.studio_name)}`,
        description: `You were invited to view "${String(accessCtx.project.title)}". Open your invitation to access the project.`,
      });

      const studioName = String(accessCtx.workspace.studio_name || 'Creative Studio');
      const projectTitle = String(accessCtx.project.title || 'Project');
      const subject = `${studioName} invited you to "${projectTitle}" on CREOVIO`;
      const textBody = [
        `Hi ${cleanRecipientName || normalizedEmail},`,
        '',
        `${studioName} has invited you to view "${projectTitle}" (${safeType === 'authenticated' ? 'Client Portal Account' : 'Direct Access'}).`,
        cleanMessage ? `\nNote from studio:\n"${cleanMessage}"` : '',
        '',
        `Open your invitation:`,
        inviteUrl,
        '',
        `This invitation expires on ${new Date(expiresAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}.`,
      ]
        .filter(Boolean)
        .join('\n');

      res.status(201).json({
        invitation: createdInvite,
        inviteUrl,
        emailDelivered: false,
        deliveryNote:
          'Invitation stored securely with hashed token verification. Copy the invitation link or preview message to send directly (automated SMTP email provider not configured on this environment).',
        emailPreview: {
          subject,
          recipientEmail: normalizedEmail,
          studioName,
          projectTitle,
          inviteUrl,
          expiresAt,
          textBody,
        },
      });
    }
  );

  // Resend / Refresh Invitation Token
  router.post(
    '/projects/:projectId/client-access/invitations/:inviteId/resend',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const inviteId = String(req.params.inviteId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(inviteId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: existingInv } = await client
        .from('project_invitations')
        .select('*')
        .eq('id', inviteId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!existingInv) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (existingInv.invitation_status === 'accepted') {
        res.status(409).json({ error: 'Accepted invitations cannot be resent.' });
        return;
      }

      const rawToken = generateSecureTokenHex();
      const tokenHash = hashTokenSha256(rawToken);
      const safeDays =
        typeof req.body?.expiresInDays === 'number' && Number.isFinite(req.body.expiresInDays)
          ? Math.max(1, Math.min(90, Math.floor(req.body.expiresInDays)))
          : 14;
      const expiresAt = new Date(Date.now() + safeDays * 86_400_000).toISOString();

      const { data: updated, error: updErr } = await client
        .from('project_invitations')
        .update({
          invitation_token_hash: tokenHash,
          invitation_status: 'pending',
          expires_at: expiresAt,
        })
        .eq('id', inviteId)
        .select(
          'id, project_id, workspace_id, client_record_id, recipient_name, recipient_email, invitation_type, invitation_status, message, expires_at, accepted_at, created_at'
        )
        .single();

      if (updErr || !updated) {
        res.status(500).json({ error: updErr?.message || 'Failed to regenerate invitation.' });
        return;
      }

      const inviteUrl = `${resolveAppOrigin(req)}/invite/${rawToken}`;
      const studioName = String(accessCtx.workspace.studio_name || 'Creative Studio');
      const projectTitle = String(accessCtx.project.title || 'Project');

      res.json({
        invitation: updated,
        inviteUrl,
        emailDelivered: false,
        deliveryNote:
          'Fresh single-use invitation link generated. Share this updated URL directly with your client.',
        emailPreview: {
          subject: `Reminder: ${studioName} invited you to "${projectTitle}"`,
          recipientEmail: updated.recipient_email,
          studioName,
          projectTitle,
          inviteUrl,
          expiresAt,
          textBody: `Hi ${updated.recipient_name || updated.recipient_email},\n\nHere is your refreshed invitation to "${projectTitle}" from ${studioName}:\n${inviteUrl}\n`,
        },
      });
    }
  );

  // Revoke Invitation
  router.post(
    '/projects/:projectId/client-access/invitations/:inviteId/revoke',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const inviteId = String(req.params.inviteId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(inviteId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: updated, error } = await client
        .from('project_invitations')
        .update({ invitation_status: 'revoked' })
        .eq('id', inviteId)
        .eq('project_id', projectId)
        .select(
          'id, project_id, workspace_id, client_record_id, recipient_name, recipient_email, invitation_type, invitation_status, message, expires_at, accepted_at, created_at'
        )
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      res.json({ invitation: updated });
    }
  );

  // Revoke Client User Access
  router.delete(
    '/projects/:projectId/client-access/members/:accessId',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const accessId = String(req.params.accessId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(accessId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error } = await client
        .from('project_client_access')
        .update({ access_status: 'revoked', revoked_at: nowIso })
        .eq('id', accessId)
        .eq('project_id', projectId)
        .select('id, client_user_id')
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Client access record not found.' });
        return;
      }

      await Promise.all([
        client.from('client_notifications').insert({
          user_id: updated.client_user_id,
          project_id: projectId,
          workspace_id: accessCtx.workspace.id,
          notification_type: 'access_revoked',
          title: `Access updated for "${String(accessCtx.project.title)}"`,
          description: `${String(accessCtx.workspace.studio_name)} has revoked portal access to this project.`,
        }),
        client.from('client_access_logs').insert({
          project_id: projectId,
          workspace_id: accessCtx.workspace.id,
          client_user_id: updated.client_user_id,
          access_action: 'client_access_revoked',
          metadata_json: { revokedBy: req.authUser.id },
        }),
      ]);

      res.json({ revoked: true });
    }
  );

  // Create Secure Token-Hashed Guest Access Link
  router.post(
    '/projects/:projectId/client-access/guest-links',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { label, password, expiresInDays, requireEmailVerification, guestEmail } = req.body ?? {};
      const cleanLabel =
        typeof label === 'string' && label.trim() ? label.trim().slice(0, 100) : 'Client Guest Link';

      let passwordHash: string | null = null;
      if (typeof password === 'string' && password.trim().length > 0) {
        if (password.trim().length < 4) {
          res.status(400).json({ error: 'Guest link password must be at least 4 characters.' });
          return;
        }
        passwordHash = hashGuestPasswordScrypt(password.trim());
      }

      const requireEmail = Boolean(requireEmailVerification);
      let cleanGuestEmail: string | null = null;
      if (typeof guestEmail === 'string' && guestEmail.trim()) {
        if (!EMAIL_RE.test(guestEmail.trim())) {
          res.status(400).json({ error: 'Guest verification email must be valid.' });
          return;
        }
        cleanGuestEmail = guestEmail.trim().toLowerCase();
      }

      let expiresAt: string | null = null;
      if (typeof expiresInDays === 'number' && Number.isFinite(expiresInDays) && expiresInDays > 0) {
        expiresAt = new Date(
          Date.now() + Math.min(365, Math.floor(expiresInDays)) * 86_400_000
        ).toISOString();
      }

      const rawToken = generateSecureTokenHex();
      const tokenHash = hashTokenSha256(rawToken);

      const { data: created, error } = await client
        .from('project_guest_access')
        .insert({
          project_id: projectId,
          workspace_id: accessCtx.workspace.id,
          label: cleanLabel,
          token_hash: tokenHash,
          password_hash: passwordHash,
          require_email_verification: requireEmail,
          guest_email: cleanGuestEmail,
          expires_at: expiresAt,
          created_by: req.authUser.id,
        })
        .select(
          'id, project_id, workspace_id, label, password_hash, require_email_verification, guest_email, guest_verified_at, expires_at, revoked_at, created_at'
        )
        .single();

      if (error || !created) {
        res.status(500).json({ error: error?.message || 'Failed to generate guest link.' });
        return;
      }

      if (!accessCtx.project.is_published) {
        const privileged = getSupabaseAdmin() ?? client;
        await privileged
          .from('projects')
          .update({ is_published: true, published_at: new Date().toISOString() })
          .eq('id', projectId);
      }

      const guestUrl = `${resolveAppOrigin(req)}/guest/${rawToken}`;

      res.status(201).json({
        guestLink: {
          id: created.id,
          project_id: created.project_id,
          workspace_id: created.workspace_id,
          label: created.label,
          has_password: Boolean(created.password_hash),
          require_email_verification: Boolean(created.require_email_verification),
          guest_email: created.guest_email,
          guest_verified_at: created.guest_verified_at,
          expires_at: created.expires_at,
          revoked_at: created.revoked_at,
          is_active: true,
          created_at: created.created_at,
        },
        guestUrl,
      });
    }
  );

  // Revoke Guest Link
  router.post(
    '/projects/:projectId/client-access/guest-links/:linkId/revoke',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const linkId = String(req.params.linkId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(linkId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: updated, error } = await client
        .from('project_guest_access')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', linkId)
        .eq('project_id', projectId)
        .select(
          'id, project_id, workspace_id, label, password_hash, require_email_verification, guest_email, guest_verified_at, expires_at, revoked_at, created_at'
        )
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Guest link not found.' });
        return;
      }

      res.json({
        guestLink: {
          ...updated,
          has_password: Boolean(updated.password_hash),
          password_hash: undefined,
          is_active: false,
        },
      });
    }
  );

  // Update Which Vault Deliverables Clients Can View or Download
  router.put(
    '/projects/:projectId/client-access/visible-files',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length > 500) {
        res.status(400).json({ error: 'Too many deliverable items in a single update.' });
        return;
      }

      const { data: validFiles } = await client
        .from('project_files')
        .select('id, original_filename')
        .eq('project_id', projectId)
        .eq('workspace_id', accessCtx.workspace.id)
        .is('deleted_at', null);

      const validIdSet = new Set((validFiles ?? []).map((f) => String(f.id)));
      const validRows = items
        .filter(
          (i: { fileId?: unknown; visibilityStatus?: unknown }) =>
            typeof i?.fileId === 'string' &&
            validIdSet.has(i.fileId) &&
            ['preview_only', 'downloadable', 'hidden'].includes(String(i.visibilityStatus))
        )
        .map((i: { fileId: string; visibilityStatus: string }) => ({
          project_id: projectId,
          workspace_id: accessCtx.workspace.id,
          file_id: i.fileId,
          visibility_status: i.visibilityStatus,
          added_by: req.authUser!.id,
        }));

      if (validRows.length > 0) {
        const { error } = await client
          .from('project_client_visible_files')
          .upsert(validRows, { onConflict: 'project_id,file_id' });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }

        // Synchronize file_download_settings cleanly when toggled via Client Access UI
        await Promise.all(
          validRows.map((row: { file_id: string; visibility_status: string }) => {
            if (row.visibility_status === 'preview_only') {
              return client.from('file_download_settings').upsert(
                {
                  file_id: row.file_id,
                  project_id: projectId,
                  workspace_id: accessCtx.workspace.id,
                  override_project_default: true,
                  downloads_enabled: false,
                  permission_mode: 'disabled',
                  approval_required: false,
                  payment_required: false,
                  updated_by: req.authUser!.id,
                },
                { onConflict: 'file_id' }
              );
            }
            if (row.visibility_status === 'downloadable') {
              return client
                .from('file_download_settings')
                .update({
                  downloads_enabled: true,
                  override_project_default: false,
                  updated_by: req.authUser!.id,
                })
                .eq('file_id', row.file_id)
                .eq('permission_mode', 'disabled');
            }
            return Promise.resolve();
          })
        );

        const releasedCount = validRows.filter(
          (r: { visibility_status: string }) => r.visibility_status !== 'hidden'
        ).length;
        if (releasedCount > 0) {
          const { data: activeClients } = await client
            .from('project_client_access')
            .select('client_user_id')
            .eq('project_id', projectId)
            .eq('access_status', 'active');

          if (activeClients && activeClients.length > 0) {
            await client.from('client_notifications').insert(
              activeClients.map((ac) => ({
                user_id: ac.client_user_id,
                project_id: projectId,
                workspace_id: accessCtx.workspace.id,
                notification_type: 'new_deliverable',
                title: `Deliverables updated on "${String(accessCtx.project.title)}"`,
                description: `${String(accessCtx.workspace.studio_name)} updated client deliverables availability (${releasedCount} visible files).`,
              }))
            );
          }
        }
      }

      res.json({ updated: true });
    }
  );

  // Update Client-Visible Scope Summary, Instructions & Notes (never leaks internal creator notes)
  router.patch(
    '/projects/:projectId/client-access/client-info',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { clientScopeSummary, clientInstructions, clientVisibleNotes } = req.body ?? {};
      const { error } = await client
        .from('projects')
        .update({
          client_scope_summary:
            typeof clientScopeSummary === 'string'
              ? clientScopeSummary.trim().slice(0, 4000) || null
              : null,
          client_instructions:
            typeof clientInstructions === 'string'
              ? clientInstructions.trim().slice(0, 4000) || null
              : null,
          client_visible_notes:
            typeof clientVisibleNotes === 'string'
              ? clientVisibleNotes.trim().slice(0, 4000) || null
              : null,
        })
        .eq('id', projectId);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ ok: true });
    }
  );

  // ===========================================================================
  // B. AUTHENTICATED CLIENT PORTAL ROUTES (/client/*)
  // ===========================================================================
  router.get(
    '/client/portal',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const userId = req.authUser.id;
      const userEmail = req.authUser.email.toLowerCase();

      const clientProfile = await ensureClientProfileRow(reader, userId, userEmail);

      const [{ data: grants, error: grantErr }, { data: invites }, { data: notifications }] =
        await Promise.all([
          reader
            .from('project_client_access')
            .select('id, project_id, workspace_id, access_type, granted_at')
            .eq('client_user_id', userId)
            .eq('access_status', 'active')
            .order('granted_at', { ascending: false }),
          reader
            .from('project_invitations')
            .select(
              'id, project_id, workspace_id, recipient_email, invitation_type, invitation_status, message, expires_at, created_at'
            )
            .ilike('recipient_email', userEmail)
            .order('created_at', { ascending: false }),
          reader
            .from('client_notifications')
            .select('*')
            .or(`user_id.eq.${userId},recipient_email.ilike.${userEmail}`)
            .order('created_at', { ascending: false })
            .limit(40),
        ]);

      if (grantErr) {
        if (grantErr.code === 'PGRST205') {
          res.status(503).json({
            error:
              'Phase 5 Client Portal tables are not initialized yet. Run migration 0005_phase5_client_portal_and_access.sql.',
          });
          return;
        }
        res.status(500).json({ error: grantErr.message });
        return;
      }

      const projectIds = Array.from(
        new Set([
          ...(grants ?? []).map((g) => String(g.project_id)),
          ...(invites ?? []).map((i) => String(i.project_id)),
        ])
      );

      const workspaceIds = Array.from(
        new Set([
          ...(grants ?? []).map((g) => String(g.workspace_id)),
          ...(invites ?? []).map((i) => String(i.workspace_id)),
        ])
      );

      let projectRows: Array<Record<string, unknown>> = [];
      let studioRows: Array<Record<string, unknown>> = [];
      let websiteRows: Array<Record<string, unknown>> = [];
      let visibleFilesRows: Array<Record<string, unknown>> = [];

      if (projectIds.length > 0) {
        const [pRes, wRes, visRes] = await Promise.all([
          reader
            .from('projects')
            .select('id, workspace_id, title, description, template_category, status, cover_image_url, deadline, updated_at')
            .in('id', projectIds)
            .neq('status', 'archived'),
          reader
            .from('project_websites')
            .select('project_id, slug, website_status')
            .in('project_id', projectIds),
          reader
            .from('project_client_visible_files')
            .select('project_id')
            .in('project_id', projectIds)
            .in('visibility_status', ['preview_only', 'downloadable']),
        ]);
        projectRows = (pRes.data ?? []) as Array<Record<string, unknown>>;
        websiteRows = (wRes.data ?? []) as Array<Record<string, unknown>>;
        visibleFilesRows = (visRes.data ?? []) as Array<Record<string, unknown>>;
      }

      if (workspaceIds.length > 0) {
        const wsRes = await reader
          .from('workspaces')
          .select('id, studio_name, logo_url, contact_email')
          .in('id', workspaceIds);
        studioRows = (wsRes.data ?? []) as Array<Record<string, unknown>>;
      }

      const projMap = new Map(projectRows.map((p) => [String(p.id), p]));
      const studioMap = new Map(studioRows.map((s) => [String(s.id), s]));
      const webMap = new Map(websiteRows.map((w) => [String(w.project_id), w]));

      const delivCountMap = new Map<string, number>();
      for (const vf of visibleFilesRows) {
        const pid = String(vf.project_id);
        delivCountMap.set(pid, (delivCountMap.get(pid) ?? 0) + 1);
      }

      const projectCards = (grants ?? [])
        .map((g) => {
          const p = projMap.get(String(g.project_id));
          if (!p) return null;
          const st = studioMap.get(String(g.workspace_id));
          const web = webMap.get(String(g.project_id));
          return {
            accessId: g.id,
            projectId: p.id,
            workspaceId: g.workspace_id,
            title: p.title,
            description: p.description || '',
            templateCategory: p.template_category,
            status: p.status,
            coverImageUrl: p.cover_image_url || null,
            studioName: st?.studio_name || 'Creative Studio',
            studioLogoUrl: st?.logo_url || null,
            studioContactEmail: st?.contact_email || null,
            websiteSlug: web?.website_status === 'published' ? web.slug : null,
            isWebsitePublished: web?.website_status === 'published',
            deliverablesCount: delivCountMap.get(String(p.id)) ?? 0,
            updatedAt: p.updated_at,
            deadline: p.deadline || null,
          };
        })
        .filter(Boolean);

      const nowMs = Date.now();
      const portalInvitations = (invites ?? []).map((inv) => {
        const p = projMap.get(String(inv.project_id));
        const st = studioMap.get(String(inv.workspace_id));
        const expired =
          inv.invitation_status === 'pending' && new Date(inv.expires_at).getTime() < nowMs;
        return {
          id: inv.id,
          projectId: inv.project_id,
          projectTitle: String(p?.title || 'Project Invitation'),
          templateCategory: (p?.template_category as string) || 'photography',
          studioName: String(st?.studio_name || 'Creative Studio'),
          studioLogoUrl: (st?.logo_url as string | null) ?? null,
          recipientEmail: inv.recipient_email,
          invitationType: inv.invitation_type,
          invitationStatus: expired ? 'expired' : inv.invitation_status,
          message: inv.message ?? null,
          expiresAt: inv.expires_at,
          createdAt: inv.created_at,
        };
      });

      const notifList = notifications ?? [];
      const unreadCount = notifList.filter((n) => !n.is_read).length;

      res.json({
        clientProfile,
        projects: projectCards,
        invitations: portalInvitations,
        notifications: notifList,
        unreadCount,
      });
    }
  );

  // Client Project Detail & Presentation Experience
  router.get(
    '/client/projects/:projectId',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const { data: grant } = await reader
        .from('project_client_access')
        .select('id, access_type, workspace_id')
        .eq('project_id', projectId)
        .eq('client_user_id', req.authUser.id)
        .eq('access_status', 'active')
        .maybeSingle();

      if (!grant) {
        res.status(403).json({ error: 'You do not have active client access to this project.' });
        return;
      }

      const [{ data: project }, { data: studio }, website, deliverablesBundle] = await Promise.all([
        reader
          .from('projects')
          .select(
            'id, workspace_id, title, description, template_category, status, cover_image_url, start_date, deadline, client_scope_summary, client_instructions, client_visible_notes, updated_at'
          )
          .eq('id', projectId)
          .neq('status', 'archived')
          .maybeSingle(),
        reader
          .from('workspaces')
          .select('id, studio_name, logo_url, contact_email, contact_phone, website_url, primary_color, accent_color')
          .eq('id', grant.workspace_id)
          .maybeSingle(),
        loadPublishedWebsitePayload(reader, projectId),
        hydrateClientDeliverables(reader, projectId, {
          workspaceId: String(grant.workspace_id),
          clientUserId: req.authUser.id,
        }),
      ]);

      if (!project || !studio) {
        res.status(404).json({ error: 'Project is unavailable.' });
        return;
      }

      await Promise.all([
        reader.from('client_access_logs').insert({
          project_id: projectId,
          workspace_id: grant.workspace_id,
          client_user_id: req.authUser.id,
          access_action: 'client_project_viewed',
          metadata_json: { accessType: grant.access_type },
        }),
        trackAnalyticsEvent(reader, {
          workspaceId: String(grant.workspace_id),
          projectId,
          eventType: 'client_portal_view',
          actorUserId: req.authUser.id,
          actorRole: 'client',
          visitorHash: hashIpAddress(req.authUser.id),
          resourceType: 'project',
          resourceId: projectId,
          dedupeKey: `client_portal:${projectId}:${req.authUser.id}:${new Date().toISOString().slice(0, 13)}`,
        }),
      ]);

      res.json({
        project: {
          id: project.id,
          title: project.title,
          description: project.description || '',
          template_category: project.template_category,
          status: project.status,
          cover_image_url: project.cover_image_url || null,
          start_date: project.start_date || null,
          deadline: project.deadline || null,
          client_scope_summary: project.client_scope_summary || null,
          client_instructions: project.client_instructions || null,
          client_visible_notes: project.client_visible_notes || null,
          updated_at: project.updated_at,
        },
        studio: {
          id: studio.id,
          name: studio.studio_name,
          logo_url: studio.logo_url || null,
          contact_email: studio.contact_email || null,
          contact_phone: studio.contact_phone || null,
          website_url: studio.website_url || null,
          primary_color: studio.primary_color || '#171918',
          accent_color: studio.accent_color || '#B7D96C',
        },
        website,
        deliverables: deliverablesBundle.deliverables,
        deliverySummary: deliverablesBundle.deliverySummary,
        accessType: grant.access_type,
      });
    }
  );

  // Client Deliverable Download (Enforces Phase 7 Policy Engine, Precedence, Version Approval, Payment Entitlement & Zero-Loss Integrity)
  router.get(
    '/client/projects/:projectId/files/:fileId/download',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const fileId = String(req.params.fileId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const [{ data: grant }, { data: file }] = await Promise.all([
        reader
          .from('project_client_access')
          .select('id, workspace_id')
          .eq('project_id', projectId)
          .eq('client_user_id', req.authUser.id)
          .eq('access_status', 'active')
          .maybeSingle(),
        reader
          .from('project_files')
          .select('*')
          .eq('id', fileId)
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null)
          .maybeSingle(),
      ]);

      if (!grant) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'Original file not found.' });
        return;
      }

      const authz = await authorizeAndSignSingleDownload(reader, {
        projectId,
        workspaceId: String(grant.workspace_id),
        file: file as Record<string, unknown>,
        clientUserId: req.authUser.id,
        requesterLabel: req.authUser.email || 'Authenticated Client',
        ipHash: hashIpAddress(req.ip),
        userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 180),
      });

      if (!authz.allowed) {
        res.status(authz.httpStatus).json({ error: authz.error });
        return;
      }

      await reader.from('client_access_logs').insert({
        project_id: projectId,
        workspace_id: grant.workspace_id,
        client_user_id: req.authUser.id,
        access_action: 'client_original_downloaded',
        metadata_json: {
          fileId: file.id,
          filename: authz.originalFilename,
          versionNumber: authz.versionNumber,
        },
      });

      res.json({
        url: authz.url,
        expiresAt: authz.expiresAt,
        originalFilename: authz.originalFilename,
        fileSizeBytes: authz.fileSizeBytes,
        sha256Checksum: authz.sha256Checksum,
      });
    }
  );

  // Client Deliverable Safe Preview URL
  router.get(
    '/client/projects/:projectId/files/:fileId/preview',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const fileId = String(req.params.fileId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const [{ data: grant }, { data: visRow }, { data: file }] = await Promise.all([
        reader
          .from('project_client_access')
          .select('id')
          .eq('project_id', projectId)
          .eq('client_user_id', req.authUser.id)
          .eq('access_status', 'active')
          .maybeSingle(),
        reader
          .from('project_client_visible_files')
          .select('visibility_status')
          .eq('project_id', projectId)
          .eq('file_id', fileId)
          .maybeSingle(),
        reader
          .from('project_files')
          .select('id, workspace_id, original_filename, mime_type, file_extension, storage_key, metadata_json')
          .eq('id', fileId)
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null)
          .maybeSingle(),
      ]);

      if (!grant) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!visRow || visRow.visibility_status === 'hidden' || !file || !file.storage_key) {
        res.status(404).json({ error: 'Deliverable preview unavailable.' });
        return;
      }

      if (file.workspace_id) {
        void trackAnalyticsEvent(reader, {
          workspaceId: String(file.workspace_id),
          projectId,
          eventType: 'file_preview_view',
          actorUserId: req.authUser.id,
          actorRole: 'client',
          visitorHash: hashIpAddress(req.authUser.id),
          resourceType: 'project_file',
          resourceId: fileId,
          dedupeKey: `file_preview:${fileId}:${req.authUser.id}:${new Date().toISOString().slice(0, 13)}`,
        });
      }

      const { data: derivative } = await reader
        .from('file_derivatives')
        .select('storage_key, mime_type')
        .eq('original_file_id', fileId)
        .eq('processing_status', 'ready')
        .limit(1)
        .maybeSingle();

      if (derivative?.storage_key) {
        const signedDeriv = await createSignedDownloadUrl(reader, {
          storagePath: String(derivative.storage_key),
          originalFilename: `preview_${file.original_filename}`,
          forceAttachment: false,
          expiresInSeconds: 300,
        });
        res.json({
          previewable: true,
          url: signedDeriv.url,
          mimeType: derivative.mime_type,
        });
        return;
      }

      const meta = (file.metadata_json ?? {}) as Record<string, unknown>;
      const ext = String(file.file_extension || '').toLowerCase();
      const safePreview =
        meta.isActiveUntrusted !== true &&
        ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'm4v', 'pdf'].includes(ext);

      if (!safePreview) {
        res.json({
          previewable: false,
          reason:
            meta.isActiveUntrusted === true
              ? 'Archive, SVG, and script formats are served strictly as attachment downloads for security.'
              : `No inline browser preview is available for .${ext.toUpperCase()} deliverables.`,
        });
        return;
      }

      const signed = await createSignedDownloadUrl(reader, {
        storagePath: String(file.storage_key),
        originalFilename: String(file.original_filename),
        forceAttachment: false,
        expiresInSeconds: 300,
      });

      res.json({
        previewable: true,
        url: signed.url,
        mimeType: file.mime_type,
      });
    }
  );

  // Update Client Profile
  router.patch(
    '/client/profile',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const { fullName, companyName, phone, avatarUrl, preferences } = req.body ?? {};
      if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 100) {
        res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
        return;
      }

      const cleanAvatar =
        avatarUrl === null
          ? null
          : avatarUrl === undefined
            ? undefined
            : sanitizeImageDataOrUrl(avatarUrl);

      await ensureClientProfileRow(reader, req.authUser.id, req.authUser.email, fullName.trim());

      const profileUpdates: Record<string, unknown> = {
        full_name: fullName.trim(),
        phone: typeof phone === 'string' ? phone.trim().slice(0, 40) || null : null,
      };
      if (cleanAvatar !== undefined) {
        profileUpdates.avatar_url = cleanAvatar;
      }

      await reader.from('profiles').update(profileUpdates).eq('id', req.authUser.id);

      const cpUpdates: Record<string, unknown> = {
        full_name: fullName.trim(),
        company_name:
          typeof companyName === 'string' ? companyName.trim().slice(0, 120) || null : null,
        phone: typeof phone === 'string' ? phone.trim().slice(0, 40) || null : null,
      };
      if (cleanAvatar !== undefined) {
        cpUpdates.avatar_path = cleanAvatar;
      }
      if (preferences && typeof preferences === 'object') {
        cpUpdates.preferences_json = {
          emailNotifications: preferences.emailNotifications !== false,
          portalDensity: preferences.portalDensity === 'compact' ? 'compact' : 'editorial',
        };
      }

      const { data: updated, error } = await reader
        .from('client_profiles')
        .update(cpUpdates)
        .eq('user_id', req.authUser.id)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update client profile.' });
        return;
      }

      res.json({
        clientProfile: {
          ...updated,
          avatar_url: updated.avatar_path ?? null,
        },
      });
    }
  );

  // Accept / Decline Invitation from inside Authenticated Client Portal
  router.post(
    '/client/invitations/:invitationId/accept',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const invitationId = String(req.params.invitationId || '').trim();
      if (!UUID_RE.test(invitationId)) {
        res.status(400).json({ error: 'Invalid invitation ID.' });
        return;
      }

      const { data: inv } = await reader
        .from('project_invitations')
        .select('*')
        .eq('id', invitationId)
        .maybeSingle();

      if (!inv) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (inv.recipient_email.toLowerCase() !== req.authUser.email.toLowerCase()) {
        res.status(403).json({ error: 'This invitation belongs to a different email address.' });
        return;
      }
      if (inv.invitation_status !== 'pending') {
        res.status(409).json({ error: `Invitation is ${inv.invitation_status}.` });
        return;
      }
      if (new Date(inv.expires_at).getTime() < Date.now()) {
        await reader
          .from('project_invitations')
          .update({ invitation_status: 'expired' })
          .eq('id', inv.id);
        res.status(410).json({ error: 'This invitation has expired.' });
        return;
      }

      await ensureClientProfileRow(reader, req.authUser.id, req.authUser.email, inv.recipient_name);

      await reader.from('project_client_access').upsert(
        {
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          client_user_id: req.authUser.id,
          client_record_id: inv.client_record_id,
          access_type: 'client',
          access_status: 'active',
          granted_by: inv.invited_by,
          granted_at: new Date().toISOString(),
          revoked_at: null,
        },
        { onConflict: 'project_id,client_user_id' }
      );

      await Promise.all([
        reader
          .from('project_invitations')
          .update({
            invitation_status: 'accepted',
            accepted_at: new Date().toISOString(),
            accepted_by_user_id: req.authUser.id,
          })
          .eq('id', inv.id),
        inv.client_record_id
          ? reader.from('clients').update({ invite_status: 'accepted' }).eq('id', inv.client_record_id)
          : Promise.resolve(),
        reader.from('client_notifications').insert({
          user_id: req.authUser.id,
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          notification_type: 'invitation_accepted',
          title: 'Project access activated',
          description: 'You accepted the invitation and can now explore the project deliverables.',
        }),
        reader.from('client_access_logs').insert({
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          client_user_id: req.authUser.id,
          access_action: 'invitation_accepted',
          metadata_json: { invitationId: inv.id },
        }),
      ]);

      res.json({ accepted: true, projectId: inv.project_id });
    }
  );

  router.post(
    '/client/invitations/:invitationId/decline',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const invitationId = String(req.params.invitationId || '').trim();
      if (!UUID_RE.test(invitationId)) {
        res.status(400).json({ error: 'Invalid invitation ID.' });
        return;
      }

      const { data: inv } = await reader
        .from('project_invitations')
        .select('id, recipient_email, invitation_status')
        .eq('id', invitationId)
        .maybeSingle();

      if (!inv) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (inv.recipient_email.toLowerCase() !== req.authUser.email.toLowerCase()) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      if (inv.invitation_status !== 'pending') {
        res.status(409).json({ error: `Invitation is already ${inv.invitation_status}.` });
        return;
      }

      await reader
        .from('project_invitations')
        .update({ invitation_status: 'declined' })
        .eq('id', invitationId);

      res.json({ declined: true });
    }
  );

  // Notification Read Controls
  router.patch(
    '/client/notifications/:notificationId/read',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const notificationId = String(req.params.notificationId || '').trim();
      if (!UUID_RE.test(notificationId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }

      const { data: notif } = await reader
        .from('client_notifications')
        .select('*')
        .eq('id', notificationId)
        .maybeSingle();

      if (!notif) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }

      const ownsNotif =
        notif.user_id === req.authUser.id ||
        (typeof notif.recipient_email === 'string' &&
          notif.recipient_email.toLowerCase() === req.authUser.email.toLowerCase());

      if (!ownsNotif) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const { data: updated, error } = await reader
        .from('client_notifications')
        .update({
          user_id: req.authUser.id,
          is_read: true,
          read_at: new Date().toISOString(),
        })
        .eq('id', notificationId)
        .select('*')
        .single();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ notification: updated });
    }
  );

  router.post(
    '/client/notifications/read-all',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const reader = readPrivilegedOrUserClient(req);
      if (!reader || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await reader
        .from('client_notifications')
        .update({ is_read: true, read_at: nowIso, user_id: req.authUser.id })
        .or(`user_id.eq.${req.authUser.id},recipient_email.ilike.${req.authUser.email.toLowerCase()}`)
        .eq('is_read', false);

      res.json({ updated: true });
    }
  );

  // ===========================================================================
  // C. PUBLIC TOKENIZED INVITATION INSPECTION & ACCEPTANCE (/invitations/:token)
  // ===========================================================================
  router.get('/invitations/:token', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(404).json({ status: 'invalid', error: 'Invalid invitation link format.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({
        status: 'invalid',
        error: 'Invitation lookup requires server Supabase admin credentials.',
      });
      return;
    }

    const tokenHash = hashTokenSha256(rawToken);
    const { data: inv } = await admin
      .from('project_invitations')
      .select(
        'id, project_id, workspace_id, recipient_name, recipient_email, invitation_type, invitation_status, message, expires_at'
      )
      .eq('invitation_token_hash', tokenHash)
      .maybeSingle();

    if (!inv) {
      res.status(404).json({ status: 'invalid', error: 'Invitation link was not found.' });
      return;
    }

    const isExpired =
      inv.invitation_status === 'pending' && new Date(inv.expires_at).getTime() < Date.now();
    const effectiveStatus = isExpired ? 'expired' : inv.invitation_status;

    const [{ data: project }, { data: studio }] = await Promise.all([
      admin
        .from('projects')
        .select('id, title, description, template_category, cover_image_url')
        .eq('id', inv.project_id)
        .maybeSingle(),
      admin
        .from('workspaces')
        .select('studio_name, logo_url')
        .eq('id', inv.workspace_id)
        .maybeSingle(),
    ]);

    res.json({
      status: effectiveStatus,
      invitation: {
        id: inv.id,
        project_id: inv.project_id,
        project_title: project?.title || 'Creative Project',
        project_description: project?.description || '',
        template_category: project?.template_category || 'photography',
        cover_image_url: project?.cover_image_url || null,
        studio_name: studio?.studio_name || 'Creative Studio',
        studio_logo_url: studio?.logo_url || null,
        recipient_email: inv.recipient_email,
        recipient_name: inv.recipient_name,
        invitation_type: inv.invitation_type,
        message: inv.message,
        expires_at: inv.expires_at,
      },
    });
  });

  router.post(
    '/invitations/:token/accept',
    requireSupabaseUser,
    async (req: ClientPortalAuthRequest, res: Response) => {
      const admin = readPrivilegedOrUserClient(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Server authentication service unavailable.' });
        return;
      }

      const rawToken = String(req.params.token || '').trim();
      if (!TOKEN_HEX_RE.test(rawToken)) {
        res.status(404).json({ error: 'Invalid invitation token.' });
        return;
      }

      const tokenHash = hashTokenSha256(rawToken);
      const { data: inv } = await admin
        .from('project_invitations')
        .select('*')
        .eq('invitation_token_hash', tokenHash)
        .maybeSingle();

      if (!inv) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (inv.invitation_status !== 'pending') {
        res.status(409).json({
          error:
            inv.invitation_status === 'accepted'
              ? 'This single-use invitation has already been accepted.'
              : `This invitation is ${inv.invitation_status}.`,
        });
        return;
      }
      if (new Date(inv.expires_at).getTime() < Date.now()) {
        await admin
          .from('project_invitations')
          .update({ invitation_status: 'expired' })
          .eq('id', inv.id);
        res.status(410).json({ error: 'This invitation has expired.' });
        return;
      }

      if (inv.recipient_email.toLowerCase() !== req.authUser.email.toLowerCase()) {
        res.status(403).json({
          error: `Please sign in as ${inv.recipient_email} to accept this invitation (currently signed in as ${req.authUser.email}).`,
        });
        return;
      }

      await ensureClientProfileRow(admin, req.authUser.id, req.authUser.email, inv.recipient_name);

      await admin.from('project_client_access').upsert(
        {
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          client_user_id: req.authUser.id,
          client_record_id: inv.client_record_id,
          access_type: 'client',
          access_status: 'active',
          granted_by: inv.invited_by,
          granted_at: new Date().toISOString(),
          revoked_at: null,
        },
        { onConflict: 'project_id,client_user_id' }
      );

      const { data: project } = await admin
        .from('projects')
        .select('title')
        .eq('id', inv.project_id)
        .maybeSingle();

      await Promise.all([
        admin
          .from('project_invitations')
          .update({
            invitation_status: 'accepted',
            accepted_at: new Date().toISOString(),
            accepted_by_user_id: req.authUser.id,
          })
          .eq('id', inv.id),
        inv.client_record_id
          ? admin.from('clients').update({ invite_status: 'accepted' }).eq('id', inv.client_record_id)
          : Promise.resolve(),
        admin.from('client_notifications').insert({
          user_id: req.authUser.id,
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          notification_type: 'invitation_accepted',
          title: `Joined "${project?.title || 'Project'}"`,
          description: 'Invitation accepted. This project is now available in your Client Portal.',
        }),
        admin.from('client_access_logs').insert({
          project_id: inv.project_id,
          workspace_id: inv.workspace_id,
          client_user_id: req.authUser.id,
          access_action: 'invitation_token_accepted',
          metadata_json: { invitationId: inv.id },
        }),
      ]);

      res.json({
        accepted: true,
        projectId: inv.project_id,
        projectTitle: project?.title || 'Project',
      });
    }
  );

  router.post('/invitations/:token/decline', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(404).json({ error: 'Invalid invitation link.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Server authentication service unavailable.' });
      return;
    }

    const tokenHash = hashTokenSha256(rawToken);
    const { data: inv } = await admin
      .from('project_invitations')
      .select('id, invitation_status')
      .eq('invitation_token_hash', tokenHash)
      .maybeSingle();

    if (!inv) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    if (inv.invitation_status !== 'pending') {
      res.status(409).json({ error: `Invitation is already ${inv.invitation_status}.` });
      return;
    }

    await admin
      .from('project_invitations')
      .update({ invitation_status: 'declined' })
      .eq('id', inv.id);

    res.json({ declined: true });
  });

  router.post('/invitations/:token/open-guest', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(404).json({ error: 'Invalid invitation link.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Guest link creation requires server Supabase admin credentials.' });
      return;
    }

    const tokenHash = hashTokenSha256(rawToken);
    const { data: inv } = await admin
      .from('project_invitations')
      .select('*')
      .eq('invitation_token_hash', tokenHash)
      .maybeSingle();

    if (!inv) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    if (inv.invitation_status === 'revoked' || inv.invitation_status === 'declined') {
      res.status(409).json({ error: `This invitation is ${inv.invitation_status}.` });
      return;
    }
    if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
      await admin
        .from('project_invitations')
        .update({ invitation_status: 'expired' })
        .eq('id', inv.id);
      res.status(410).json({ error: 'This invitation has expired.' });
      return;
    }

    const { data: projectRow } = await admin
      .from('projects')
      .select('id, status, is_published')
      .eq('id', inv.project_id)
      .maybeSingle();

    if (!projectRow || projectRow.status === 'archived') {
      res.status(404).json({ error: 'This project is no longer available.' });
      return;
    }

    if (!projectRow.is_published) {
      await admin
        .from('projects')
        .update({ is_published: true })
        .eq('id', inv.project_id);
    }

    const guestRawToken = generateSecureTokenHex();
    const guestTokenHash = hashTokenSha256(guestRawToken);
    const guestLabel = inv.recipient_name
      ? `Client Invite (${inv.recipient_name})`
      : `Client Invite (${inv.recipient_email})`;

    const { data: guestRow, error: guestErr } = await admin
      .from('project_guest_access')
      .insert({
        project_id: inv.project_id,
        workspace_id: inv.workspace_id,
        label: guestLabel.slice(0, 100),
        token_hash: guestTokenHash,
        require_email_verification: false,
        guest_email: inv.recipient_email,
        expires_at: inv.expires_at,
        created_by: inv.invited_by,
      })
      .select('id')
      .single();

    if (guestErr || !guestRow) {
      res.status(500).json({ error: guestErr?.message || 'Could not open guest project session.' });
      return;
    }

    await Promise.all([
      inv.invitation_status === 'pending'
        ? admin
            .from('project_invitations')
            .update({
              invitation_status: 'accepted',
              accepted_at: new Date().toISOString(),
            })
            .eq('id', inv.id)
        : Promise.resolve(),
      inv.client_record_id
        ? admin.from('clients').update({ invite_status: 'accepted' }).eq('id', inv.client_record_id)
        : Promise.resolve(),
      admin.from('client_access_logs').insert({
        project_id: inv.project_id,
        workspace_id: inv.workspace_id,
        guest_access_id: guestRow.id,
        access_action: 'guest_invitation_opened_without_signin',
        metadata_json: { invitationId: inv.id, recipientEmail: inv.recipient_email },
      }),
    ]);

    res.json({
      guestToken: guestRawToken,
      projectId: inv.project_id,
    });
  });

  // ===========================================================================
  // D. SECURE HASHED-TOKEN GUEST ACCESS (/guest-access/:token/*)
  // ===========================================================================
  router.post('/guest-access/:token/verify', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(404).json({ status: 'invalid', error: 'Invalid guest access link.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({
        status: 'invalid',
        error: 'Guest link verification requires server Supabase admin credentials.',
      });
      return;
    }

    const tokenHash = hashTokenSha256(rawToken);
    const { data: guest } = await admin
      .from('project_guest_access')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!guest) {
      res.status(404).json({ status: 'invalid', error: 'Guest link not found.' });
      return;
    }

    if (guest.revoked_at) {
      res.status(403).json({ status: 'revoked', error: 'This guest link has been revoked by the studio.' });
      return;
    }

    if (guest.expires_at && new Date(guest.expires_at).getTime() < Date.now()) {
      res.status(410).json({ status: 'expired', error: 'This guest link has expired.' });
      return;
    }

    const [{ data: project }, { data: studio }, website, { data: websiteStatusRow }] = await Promise.all([
      admin
        .from('projects')
        .select(
          'id, workspace_id, title, description, template_category, status, is_published, cover_image_url, start_date, deadline, client_scope_summary, client_instructions, client_visible_notes, updated_at'
        )
        .eq('id', guest.project_id)
        .maybeSingle(),
      admin
        .from('workspaces')
        .select('id, studio_name, logo_url, contact_email, contact_phone, website_url, primary_color, accent_color')
        .eq('id', guest.workspace_id)
        .maybeSingle(),
      loadPublishedWebsitePayload(admin, String(guest.project_id)),
      admin
        .from('project_websites')
        .select('website_status')
        .eq('project_id', guest.project_id)
        .maybeSingle(),
    ]);

    if (!project || !studio || project.status === 'archived') {
      res.status(404).json({ status: 'unpublished', error: 'Project is unavailable.' });
      return;
    }

    // Block explicitly unpublished websites unless project itself is marked published
    const explicitlyUnpublished = websiteStatusRow?.website_status === 'unpublished' && !project.is_published;
    if (explicitlyUnpublished) {
      res.status(403).json({
        status: 'unpublished',
        error: 'This project has been taken offline by the studio.',
      });
      return;
    }

    const body = req.body ?? {};
    const suppliedProof = typeof body.guestSessionToken === 'string' ? body.guestSessionToken : '';
    const hasValidProof = verifyGuestSessionProof(suppliedProof, String(guest.id), tokenHash);

    const needsPassword = Boolean(guest.password_hash);
    const needsEmail = Boolean(guest.require_email_verification);

    if (!hasValidProof && (needsPassword || needsEmail)) {
      const suppliedPassword = typeof body.password === 'string' ? body.password.trim() : '';
      const suppliedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      let passwordOk = !needsPassword;
      if (needsPassword && suppliedPassword) {
        passwordOk = verifyGuestPasswordScrypt(suppliedPassword, String(guest.password_hash));
      }

      let emailOk = !needsEmail;
      if (needsEmail && suppliedEmail && EMAIL_RE.test(suppliedEmail)) {
        if (guest.guest_email) {
          emailOk = suppliedEmail === String(guest.guest_email).toLowerCase();
        } else {
          emailOk = true;
        }
      }

      if (!passwordOk || !emailOk) {
        const attempted = Boolean(suppliedPassword || suppliedEmail);
        res.json({
          status: 'requires_auth_factors',
          requiresPassword: needsPassword,
          requiresEmailVerification: needsEmail,
          guestEmailHint: guest.guest_email
            ? String(guest.guest_email).replace(/^(.)(.*)(@.*)$/, '$1***$3')
            : null,
          label: guest.label,
          studio: {
            id: studio.id,
            name: studio.studio_name,
            logo_url: studio.logo_url || null,
            contact_email: studio.contact_email || null,
            contact_phone: null,
            website_url: null,
            primary_color: studio.primary_color || '#171918',
            accent_color: studio.accent_color || '#B7D96C',
          },
          error: attempted
            ? !passwordOk
              ? 'Incorrect guest link passcode.'
              : 'Please enter the authorized guest email address.'
            : undefined,
        });
        return;
      }

      if (needsEmail && suppliedEmail) {
        await admin
          .from('project_guest_access')
          .update({
            guest_verified_at: new Date().toISOString(),
            guest_email: guest.guest_email || suppliedEmail,
          })
          .eq('id', guest.id);
      }
    }

    const sessionProof = signGuestSessionProof(String(guest.id), tokenHash, 3600);
    const deliverablesBundle = await hydrateClientDeliverables(admin, String(guest.project_id), {
      workspaceId: String(guest.workspace_id),
      clientUserId: null,
      guestAccessId: String(guest.id),
      guestExpiresAt: (guest.expires_at as string | null) ?? null,
      includeProjectFilesIfUnconfigured: true,
      defaultFallbackVisibility: 'downloadable',
    });

    await admin.from('client_access_logs').insert({
      project_id: guest.project_id,
      workspace_id: guest.workspace_id,
      guest_access_id: guest.id,
      access_action: 'guest_link_viewed',
      metadata_json: { label: guest.label },
    });

    res.json({
      status: 'ok',
      guestSessionToken: sessionProof,
      label: guest.label,
      expiresAt: guest.expires_at,
      studio: {
        id: studio.id,
        name: studio.studio_name,
        logo_url: studio.logo_url || null,
        contact_email: studio.contact_email || null,
        contact_phone: studio.contact_phone || null,
        website_url: studio.website_url || null,
        primary_color: studio.primary_color || '#171918',
        accent_color: studio.accent_color || '#B7D96C',
      },
      project: {
        id: project.id,
        title: project.title,
        description: project.description || '',
        template_category: project.template_category,
        status: project.status,
        cover_image_url: project.cover_image_url || null,
        start_date: project.start_date || null,
        deadline: project.deadline || null,
        client_scope_summary: project.client_scope_summary || null,
        client_instructions: project.client_instructions || null,
        client_visible_notes: project.client_visible_notes || null,
        updated_at: project.updated_at,
      },
      website,
      deliverables: deliverablesBundle.deliverables,
      deliverySummary: deliverablesBundle.deliverySummary,
    });
  });

  // Guest Original File Download (enforces Phase 7 Policy Engine, guest session proof, unpublished block, non-revoked/non-expired)
  router.get('/guest-access/:token/files/:fileId/download', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    const fileId = String(req.params.fileId || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken) || !UUID_RE.test(fileId)) {
      res.status(400).json({ error: 'Invalid guest download request.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin || !isSupabaseStorageConfigured()) {
      res.status(503).json({ error: 'Guest download service unavailable.' });
      return;
    }

    const tokenHash = hashTokenSha256(rawToken);
    const { data: guest } = await admin
      .from('project_guest_access')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!guest || guest.revoked_at) {
      res.status(403).json({ error: 'Guest link invalid or revoked.' });
      return;
    }
    if (guest.expires_at && new Date(guest.expires_at).getTime() < Date.now()) {
      res.status(410).json({ error: 'Guest link expired.' });
      return;
    }

    if (guest.password_hash || guest.require_email_verification) {
      const proof = String(req.headers['x-guest-session'] || '');
      if (!verifyGuestSessionProof(proof, String(guest.id), tokenHash)) {
        res.status(403).json({ error: 'Guest verification required before downloading files.' });
        return;
      }
    }

    const [{ data: project }, { data: website }, { data: file }, { data: visRow }] = await Promise.all([
      admin
        .from('projects')
        .select('id, workspace_id, status, is_published')
        .eq('id', guest.project_id)
        .maybeSingle(),
      admin
        .from('project_websites')
        .select('website_status')
        .eq('project_id', guest.project_id)
        .maybeSingle(),
      admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .eq('project_id', guest.project_id)
        .eq('storage_status', 'stored')
        .is('deleted_at', null)
        .maybeSingle(),
      admin
        .from('project_client_visible_files')
        .select('visibility_status')
        .eq('project_id', guest.project_id)
        .eq('file_id', fileId)
        .maybeSingle(),
    ]);

    const explicitlyUnpublished = website?.website_status === 'unpublished' && !project?.is_published;
    if (!project || project.status === 'archived' || explicitlyUnpublished) {
      res.status(403).json({ error: 'Project is unavailable.' });
      return;
    }

    if (!file || !file.storage_key) {
      res.status(404).json({ error: 'Original deliverable not found.' });
      return;
    }

    if (visRow?.visibility_status === 'hidden') {
      res.status(404).json({ error: 'This deliverable is hidden from client access.' });
      return;
    }

    const authz = await authorizeAndSignSingleDownload(admin, {
      projectId: String(guest.project_id),
      workspaceId: String(guest.workspace_id),
      file: file as Record<string, unknown>,
      clientUserId: null,
      guestAccessId: String(guest.id),
      guestExpiresAt: (guest.expires_at as string | null) ?? null,
      fallbackVisibility: 'downloadable',
      requesterLabel: `Guest (${String(guest.label || 'Guest Link')})`,
      ipHash: hashIpAddress(req.ip),
      userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 180),
    });

    if (!authz.allowed) {
      res.status(authz.httpStatus).json({ error: authz.error });
      return;
    }

    await admin.from('client_access_logs').insert({
      project_id: guest.project_id,
      workspace_id: guest.workspace_id,
      guest_access_id: guest.id,
      access_action: 'guest_original_downloaded',
      metadata_json: {
        fileId: file.id,
        filename: authz.originalFilename,
        versionNumber: authz.versionNumber,
      },
    });

    res.json({
      url: authz.url,
      expiresAt: authz.expiresAt,
      originalFilename: authz.originalFilename,
      fileSizeBytes: authz.fileSizeBytes,
      sha256Checksum: authz.sha256Checksum,
    });
  });

  return router;
}
