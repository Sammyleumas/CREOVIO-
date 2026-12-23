import 'dotenv/config';
import { randomUUID } from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import type {
  CreativeProfession,
  ProjectStatus,
  ProjectVisibility,
  TemplateCategory,
} from './src/types/database.ts';
import {
  getConfiguredSupabasePublishableKey,
  getConfiguredSupabaseServiceRoleKey,
  getConfiguredSupabaseUrl,
  isSupabaseAdminConfigured,
  isSupabaseStorageConfigured,
  SUPABASE_STORAGE_BUCKET,
} from './server/supabaseStorage.ts';
import { createStorageRouter } from './server/storageRoutes.ts';
import { createWebsiteRouter } from './server/websiteRoutes.ts';
import {
  createClientPortalRouter,
  hydrateClientDeliverables,
} from './server/clientPortalRoutes.ts';
import { createCollaborationRouter } from './server/collaborationRoutes.ts';
import { createDeliveryRouter } from './server/deliveryRoutes.ts';
import { createAnalyticsRouter } from './server/analyticsRoutes.ts';
import { createTeamRouter } from './server/teamRoutes.ts';
import { createNotificationRouter } from './server/notificationRoutes.ts';
import { createBillingRouter } from './server/billingRoutes.ts';
import { createAdminRouter } from './server/adminRoutes.ts';
import { createProofingRouter } from './server/proofingRoutes.ts';
import { checkWorkspaceProjectQuota } from './server/billingService.ts';
import {
  authorizeAndSignSingleDownload,
  loadProjectDownloadContext,
  MAX_ZIP_FILE_COUNT,
  MAX_ZIP_TOTAL_BYTES,
  recordDownloadAttempt,
  resolveEffectiveFileDownloadPolicy,
  streamAuthorizedZipArchive,
  toLegacyPolicyMode,
} from './server/deliveryService.ts';
import { hashIpAddress } from './server/fileSecurity.ts';
import {
  logWorkspaceActivity,
  resolveActorDisplayName,
  resolveProjectTeamAccess,
  resolveWorkspaceMemberContext,
  syncProjectTeamAssignments,
} from './server/teamAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_PROFESSIONS = new Set<CreativeProfession>([
  'photographer',
  'videographer',
  'graphic_designer',
  'brand_identity_designer',
  'web_designer',
  'web_developer',
  'creative_agency',
]);

const ALLOWED_CATEGORIES = new Set<TemplateCategory>([
  'photography',
  'videography',
  'graphic_design',
  'brand_identity',
  'web_design_dev',
  'other_creative',
]);

const ALLOWED_STATUSES = new Set<ProjectStatus>([
  'draft',
  'in_progress',
  'in_review',
  'revision_requested',
  'revision_in_progress',
  'approved',
  'completed',
  'archived',
]);

const ALLOWED_VISIBILITIES = new Set<ProjectVisibility>([
  'private',
  'link',
  'password',
  'portal_only',
]);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeImageInput(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed.slice(0, 14_500_000);
  }
  return null;
}

function sanitizeHttpUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 240);
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function getSupabaseAdmin() {
  const url = getConfiguredSupabaseUrl();
  const serviceKey = getConfiguredSupabaseServiceRoleKey();
  if (!url || !serviceKey) {
    return null;
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getSupabasePublicClient() {
  const url = getConfiguredSupabaseUrl();
  const publishableKey = getConfiguredSupabasePublishableKey();
  if (!url || !publishableKey) {
    return null;
  }
  return createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getSupabaseForUserToken(token: string) {
  const url = getConfiguredSupabaseUrl();
  const publishableKey = getConfiguredSupabasePublishableKey();
  if (!url || !publishableKey || !token) {
    return null;
  }
  return createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

function getSupabaseForRequest(req: AuthenticatedRequest) {
  const admin = getSupabaseAdmin();
  if (admin) return admin;
  if (req.authToken) {
    return getSupabaseForUserToken(req.authToken);
  }
  return null;
}

function getServiceStatus() {
  const supabaseUrl = getConfiguredSupabaseUrl();
  const supabaseAnonKey = getConfiguredSupabasePublishableKey();

  const paystackPublic = process.env.VITE_PAYSTACK_PUBLIC_KEY?.trim() ?? '';
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim() ?? '';

  return {
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    supabaseAdminConfigured: isSupabaseAdminConfigured(),
    storageConfigured: isSupabaseStorageConfigured(),
    paystackConfigured: Boolean(paystackPublic && paystackSecret),
    supabaseUrl: supabaseUrl || undefined,
    appUrl: process.env.APP_URL?.trim() || `http://localhost:${PORT}`,
  };
}

function slugifyStudioName(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'studio'}-${suffix}`;
}

interface AuthenticatedRequest extends Request {
  rawBody?: Buffer;
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
    userRole?: string;
  };
}

async function requireSupabaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const verifier = getSupabaseAdmin() ?? getSupabasePublicClient();
  if (!verifier) {
    res.status(503).json({
      error:
        'Supabase project credentials (VITE_SUPABASE_URL and publishable/anon key) are not configured.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authorization token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authorization token.' });
    return;
  }

  const { data, error } = await verifier.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  req.authToken = token;
  req.authUser = {
    id: data.user.id,
    email: data.user.email ?? '',
    userRole: data.user.user_metadata?.role === 'client' ? 'client' : 'creator',
  };
  next();
}

type AdminClient = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

async function resolveUserWorkspace(admin: AdminClient, userId: string) {
  const { data: owned } = await admin
    .from('workspaces')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (owned) return owned;

  const { data: membership } = await admin
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  if (!membership?.workspace_id) return null;

  const { data: memberWs } = await admin
    .from('workspaces')
    .select('*')
    .eq('id', membership.workspace_id)
    .maybeSingle();

  return memberWs ?? null;
}

async function computeWorkspaceStats(admin: AdminClient, workspaceId: string) {
  const [{ data: sub }, { data: projects }, { data: storage }, { count: clientCount }] =
    await Promise.all([
      admin
        .from('subscriptions')
        .select(
          'plan_code, plan_name, status, billing_interval, storage_limit_bytes, active_projects_limit, team_members_limit, custom_branding_enabled, custom_domain_enabled, cancel_at_period_end, current_period_end'
        )
        .eq('workspace_id', workspaceId)
        .maybeSingle(),
      admin
        .from('projects')
        .select('id, status')
        .eq('workspace_id', workspaceId),
      admin
        .from('storage_usage')
        .select('originals_bytes, previews_bytes, attachments_bytes, reserved_bytes, total_bytes, file_count')
        .eq('workspace_id', workspaceId)
        .maybeSingle(),
      admin
        .from('clients')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId),
    ]);

  const rows = projects ?? [];
  const projectIds = rows.map((p) => p.id);

  let pendingRevisionsCount = 0;
  if (projectIds.length > 0) {
    const { count: revCount } = await admin
      .from('revision_requests')
      .select('id', { count: 'exact', head: true })
      .in('project_id', projectIds)
      .in('status', ['requested', 'in_progress', 'ready_for_review']);
    pendingRevisionsCount = revCount ?? 0;
  }

  return {
    subscription: sub ?? null,
    stats: {
      totalProjects: rows.length,
      activeProjects: rows.filter((p) =>
        ['in_progress', 'in_review', 'revision_requested', 'revision_in_progress'].includes(
          p.status
        )
      ).length,
      awaitingClientReview: rows.filter((p) => p.status === 'in_review').length,
      awaitingApproval: rows.filter((p) =>
        ['in_review', 'revision_in_progress'].includes(p.status)
      ).length,
      completedProjects: rows.filter((p) => ['approved', 'completed'].includes(p.status)).length,
      pendingRevisionsCount:
        pendingRevisionsCount + rows.filter((p) => p.status === 'revision_requested').length,
      storageUsedBytes: Number(storage?.total_bytes ?? 0),
      originalsBytes: Number(storage?.originals_bytes ?? 0),
      previewsBytes: Number(storage?.previews_bytes ?? 0),
      reservedBytes: Number(storage?.reserved_bytes ?? 0),
      totalFilesCount: Number(storage?.file_count ?? 0),
      totalClients: clientCount ?? 0,
    },
  };
}

async function logActivity(
  admin: AdminClient,
  params: {
    projectId: string;
    workspaceId: string;
    actorUserId: string;
    actorName: string;
    actionType: string;
    summary: string;
  }
) {
  await admin.from('project_activity').insert({
    project_id: params.projectId,
    workspace_id: params.workspaceId,
    actor_user_id: params.actorUserId,
    actor_name: params.actorName,
    action_type: params.actionType,
    summary: params.summary,
  });
}

export async function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '20mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & Config Status (never exposes secret values)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'creovio',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config/status', (_req, res) => {
    res.json(getServiceStatus());
  });

  // Public browser-safe Supabase Project URL & Publishable Key (NEVER exposes service_role or server secrets)
  app.get('/api/config/public', (_req, res) => {
    const supabaseUrl = getConfiguredSupabaseUrl();
    const supabasePublishableKey = getConfiguredSupabasePublishableKey();
    res.json({
      supabaseUrl: supabaseUrl || null,
      supabasePublishableKey: supabasePublishableKey || null,
    });
  });

  // Non-destructive live verification of Auth, PostgreSQL schema, and private bucket "creovio-files"
  app.get('/api/config/verify-supabase', async (_req, res) => {
    const url = getConfiguredSupabaseUrl();
    const publishableKey = getConfiguredSupabasePublishableKey();
    const serviceKey = getConfiguredSupabaseServiceRoleKey();
    const activeKey = serviceKey || publishableKey;

    if (!url || !activeKey) {
      res.status(503).json({
        connected: false,
        supabaseUrl: null,
        error: 'Supabase URL and Publishable Key are not configured.',
      });
      return;
    }

    const result: {
      connected: boolean;
      supabaseUrl: string;
      authReachable: boolean;
      authProviders: string[];
      databaseSchemaReady: boolean;
      missingTables: string[];
      missingColumns: string[];
      templatesCount: number;
      storageBucketReady: boolean;
      storageBucketPrivate: boolean;
      adminKeyConfigured: boolean;
      error?: string;
    } = {
      connected: true,
      supabaseUrl: url,
      authReachable: false,
      authProviders: [],
      databaseSchemaReady: false,
      missingTables: [],
      missingColumns: [],
      templatesCount: 0,
      storageBucketReady: false,
      storageBucketPrivate: false,
      adminKeyConfigured: isSupabaseAdminConfigured(),
    };

    try {
      const authRes = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/settings`, {
        headers: { apikey: publishableKey || activeKey, Authorization: `Bearer ${publishableKey || activeKey}` },
      });
      if (authRes.ok) {
        result.authReachable = true;
        const authJson = (await authRes.json().catch(() => ({}))) as {
          external?: Record<string, boolean>;
        };
        result.authProviders = Object.entries(authJson.external || {})
          .filter(([, enabled]) => Boolean(enabled))
          .map(([name]) => name);
      }
    } catch {
      result.authReachable = false;
    }

    const requiredTables = [
      'profiles',
      'workspaces',
      'projects',
      'clients',
      'project_templates',
      'project_files',
      'file_folders',
      'file_upload_sessions',
      'storage_usage',
      'project_websites',
      'website_sections',
      'website_media',
      'website_publication_logs',
      'client_profiles',
      'project_client_access',
      'project_invitations',
      'project_guest_access',
      'project_client_visible_files',
      'notifications',
      'client_notifications',
      'client_access_logs',
      'project_messages',
      'message_read_receipts',
      'file_comments',
      'image_annotations',
      'image_annotation_replies',
      'video_comments',
      'revision_history',
      'approval_requests',
      'approval_history',
      'project_download_settings',
      'file_download_settings',
      'payment_entitlements',
      'download_records',
      'workspace_invitations',
      'project_team_assignments',
      'notification_preferences',
      'email_notification_logs',
      'subscriptions',
      'payment_transactions',
      'platform_settings',
      'payment_webhook_events',
      'platform_audit_logs',
    ];

    const client = createClient(url, activeKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const tableChecks = await Promise.all(
      requiredTables.map(async (table) => {
        const { error, status } = await client.from(table).select('*').limit(1);
        const missing =
          status === 404 ||
          (Boolean(error) &&
            (error?.code === 'PGRST205' ||
              error?.message?.toLowerCase().includes('could not find the table') ||
              error?.message?.toLowerCase().includes('does not exist')));
        return { table, missing };
      })
    );

    result.missingTables = tableChecks.filter((c) => c.missing).map((c) => c.table);

    const columnProbes: Array<{ table: string; column: string }> = [
      { table: 'notifications', column: 'dismissed_at' },
      { table: 'notifications', column: 'category' },
      { table: 'client_notifications', column: 'dismissed_at' },
      { table: 'project_download_settings', column: 'payment_amount_kobo' },
      { table: 'project_download_settings', column: 'payment_currency' },
      { table: 'project_download_settings', column: 'payment_description' },
    ];

    const columnChecks = await Promise.all(
      columnProbes.map(async ({ table, column }) => {
        if (result.missingTables.includes(table)) return null;
        const { error } = await client.from(table).select(column).limit(1);
        if (!error) return null;
        const msg = String(error.message || '').toLowerCase();
        if (
          error.code === '42703' ||
          error.code === 'PGRST204' ||
          msg.includes('does not exist') ||
          msg.includes('schema cache')
        ) {
          return `${table}.${column}`;
        }
        return null;
      })
    );
    result.missingColumns = columnChecks.filter((c): c is string => Boolean(c));
    result.databaseSchemaReady =
      result.missingTables.length === 0 && result.missingColumns.length === 0;

    if (!result.missingTables.includes('project_templates')) {
      const { count } = await client
        .from('project_templates')
        .select('id', { count: 'exact', head: true });
      result.templatesCount = count ?? 0;
    }

    if (serviceKey) {
      const { data: bucket, error: bucketErr } = await client.storage.getBucket(SUPABASE_STORAGE_BUCKET);
      if (!bucketErr && bucket) {
        result.storageBucketReady = true;
        result.storageBucketPrivate = !bucket.public;
      }
    } else {
      try {
        const listRes = await fetch(
          `${url.replace(/\/+$/, '')}/storage/v1/object/list/${SUPABASE_STORAGE_BUCKET}`,
          {
            method: 'POST',
            headers: {
              apikey: publishableKey || activeKey,
              Authorization: `Bearer ${publishableKey || activeKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ prefix: '', limit: 1 }),
          }
        );
        const listJson = (await listRes.json().catch(() => ({}))) as { error?: string; message?: string };
        const bucketMissing =
          listRes.status === 404 ||
          String(listJson?.message || listJson?.error || '')
            .toLowerCase()
            .includes('bucket not found');

        const pubProbe = await fetch(
          `${url.replace(/\/+$/, '')}/storage/v1/object/public/${SUPABASE_STORAGE_BUCKET}/__probe__.txt`
        );
        const pubJson = (await pubProbe.json().catch(() => ({}))) as { message?: string };
        const pubBucketMissing =
          String(pubJson?.message || '')
            .toLowerCase()
            .includes('bucket not found');

        result.storageBucketReady = !bucketMissing && !pubBucketMissing;
        result.storageBucketPrivate = pubBucketMissing;
      } catch {
        result.storageBucketReady = false;
      }
    }

    res.json(result);
  });

  // Protected: Complete Creator Onboarding (creates/updates profile, workspace, starter subscription)
  app.post('/api/auth/onboarding', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const {
      fullName,
      studioName,
      profession,
      contactEmail,
      phone,
      websiteUrl,
      primaryColor,
      accentColor,
      backgroundColor,
      avatarUrl,
      logoUrl,
    } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 100) {
      res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
      return;
    }

    if (typeof studioName !== 'string' || studioName.trim().length < 2 || studioName.trim().length > 100) {
      res.status(400).json({ error: 'Business or studio name must be between 2 and 100 characters.' });
      return;
    }

    if (typeof profession !== 'string' || !ALLOWED_PROFESSIONS.has(profession as CreativeProfession)) {
      res.status(400).json({ error: 'Please select a valid creative profession.' });
      return;
    }

    const safePrimary =
      typeof primaryColor === 'string' && HEX_COLOR_RE.test(primaryColor) ? primaryColor : '#24262B';
    const safeAccent =
      typeof accentColor === 'string' && HEX_COLOR_RE.test(accentColor) ? accentColor : '#315BDB';
    const safeBg =
      typeof backgroundColor === 'string' && HEX_COLOR_RE.test(backgroundColor)
        ? backgroundColor
        : '#F6F3ED';

    const cleanAvatar =
      typeof avatarUrl === 'string' && (avatarUrl.startsWith('https://') || avatarUrl.startsWith('data:image/'))
        ? avatarUrl.slice(0, 14_500_000)
        : null;
    const cleanLogo =
      typeof logoUrl === 'string' && (logoUrl.startsWith('https://') || logoUrl.startsWith('data:image/'))
        ? logoUrl.slice(0, 14_500_000)
        : null;

    const userId = req.authUser.id;
    const userEmail = req.authUser.email;

    try {
      const { error: profileError } = await admin
        .from('profiles')
        .upsert(
          {
            id: userId,
            email: userEmail,
            full_name: fullName.trim(),
            role: 'creator',
            creative_profession: profession,
            phone: typeof phone === 'string' ? phone.trim().slice(0, 40) : null,
            avatar_url: cleanAvatar,
            onboarding_completed: true,
          },
          { onConflict: 'id' }
        );

      if (profileError) {
        res.status(500).json({ error: `Failed to save profile: ${profileError.message}` });
        return;
      }

      const { data: existingWorkspace } = await admin
        .from('workspaces')
        .select('id')
        .eq('owner_id', userId)
        .maybeSingle();

      let workspaceId = existingWorkspace?.id as string | undefined;

      if (workspaceId) {
        const { error: wsUpdateError } = await admin
          .from('workspaces')
          .update({
            studio_name: studioName.trim(),
            profession,
            contact_email:
              typeof contactEmail === 'string' && contactEmail.trim()
                ? contactEmail.trim().slice(0, 120)
                : userEmail,
            contact_phone: typeof phone === 'string' ? phone.trim().slice(0, 40) : null,
            website_url:
              typeof websiteUrl === 'string' && websiteUrl.trim().startsWith('https://')
                ? websiteUrl.trim().slice(0, 200)
                : null,
            primary_color: safePrimary,
            accent_color: safeAccent,
            background_color: safeBg,
            logo_url: cleanLogo,
          })
          .eq('id', workspaceId);

        if (wsUpdateError) {
          res.status(500).json({ error: `Failed to update workspace: ${wsUpdateError.message}` });
          return;
        }
      } else {
        const candidateWorkspaceId = randomUUID();
        const { error: wsCreateError } = await admin
          .from('workspaces')
          .insert({
            id: candidateWorkspaceId,
            owner_id: userId,
            studio_name: studioName.trim(),
            slug: slugifyStudioName(studioName.trim()),
            profession,
            contact_email:
              typeof contactEmail === 'string' && contactEmail.trim()
                ? contactEmail.trim().slice(0, 120)
                : userEmail,
            contact_phone: typeof phone === 'string' ? phone.trim().slice(0, 40) : null,
            website_url:
              typeof websiteUrl === 'string' && websiteUrl.trim().startsWith('https://')
                ? websiteUrl.trim().slice(0, 200)
                : null,
            primary_color: safePrimary,
            accent_color: safeAccent,
            background_color: safeBg,
            logo_url: cleanLogo,
          });

        if (wsCreateError) {
          const isRls = wsCreateError.message.toLowerCase().includes('row-level security');
          res.status(500).json({
            error: isRls
              ? `Failed to create workspace: ${wsCreateError.message}. Run the Supabase RLS onboarding policy patch (0008 migration) in Supabase Dashboard -> SQL Editor.`
              : `Failed to create workspace: ${wsCreateError.message}`,
          });
          return;
        }
        workspaceId = candidateWorkspaceId;

        const seedResults = await Promise.allSettled([
          admin.from('workspace_members').upsert(
            {
              workspace_id: workspaceId,
              user_id: userId,
              invited_email: userEmail,
              role: 'owner',
              status: 'active',
            },
            { onConflict: 'workspace_id,invited_email' }
          ),
          admin.from('subscriptions').upsert(
            {
              workspace_id: workspaceId,
              plan_code: 'starter',
              plan_name: 'Starter',
              status: 'active',
              storage_limit_bytes: 5 * 1024 * 1024 * 1024,
              active_projects_limit: 5,
              team_members_limit: 1,
            },
            { onConflict: 'workspace_id' }
          ),
          admin.from('storage_usage').upsert(
            { workspace_id: workspaceId },
            { onConflict: 'workspace_id' }
          ),
        ]);
        void seedResults;
      }

      res.json({ ok: true, workspaceId });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({ error: message });
    }
  });

  // Protected: Bootstrap Workspace Shell from real PostgreSQL records
  app.get('/api/workspace/bootstrap', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const userId = req.authUser.id;

    try {
      const { data: profile, error: profileErr } = await admin
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profileErr) {
        res.status(500).json({ error: profileErr.message });
        return;
      }

      const workspace = await resolveUserWorkspace(admin, userId);

      let subscription = null;
      let stats = {
        totalProjects: 0,
        activeProjects: 0,
        awaitingClientReview: 0,
        awaitingApproval: 0,
        completedProjects: 0,
        pendingRevisionsCount: 0,
        storageUsedBytes: 0,
        totalClients: 0,
      };

      if (workspace) {
        const computed = await computeWorkspaceStats(admin, workspace.id);
        subscription = computed.subscription;
        stats = computed.stats;
      }

      res.json({
        profile: profile ?? {
          id: userId,
          email: req.authUser.email,
          full_name: '',
          role: req.authUser.userRole === 'client' ? 'client' : 'creator',
          creative_profession: null,
          avatar_url: null,
          phone: null,
          onboarding_completed: false,
        },
        workspace: workspace ?? null,
        subscription,
        stats,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load workspace.';
      res.status(500).json({ error: message });
    }
  });

  // Protected: Phase 2 Dashboard Telemetry Snapshot
  app.get('/api/workspace/dashboard', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    try {
      const workspace = await resolveUserWorkspace(admin, req.authUser.id);
      if (!workspace) {
        res.status(404).json({ error: 'Workspace not found. Complete onboarding first.' });
        return;
      }

      const [computed, { data: recentProjects }, { data: recentActivity }, { data: recentMessages }] =
        await Promise.all([
          computeWorkspaceStats(admin, workspace.id),
          admin
            .from('projects')
            .select('*, client:clients(id, full_name, company_name, email)')
            .eq('workspace_id', workspace.id)
            .neq('status', 'archived')
            .order('updated_at', { ascending: false })
            .limit(6),
          admin
            .from('project_activity')
            .select('*, project:projects(title)')
            .eq('workspace_id', workspace.id)
            .order('created_at', { ascending: false })
            .limit(10),
          admin
            .from('messages')
            .select('id, project_id, sender_name, sender_role, body, created_at, project:projects(title)')
            .eq('workspace_id', workspace.id)
            .order('created_at', { ascending: false })
            .limit(8),
        ]);

      const projectIds = (recentProjects ?? []).map((p) => p.id);
      const { data: allWorkspaceProjects } = await admin
        .from('projects')
        .select('id, title')
        .eq('workspace_id', workspace.id);
      const allIds = (allWorkspaceProjects ?? []).map((p) => p.id);
      const titleMap = new Map((allWorkspaceProjects ?? []).map((p) => [p.id, p.title]));

      let pendingRevisions: Array<Record<string, unknown>> = [];
      if (allIds.length > 0) {
        const { data: revRows } = await admin
          .from('revision_requests')
          .select('id, project_id, requested_by_name, round_number, description, status, created_at')
          .in('project_id', allIds)
          .in('status', ['requested', 'in_progress', 'ready_for_review'])
          .order('created_at', { ascending: false })
          .limit(8);
        pendingRevisions = (revRows ?? []).map((r) => ({
          ...r,
          project_title: titleMap.get(r.project_id) || 'Project',
        }));
      }

      void projectIds;

      res.json({
        stats: computed.stats,
        recentProjects: recentProjects ?? [],
        recentActivity: (recentActivity ?? []).map((a) => ({
          ...a,
          project_title: (a.project as { title?: string } | null)?.title || undefined,
        })),
        recentMessages: (recentMessages ?? []).map((m) => ({
          ...m,
          project_title: (m.project as { title?: string } | null)?.title || undefined,
        })),
        pendingRevisions,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load dashboard.';
      res.status(500).json({ error: message });
    }
  });

  // Protected: Phase 2 & Phase 8 Workspace Settings & Profile Update
  app.patch('/api/workspace/settings', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const memberCtx = await resolveWorkspaceMemberContext(admin, req.authUser.id);
    if (!memberCtx) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    if (!memberCtx.canManageWorkspaceSettings) {
      res.status(403).json({ error: 'Only workspace owners or admins can modify workspace settings.' });
      return;
    }
    const workspace = memberCtx.workspace as Record<string, any>;

    const {
      fullName,
      avatarUrl,
      studioName,
      slug,
      tagline,
      description,
      profession,
      contactEmail,
      contactPhone,
      websiteUrl,
      primaryColor,
      accentColor,
      backgroundColor,
      logoUrl,
      defaultProjectSettings,
      teamSettings,
    } = req.body ?? {};

    if (typeof studioName !== 'string' || studioName.trim().length < 2 || studioName.trim().length > 100) {
      res.status(400).json({ error: 'Workspace name must be between 2 and 100 characters.' });
      return;
    }

    if (typeof profession !== 'string' || !ALLOWED_PROFESSIONS.has(profession as CreativeProfession)) {
      res.status(400).json({ error: 'Please select a valid creative profession.' });
      return;
    }

    if (contactEmail && (typeof contactEmail !== 'string' || !EMAIL_RE.test(contactEmail.trim()))) {
      res.status(400).json({ error: 'Please enter a valid contact email address.' });
      return;
    }

    const cleanSlug = typeof slug === 'string' && slug.trim() ? sanitizeSlugInput(slug.trim()) : String(workspace.slug || '');
    if (cleanSlug.length < 3) {
      res.status(400).json({ error: 'Workspace handle/slug must be at least 3 characters.' });
      return;
    }

    if (cleanSlug !== workspace.slug) {
      const { data: slugConflict } = await admin
        .from('workspaces')
        .select('id')
        .eq('slug', cleanSlug)
        .neq('id', workspace.id)
        .maybeSingle();
      if (slugConflict) {
        res.status(409).json({ error: 'That workspace handle is already in use. Choose another.' });
        return;
      }
    }

    const safePrimary =
      typeof primaryColor === 'string' && HEX_COLOR_RE.test(primaryColor)
        ? primaryColor
        : workspace.primary_color;
    const safeAccent =
      typeof accentColor === 'string' && HEX_COLOR_RE.test(accentColor)
        ? accentColor
        : workspace.accent_color;
    const safeBg =
      typeof backgroundColor === 'string' && HEX_COLOR_RE.test(backgroundColor)
        ? backgroundColor
        : workspace.background_color;

    const cleanLogo = logoUrl === null ? null : logoUrl === undefined ? workspace.logo_url : sanitizeImageInput(logoUrl);
    const cleanAvatar = avatarUrl === null ? null : avatarUrl === undefined ? undefined : sanitizeImageInput(avatarUrl);
    const cleanWebsite =
      typeof websiteUrl === 'string' && websiteUrl.trim() ? sanitizeHttpUrl(websiteUrl) : null;

    if (typeof websiteUrl === 'string' && websiteUrl.trim() && !cleanWebsite) {
      res.status(400).json({ error: 'Website URL must start with https:// or http://' });
      return;
    }

    try {
      const profileUpdate: Record<string, unknown> = {
        creative_profession: profession,
        phone: typeof contactPhone === 'string' ? contactPhone.trim().slice(0, 40) || null : null,
      };
      if (typeof fullName === 'string' && fullName.trim().length >= 2) {
        profileUpdate.full_name = fullName.trim().slice(0, 100);
      }
      if (cleanAvatar !== undefined) {
        profileUpdate.avatar_url = cleanAvatar;
      }

      const { error: pErr } = await admin
        .from('profiles')
        .update(profileUpdate)
        .eq('id', req.authUser.id);
      if (pErr) {
        res.status(500).json({ error: pErr.message });
        return;
      }

      const wsUpdate: Record<string, unknown> = {
        studio_name: studioName.trim(),
        slug: cleanSlug,
        tagline: typeof tagline === 'string' ? tagline.trim().slice(0, 160) : '',
        description: typeof description === 'string' ? description.trim().slice(0, 1200) : '',
        profession,
        contact_email:
          typeof contactEmail === 'string' && contactEmail.trim()
            ? contactEmail.trim().slice(0, 120)
            : null,
        contact_phone: typeof contactPhone === 'string' ? contactPhone.trim().slice(0, 40) || null : null,
        website_url: cleanWebsite,
        primary_color: safePrimary,
        accent_color: safeAccent,
        background_color: safeBg,
        logo_url: cleanLogo,
      };

      if (defaultProjectSettings && typeof defaultProjectSettings === 'object') {
        const currentDps = (workspace.default_project_settings as Record<string, unknown>) || {};
        wsUpdate.default_project_settings = {
          default_visibility: ALLOWED_VISIBILITIES.has(defaultProjectSettings.default_visibility)
            ? defaultProjectSettings.default_visibility
            : currentDps.default_visibility || 'private',
          default_revision_limit:
            typeof defaultProjectSettings.default_revision_limit === 'number' &&
            Number.isFinite(defaultProjectSettings.default_revision_limit)
              ? Math.max(0, Math.min(50, Math.floor(defaultProjectSettings.default_revision_limit)))
              : currentDps.default_revision_limit ?? 3,
          default_download_permission_mode: ['free', 'approval_required', 'payment_required', 'approval_and_payment', 'disabled'].includes(
            String(defaultProjectSettings.default_download_permission_mode)
          )
            ? defaultProjectSettings.default_download_permission_mode
            : currentDps.default_download_permission_mode || 'free',
          default_template_category: ALLOWED_CATEGORIES.has(defaultProjectSettings.default_template_category)
            ? defaultProjectSettings.default_template_category
            : currentDps.default_template_category || 'photography',
          notify_client_on_share:
            typeof defaultProjectSettings.notify_client_on_share === 'boolean'
              ? defaultProjectSettings.notify_client_on_share
              : currentDps.notify_client_on_share ?? true,
        };
      }

      if (teamSettings && typeof teamSettings === 'object') {
        const currentTs = (workspace.team_settings as Record<string, unknown>) || {};
        wsUpdate.team_settings = {
          require_assignment_for_members:
            typeof teamSettings.require_assignment_for_members === 'boolean'
              ? teamSettings.require_assignment_for_members
              : currentTs.require_assignment_for_members ?? true,
          allow_managers_to_invite_clients:
            typeof teamSettings.allow_managers_to_invite_clients === 'boolean'
              ? teamSettings.allow_managers_to_invite_clients
              : currentTs.allow_managers_to_invite_clients ?? true,
          allow_editors_to_publish_websites:
            typeof teamSettings.allow_editors_to_publish_websites === 'boolean'
              ? teamSettings.allow_editors_to_publish_websites
              : currentTs.allow_editors_to_publish_websites ?? true,
          invitation_expiry_days:
            typeof teamSettings.invitation_expiry_days === 'number' &&
            Number.isFinite(teamSettings.invitation_expiry_days)
              ? Math.max(1, Math.min(30, Math.floor(teamSettings.invitation_expiry_days)))
              : currentTs.invitation_expiry_days ?? 7,
        };
      }

      const { data: updatedWs, error: wsErr } = await admin
        .from('workspaces')
        .update(wsUpdate)
        .eq('id', workspace.id)
        .select('*')
        .single();

      if (wsErr) {
        res.status(500).json({ error: wsErr.message });
        return;
      }

      const actorName = await resolveActorDisplayName(admin, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(admin, {
        workspaceId: String(workspace.id),
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'workspace_settings_updated',
        summary: `Updated workspace settings for "${studioName.trim()}"`,
        eventCategory: 'settings',
        resourceType: 'workspace',
        resourceId: String(workspace.id),
        isClientVisible: false,
      });

      res.json({ workspace: updatedWs });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save workspace settings.';
      res.status(500).json({ error: message });
    }
  });

  // Protected: List Presentation Templates
  app.get('/api/templates', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    const query = workspace
      ? admin
          .from('project_templates')
          .select('*')
          .or(`is_system.eq.true,workspace_id.eq.${workspace.id}`)
      : admin.from('project_templates').select('*').eq('is_system', true);

    const { data, error } = await query.order('created_at', { ascending: true });
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ templates: data ?? [] });
  });

  // Protected: List Projects (scoped by RBAC & project team assignments)
  app.get('/api/projects', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const memberCtx = await resolveWorkspaceMemberContext(admin, req.authUser.id);
    if (!memberCtx) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    if (!memberCtx.canAccessAllProjects && memberCtx.assignedProjectIds.length === 0) {
      res.json({ projects: [] });
      return;
    }

    let query = admin
      .from('projects')
      .select(
        '*, client:clients(id, full_name, company_name, email), template:project_templates(id, slug, name, category)'
      )
      .eq('workspace_id', memberCtx.workspaceId);

    if (!memberCtx.canAccessAllProjects) {
      query = query.in('id', memberCtx.assignedProjectIds);
    }

    const { data, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ projects: data ?? [] });
  });

  // Protected: Create Project (Guided 6-Step Creation Output)
  app.post('/api/projects', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const memberCtx = await resolveWorkspaceMemberContext(admin, req.authUser.id);
    if (!memberCtx) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }
    if (memberCtx.role === 'viewer') {
      res.status(403).json({ error: 'Viewers cannot create new projects.' });
      return;
    }

    const workspace = memberCtx.workspace as Record<string, any>;
    if (workspace.is_suspended) {
      res.status(403).json({
        error: workspace.suspended_reason
          ? `This workspace is currently suspended: ${workspace.suspended_reason}`
          : 'This workspace is currently suspended. Contact platform support.',
      });
      return;
    }

    const projectQuota = await checkWorkspaceProjectQuota(admin, memberCtx.workspaceId);
    if (!projectQuota.allowed) {
      res.status(402).json({
        code: 'PLAN_QUOTA_EXCEEDED',
        error: `Active project limit reached for your ${projectQuota.planName} plan (${projectQuota.activeCount}/${projectQuota.limit} active projects). Archive an older project or upgrade in Billing.`,
        quota: projectQuota,
      });
      return;
    }

    const defaults = (workspace.default_project_settings as Record<string, any>) || {};

    const {
      title,
      description,
      brief,
      terms,
      template_category,
      template_id,
      template_slug,
      client_id,
      cover_image_url,
      status,
      start_date,
      deadline,
      revision_limit,
      visibility,
      assigned_member_ids,
    } = req.body ?? {};

    if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 140) {
      res.status(400).json({ error: 'Project title must be between 2 and 140 characters.' });
      return;
    }

    const defaultCat = ALLOWED_CATEGORIES.has(defaults.default_template_category)
      ? defaults.default_template_category
      : 'photography';
    const defaultVis = ALLOWED_VISIBILITIES.has(defaults.default_visibility)
      ? defaults.default_visibility
      : 'private';
    const defaultRev =
      typeof defaults.default_revision_limit === 'number' ? defaults.default_revision_limit : 3;
    const defaultDlMode = String(defaults.default_download_permission_mode || 'free');

    const safeCategory: TemplateCategory = ALLOWED_CATEGORIES.has(template_category)
      ? template_category
      : defaultCat;
    const safeStatus: ProjectStatus = ALLOWED_STATUSES.has(status) ? status : 'draft';
    const safeVisibility: ProjectVisibility = ALLOWED_VISIBILITIES.has(visibility)
      ? visibility
      : defaultVis;
    const safeRevisionLimit =
      typeof revision_limit === 'number' && Number.isFinite(revision_limit)
        ? Math.max(0, Math.min(50, Math.floor(revision_limit)))
        : defaultRev;

    let validClientId: string | null = null;
    if (typeof client_id === 'string' && UUID_RE.test(client_id)) {
      const { data: clientRow } = await admin
        .from('clients')
        .select('id')
        .eq('id', client_id)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();
      if (!clientRow) {
        res.status(400).json({ error: 'Selected client does not belong to this workspace.' });
        return;
      }
      validClientId = clientRow.id;
    }

    let validTemplateId: string | null = null;
    if (typeof template_id === 'string' && UUID_RE.test(template_id)) {
      const { data: tplRow } = await admin
        .from('project_templates')
        .select('id')
        .eq('id', template_id)
        .maybeSingle();
      if (tplRow) validTemplateId = tplRow.id;
    } else if (typeof template_slug === 'string' && template_slug.trim()) {
      const { data: tplBySlug } = await admin
        .from('project_templates')
        .select('id')
        .eq('slug', template_slug.trim())
        .maybeSingle();
      if (tplBySlug) validTemplateId = tplBySlug.id;
    }

    const requestedMemberIds = Array.isArray(assigned_member_ids)
      ? assigned_member_ids.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id))
      : [];
    if (!memberCtx.canAccessAllProjects && !requestedMemberIds.includes(req.authUser.id)) {
      requestedMemberIds.push(req.authUser.id);
    }

    const cleanCover = sanitizeImageInput(cover_image_url);
    const cleanStart = typeof start_date === 'string' && DATE_RE.test(start_date) ? start_date : null;
    const cleanDeadline = typeof deadline === 'string' && DATE_RE.test(deadline) ? deadline : null;

    try {
      const { data: created, error } = await admin
        .from('projects')
        .insert({
          workspace_id: memberCtx.workspaceId,
          created_by: req.authUser.id,
          client_id: validClientId,
          template_id: validTemplateId,
          template_category: safeCategory,
          title: title.trim(),
          description: typeof description === 'string' ? description.trim().slice(0, 2000) : '',
          brief: typeof brief === 'string' ? brief.trim().slice(0, 6000) || null : null,
          terms: typeof terms === 'string' ? terms.trim().slice(0, 4000) || null : null,
          cover_image_url: cleanCover,
          status: safeStatus,
          start_date: cleanStart,
          deadline: cleanDeadline,
          revision_limit: safeRevisionLimit,
          visibility: safeVisibility,
          assigned_member_ids: requestedMemberIds,
          archived_at: safeStatus === 'archived' ? new Date().toISOString() : null,
        })
        .select(
          '*, client:clients(id, full_name, company_name, email), template:project_templates(id, slug, name, category)'
        )
        .single();

      if (error || !created) {
        res.status(500).json({ error: error?.message || 'Failed to create project.' });
        return;
      }

      if (requestedMemberIds.length > 0) {
        await syncProjectTeamAssignments(admin, {
          projectId: created.id,
          workspaceId: memberCtx.workspaceId,
          actorUserId: req.authUser.id,
          assignments: requestedMemberIds.map((uid) => ({
            userId: uid,
            assignmentRole:
              uid === req.authUser?.id && memberCtx.role === 'project_manager'
                ? 'project_manager'
                : 'editor',
          })),
        });
      }

      const approvalReq =
        defaultDlMode === 'approval_required' || defaultDlMode === 'approval_and_payment';
      const paymentReq =
        defaultDlMode === 'payment_required' || defaultDlMode === 'approval_and_payment';

      await Promise.all([
        admin.from('download_policies').upsert(
          {
            project_id: created.id,
            policy_mode:
              defaultDlMode === 'free'
                ? 'always_open'
                : defaultDlMode === 'disabled'
                  ? 'locked'
                  : 'after_approval',
            allow_all_downloads: defaultDlMode !== 'disabled',
            require_client_approval: approvalReq,
            require_verified_payment: paymentReq,
            updated_by: req.authUser.id,
          },
          { onConflict: 'project_id' }
        ),
        admin.from('project_download_settings').upsert(
          {
            project_id: created.id,
            workspace_id: memberCtx.workspaceId,
            downloads_enabled: defaultDlMode !== 'disabled',
            default_permission_mode: defaultDlMode,
            approval_required: approvalReq,
            payment_required: paymentReq,
            zip_download_enabled: true,
            updated_by: req.authUser.id,
          },
          { onConflict: 'project_id' }
        ),
      ]);

      const actorName = await resolveActorDisplayName(admin, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(admin, {
        projectId: created.id,
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'project_created',
        summary: `Created project "${created.title}" (${safeCategory.replace(/_/g, ' ')})`,
        eventCategory: 'project',
        resourceType: 'project',
        resourceId: created.id,
      });

      res.status(201).json({ project: created });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create project.';
      res.status(500).json({ error: message });
    }
  });

  // Protected: Get Single Project Detail
  app.get('/api/projects/:id', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const projectId = String(req.params.id || '');
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const access = await resolveProjectTeamAccess(admin, projectId, req.authUser.id);
    if (!access) {
      res.status(404).json({ error: 'Project not found or you are not assigned to this project.' });
      return;
    }

    const [{ data: project, error }, { data: activity }, { data: revisions }] = await Promise.all([
      admin
        .from('projects')
        .select(
          '*, client:clients(id, full_name, company_name, email, phone), template:project_templates(id, slug, name, category)'
        )
        .eq('id', projectId)
        .eq('workspace_id', access.workspaceId)
        .maybeSingle(),
      admin
        .from('project_activity')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(15),
      admin
        .from('revision_requests')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false }),
    ]);

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    res.json({
      project,
      activity: activity ?? [],
      revisions: revisions ?? [],
      permissions: {
        effectiveRole: access.effectiveRole,
        canEdit: access.canEdit,
        canManageProject: access.canManageProject,
        canManageTeam: access.canManageTeam,
      },
    });
  });

  // Protected: Update Project
  app.patch('/api/projects/:id', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const projectId = String(req.params.id || '');
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const access = await resolveProjectTeamAccess(admin, projectId, req.authUser.id);
    if (!access) {
      res.status(404).json({ error: 'Project not found in your workspace.' });
      return;
    }
    if (!access.canEdit) {
      res.status(403).json({ error: 'Viewers have read-only access to this project.' });
      return;
    }
    const existing = access.project as Record<string, any>;

    const body = req.body ?? {};
    const updates: Record<string, unknown> = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length < 2 || body.title.trim().length > 140) {
        res.status(400).json({ error: 'Project title must be between 2 and 140 characters.' });
        return;
      }
      updates.title = body.title.trim();
    }
    if (body.description !== undefined) {
      updates.description = typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
    }
    if (body.brief !== undefined) {
      updates.brief = typeof body.brief === 'string' ? body.brief.trim().slice(0, 6000) || null : null;
    }
    if (body.terms !== undefined) {
      updates.terms = typeof body.terms === 'string' ? body.terms.trim().slice(0, 4000) || null : null;
    }
    if (body.template_category !== undefined && ALLOWED_CATEGORIES.has(body.template_category)) {
      updates.template_category = body.template_category;
    }
    if (body.template_id !== undefined) {
      if (body.template_id === null) {
        updates.template_id = null;
      } else if (typeof body.template_id === 'string' && UUID_RE.test(body.template_id)) {
        updates.template_id = body.template_id;
      }
    }
    if (body.client_id !== undefined) {
      if (body.client_id === null || body.client_id === '') {
        updates.client_id = null;
      } else if (typeof body.client_id === 'string' && UUID_RE.test(body.client_id)) {
        const { data: clientRow } = await admin
          .from('clients')
          .select('id')
          .eq('id', body.client_id)
          .eq('workspace_id', access.workspaceId)
          .maybeSingle();
        if (!clientRow) {
          res.status(400).json({ error: 'Client not found in this workspace.' });
          return;
        }
        updates.client_id = clientRow.id;
      }
    }
    if (body.cover_image_url !== undefined) {
      updates.cover_image_url = body.cover_image_url === null ? null : sanitizeImageInput(body.cover_image_url);
    }
    if (body.start_date !== undefined) {
      updates.start_date =
        typeof body.start_date === 'string' && DATE_RE.test(body.start_date) ? body.start_date : null;
    }
    if (body.deadline !== undefined) {
      updates.deadline =
        typeof body.deadline === 'string' && DATE_RE.test(body.deadline) ? body.deadline : null;
    }
    if (body.revision_limit !== undefined && typeof body.revision_limit === 'number') {
      updates.revision_limit = Math.max(0, Math.min(50, Math.floor(body.revision_limit)));
    }
    if (body.visibility !== undefined && ALLOWED_VISIBILITIES.has(body.visibility)) {
      updates.visibility = body.visibility;
    }
    let nextAssignedIds: string[] | null = null;
    if (Array.isArray(body.assigned_member_ids)) {
      nextAssignedIds = body.assigned_member_ids.filter(
        (id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id)
      );
      updates.assigned_member_ids = nextAssignedIds;
    }
    if (body.status !== undefined && ALLOWED_STATUSES.has(body.status)) {
      updates.status = body.status;
      if (body.status === 'archived') {
        updates.archived_at = new Date().toISOString();
      } else if (existing.status === 'archived') {
        updates.archived_at = null;
      }
    }

    const { data: updated, error } = await admin
      .from('projects')
      .update(updates)
      .eq('id', projectId)
      .eq('workspace_id', access.workspaceId)
      .select(
        '*, client:clients(id, full_name, company_name, email), template:project_templates(id, slug, name, category)'
      )
      .single();

    if (error || !updated) {
      res.status(500).json({ error: error?.message || 'Failed to update project.' });
      return;
    }

    if (nextAssignedIds && access.canManageProject) {
      await syncProjectTeamAssignments(admin, {
        projectId: updated.id,
        workspaceId: access.workspaceId,
        actorUserId: req.authUser.id,
        assignments: nextAssignedIds.map((uid) => ({ userId: uid, assignmentRole: 'editor' })),
      });
    }

    const actorName = await resolveActorDisplayName(admin, req.authUser.id, req.authUser.email);
    const statusChanged = updates.status && updates.status !== existing.status;
    await logWorkspaceActivity(admin, {
      projectId: updated.id,
      workspaceId: access.workspaceId,
      actorUserId: req.authUser.id,
      actorName,
      actionType: statusChanged ? 'status_changed' : 'project_updated',
      summary: statusChanged
        ? `Updated status of "${updated.title}" to ${String(updates.status).replace(/_/g, ' ')}`
        : `Updated project details for "${updated.title}"`,
      eventCategory: 'project',
      resourceType: 'project',
      resourceId: updated.id,
    });

    res.json({ project: updated });
  });

  // Protected: Duplicate Project
  app.post('/api/projects/:id/duplicate', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const projectId = String(req.params.id || '');
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const access = await resolveProjectTeamAccess(admin, projectId, req.authUser.id);
    if (!access) {
      res.status(404).json({ error: 'Source project not found.' });
      return;
    }
    if (!access.canEdit) {
      res.status(403).json({ error: 'Viewers cannot duplicate projects.' });
      return;
    }
    const source = access.project as Record<string, any>;

    const copyTitle = `Copy of ${source.title}`.slice(0, 140);
    const { data: duplicated, error } = await admin
      .from('projects')
      .insert({
        workspace_id: access.workspaceId,
        created_by: req.authUser.id,
        client_id: source.client_id,
        template_id: source.template_id,
        template_category: source.template_category,
        title: copyTitle,
        description: source.description,
        brief: source.brief,
        terms: source.terms,
        cover_image_url: source.cover_image_url,
        status: 'draft',
        start_date: source.start_date,
        deadline: source.deadline,
        revision_limit: source.revision_limit,
        revisions_used: 0,
        visibility: source.visibility,
        assigned_member_ids: source.assigned_member_ids ?? [],
        presentation_config: source.presentation_config ?? {},
        is_published: false,
        archived_at: null,
      })
      .select(
        '*, client:clients(id, full_name, company_name, email), template:project_templates(id, slug, name, category)'
      )
      .single();

    if (error || !duplicated) {
      res.status(500).json({ error: error?.message || 'Failed to duplicate project.' });
      return;
    }

    const assignedIds = Array.isArray(source.assigned_member_ids)
      ? (source.assigned_member_ids as string[])
      : [];
    if (assignedIds.length > 0) {
      await syncProjectTeamAssignments(admin, {
        projectId: duplicated.id,
        workspaceId: access.workspaceId,
        actorUserId: req.authUser.id,
        assignments: assignedIds.map((uid) => ({ userId: uid, assignmentRole: 'editor' })),
      });
    }

    await admin.from('download_policies').upsert(
      {
        project_id: duplicated.id,
        policy_mode: 'always_open',
        updated_by: req.authUser.id,
      },
      { onConflict: 'project_id' }
    );

    const actorName = await resolveActorDisplayName(admin, req.authUser.id, req.authUser.email);
    await logWorkspaceActivity(admin, {
      projectId: duplicated.id,
      workspaceId: access.workspaceId,
      actorUserId: req.authUser.id,
      actorName,
      actionType: 'project_duplicated',
      summary: `Duplicated "${source.title}" as "${duplicated.title}"`,
      eventCategory: 'project',
      resourceType: 'project',
      resourceId: duplicated.id,
    });

    res.status(201).json({ project: duplicated });
  });

  // Protected: Delete Project
  app.delete('/api/projects/:id', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const projectId = String(req.params.id || '');
    if (!UUID_RE.test(projectId)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const access = await resolveProjectTeamAccess(admin, projectId, req.authUser.id);
    if (!access) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!access.canManageProject) {
      res.status(403).json({ error: 'Only workspace owners, admins, or project managers can delete projects.' });
      return;
    }

    const { error } = await admin
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('workspace_id', access.workspaceId);

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json({ deleted: true, id: projectId });
  });

  // Protected: List Clients + Project History
  app.get('/api/clients', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const [{ data: clients, error }, { data: projects }] = await Promise.all([
      admin
        .from('clients')
        .select('*')
        .eq('workspace_id', workspace.id)
        .order('created_at', { ascending: false }),
      admin
        .from('projects')
        .select('id, title, status, template_category, deadline, client_id')
        .eq('workspace_id', workspace.id),
    ]);

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const projectsByClient = new Map<string, Array<Record<string, unknown>>>();
    for (const proj of projects ?? []) {
      if (!proj.client_id) continue;
      const list = projectsByClient.get(proj.client_id) ?? [];
      list.push(proj);
      projectsByClient.set(proj.client_id, list);
    }

    const enriched = (clients ?? []).map((client) => ({
      ...client,
      projects: projectsByClient.get(client.id) ?? [],
    }));

    res.json({ clients: enriched });
  });

  // Protected: Create Client (with duplicate email prevention in workspace)
  app.post('/api/clients', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const { full_name, email, phone, company_name, notes } = req.body ?? {};
    if (typeof full_name !== 'string' || full_name.trim().length < 2 || full_name.trim().length > 100) {
      res.status(400).json({ error: 'Client full name must be between 2 and 100 characters.' });
      return;
    }
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid client email address.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const { data: existingClient } = await admin
      .from('clients')
      .select('id, full_name, email')
      .eq('workspace_id', workspace.id)
      .ilike('email', normalizedEmail)
      .maybeSingle();

    if (existingClient) {
      res.status(409).json({
        error: `A client with email "${existingClient.email}" (${existingClient.full_name}) already exists in this workspace.`,
        existingClientId: existingClient.id,
      });
      return;
    }

    const { data: created, error } = await admin
      .from('clients')
      .insert({
        workspace_id: workspace.id,
        full_name: full_name.trim(),
        email: normalizedEmail,
        phone: typeof phone === 'string' ? phone.trim().slice(0, 40) || null : null,
        company_name: typeof company_name === 'string' ? company_name.trim().slice(0, 120) || null : null,
        notes: typeof notes === 'string' ? notes.trim().slice(0, 2000) || null : null,
      })
      .select('*')
      .single();

    if (error || !created) {
      res.status(500).json({ error: error?.message || 'Failed to add client.' });
      return;
    }

    res.status(201).json({ client: { ...created, projects: [] } });
  });

  // Protected: Update Client or Associate Projects
  app.patch('/api/clients/:id', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const clientId = String(req.params.id || '');
    if (!UUID_RE.test(clientId)) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const { full_name, email, phone, company_name, notes, assignProjectId } = req.body ?? {};
    const updates: Record<string, unknown> = {};

    if (full_name !== undefined) {
      if (typeof full_name !== 'string' || full_name.trim().length < 2) {
        res.status(400).json({ error: 'Client name must be at least 2 characters.' });
        return;
      }
      updates.full_name = full_name.trim().slice(0, 100);
    }

    if (email !== undefined) {
      if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const { data: duplicate } = await admin
        .from('clients')
        .select('id')
        .eq('workspace_id', workspace.id)
        .ilike('email', normalizedEmail)
        .neq('id', clientId)
        .maybeSingle();
      if (duplicate) {
        res.status(409).json({ error: 'Another client in this workspace already uses that email.' });
        return;
      }
      updates.email = normalizedEmail;
    }

    if (phone !== undefined) {
      updates.phone = typeof phone === 'string' ? phone.trim().slice(0, 40) || null : null;
    }
    if (company_name !== undefined) {
      updates.company_name =
        typeof company_name === 'string' ? company_name.trim().slice(0, 120) || null : null;
    }
    if (notes !== undefined) {
      updates.notes = typeof notes === 'string' ? notes.trim().slice(0, 2000) || null : null;
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await admin
        .from('clients')
        .update(updates)
        .eq('id', clientId)
        .eq('workspace_id', workspace.id);
      if (updateErr) {
        res.status(500).json({ error: updateErr.message });
        return;
      }
    }

    if (typeof assignProjectId === 'string' && UUID_RE.test(assignProjectId)) {
      await admin
        .from('projects')
        .update({ client_id: clientId })
        .eq('id', assignProjectId)
        .eq('workspace_id', workspace.id);
    }

    const [{ data: updatedClient }, { data: clientProjects }] = await Promise.all([
      admin
        .from('clients')
        .select('*')
        .eq('id', clientId)
        .eq('workspace_id', workspace.id)
        .maybeSingle(),
      admin
        .from('projects')
        .select('id, title, status, template_category, deadline')
        .eq('workspace_id', workspace.id)
        .eq('client_id', clientId),
    ]);

    if (!updatedClient) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }

    res.json({ client: { ...updatedClient, projects: clientProjects ?? [] } });
  });

  // Protected: Delete Client
  app.delete('/api/clients/:id', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const clientId = String(req.params.id || '');
    if (!UUID_RE.test(clientId)) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const { error } = await admin
      .from('clients')
      .delete()
      .eq('id', clientId)
      .eq('workspace_id', workspace.id);

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ deleted: true, id: clientId });
  });

  // Protected: Invite Client by Email
  app.post('/api/clients/:id/invite', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const clientId = String(req.params.id || '');
    if (!UUID_RE.test(clientId)) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }

    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const { data: client } = await admin
      .from('clients')
      .select('*')
      .eq('id', clientId)
      .eq('workspace_id', workspace.id)
      .maybeSingle();

    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }

    let emailDispatched = false;
    let inviteNote = 'Invitation recorded in CREOVIO.';

    const privilegedAdmin = getSupabaseAdmin();
    if (privilegedAdmin) {
      try {
        const appUrl = process.env.APP_URL?.trim() || `http://localhost:${PORT}`;
        const { error: inviteErr } = await privilegedAdmin.auth.admin.inviteUserByEmail(client.email, {
          data: { full_name: client.full_name, invited_workspace: workspace.studio_name, role: 'client' },
          redirectTo: `${appUrl}/auth`,
        });
        if (!inviteErr) {
          emailDispatched = true;
          inviteNote = `Supabase Auth email invite sent to ${client.email}.`;
        } else {
          inviteNote = `Invite marked in workspace (${inviteErr.message}).`;
        }
      } catch {
        inviteNote = 'Invite status updated in workspace.';
      }
    } else {
      inviteNote =
        'Client invite recorded in workspace. Add SUPABASE_SERVICE_ROLE_KEY on the server to dispatch automated Supabase Auth emails.';
    }

    const { data: updated } = await admin
      .from('clients')
      .update({
        invite_status: 'invited',
        invited_at: new Date().toISOString(),
      })
      .eq('id', client.id)
      .select('*')
      .single();

    res.json({
      invited: true,
      emailDispatched,
      note: inviteNote,
      client: updated ?? client,
    });
  });

  // Protected: Workspace Team Members
  app.get('/api/workspace/team', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found.' });
      return;
    }

    const { data, error } = await admin
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', workspace.id)
      .order('created_at', { ascending: true });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ members: data ?? [] });
  });

  app.post('/api/workspace/team', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace || workspace.owner_id !== req.authUser.id) {
      res.status(403).json({ error: 'Only workspace owners can invite team members.' });
      return;
    }

    const { email, role } = req.body ?? {};
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid team member email.' });
      return;
    }
    const safeRole = ['admin', 'project_manager', 'editor', 'viewer'].includes(role) ? role : 'editor';
    const cleanEmail = email.trim().toLowerCase();

    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    const { data: member, error } = await admin
      .from('workspace_members')
      .upsert(
        {
          workspace_id: workspace.id,
          user_id: existingProfile?.id ?? null,
          invited_email: cleanEmail,
          role: safeRole,
          status: existingProfile?.id ? 'active' : 'pending',
          invited_by: req.authUser.id,
        },
        { onConflict: 'workspace_id,invited_email' }
      )
      .select('*')
      .single();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.status(201).json({ member });
  });

  app.delete('/api/workspace/team/:memberId', requireSupabaseUser, async (req: AuthenticatedRequest, res) => {
    const admin = getSupabaseForRequest(req);
    if (!admin || !req.authUser) {
      res.status(503).json({ error: 'Supabase client unavailable.' });
      return;
    }
    const memberId = String(req.params.memberId || '');
    if (!UUID_RE.test(memberId)) {
      res.status(400).json({ error: 'Invalid team member ID.' });
      return;
    }
    const workspace = await resolveUserWorkspace(admin, req.authUser.id);
    if (!workspace || workspace.owner_id !== req.authUser.id) {
      res.status(403).json({ error: 'Only workspace owners can remove team members.' });
      return;
    }

    const { error } = await admin
      .from('workspace_members')
      .delete()
      .eq('id', memberId)
      .eq('workspace_id', workspace.id)
      .neq('role', 'owner');

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ deleted: true });
  });

  // Phase 3: Supabase Storage (creovio-files) & Zero-Loss Original Delivery
  app.use(
    '/api',
    createStorageRouter({
      getSupabaseForRequest,
      requireSupabaseUser,
    })
  );

  // Phase 4: Project Website Builder & Public Presentation Routes
  app.use(
    '/api',
    createWebsiteRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      getSupabasePublicClient,
      requireSupabaseUser,
    })
  );

  // Phase 5: Client Portal, Invitations, Token-Hashed Guest Links & Client Deliverables
  app.use(
    '/api',
    createClientPortalRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Phase 6: Real-Time Collaboration, Messaging, Feedback, Revisions & Approvals
  app.use(
    '/api',
    createCollaborationRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Phase 7: Secure File Delivery, Permissions, Audit Logs & Streaming ZIP
  app.use(
    '/api',
    createDeliveryRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Phase 8: Advanced Analytics, Team RBAC & Invitations, Workspace Activity & Unified Notifications
  app.use(
    '/api',
    createAnalyticsRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      getSupabasePublicClient,
      requireSupabaseUser,
    })
  );

  app.use(
    '/api',
    createTeamRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      getSupabasePublicClient,
      requireSupabaseUser,
    })
  );

  app.use(
    '/api',
    createNotificationRouter({
      getSupabaseForRequest,
      requireSupabaseUser,
    })
  );

  // Phase 9: Paystack Billing, Subscriptions, Client Payment Gates & Webhooks
  app.use(
    '/api',
    createBillingRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Phase 10: Custom Domain DNS Verification & Super Admin Platform Console
  app.use(
    '/api',
    createAdminRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Client Favorites & Proofing Selects
  app.use(
    '/api',
    createProofingRouter({
      getSupabaseForRequest,
      getSupabaseAdmin,
      requireSupabaseUser,
    })
  );

  // Public Guest Access: Fetch shared project website without requiring login
  app.get('/api/public/projects/:slug', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) {
      res.status(400).json({ error: 'Invalid project link identifier.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (admin) {
      try {
        const { data: share } = await admin
          .from('project_shares')
          .select('id, project_id, passcode_hash, expires_at, allow_guest_comments, is_active')
          .eq('share_slug', slug)
          .eq('is_active', true)
          .maybeSingle();

        if (share) {
          if (share.expires_at && new Date(share.expires_at).getTime() < Date.now()) {
            res.status(410).json({ error: 'This shared project link has expired.' });
            return;
          }

          const { data: project } = await admin
            .from('projects')
            .select('*, workspaces(studio_name, profession, contact_email, primary_color, accent_color)')
            .eq('id', share.project_id)
            .maybeSingle();

          if (project && project.status !== 'archived') {
            if (share.passcode_hash) {
              const { createHash, scryptSync, timingSafeEqual } = await import('crypto');
              const supplied = String(req.headers['x-share-passcode'] || '');
              let passcodeValid = false;
              if (supplied) {
                if (share.passcode_hash.includes(':')) {
                  const [salt, storedHex] = share.passcode_hash.split(':');
                  if (salt && storedHex) {
                    const derived = scryptSync(supplied, salt, 32);
                    const storedBuf = Buffer.from(storedHex, 'hex');
                    passcodeValid =
                      derived.length === storedBuf.length && timingSafeEqual(derived, storedBuf);
                  }
                } else {
                  const a = createHash('sha256').update(supplied).digest();
                  const b = createHash('sha256').update(share.passcode_hash).digest();
                  passcodeValid = timingSafeEqual(a, b);
                }
              }
              if (!passcodeValid) {
                res.json({
                  slug,
                  requiresPasscode: true,
                  studio: {
                    name: project.workspaces?.studio_name || 'Creative Studio',
                    professionLabel: project.workspaces?.profession || 'Creative Project',
                    contactEmail: project.workspaces?.contact_email || '',
                    primaryColor: project.workspaces?.primary_color || '#171918',
                    accentColor: project.workspaces?.accent_color || '#B7D96C',
                  },
                  project: {
                    id: project.id,
                    title: project.title,
                    description: 'This project link is passcode protected.',
                    template_category: project.template_category,
                    status: project.status,
                    cover_image_url: project.cover_image_url || '',
                    revision_limit: project.revision_limit,
                    revisions_used: project.revisions_used,
                    client_name: 'Guest Viewer',
                  },
                });
                return;
              }
            }

            const [
              { data: files },
              { data: policy },
              { data: pdSettings },
              { data: visRows },
              { data: feedback },
              deliverablesBundle,
            ] = await Promise.all([
              admin
                .from('project_files')
                .select('*')
                .eq('project_id', project.id)
                .eq('storage_status', 'stored')
                .is('deleted_at', null)
                .order('sort_order', { ascending: true }),
              admin
                .from('download_policies')
                .select('*')
                .eq('project_id', project.id)
                .maybeSingle(),
              admin
                .from('project_download_settings')
                .select('*')
                .eq('project_id', project.id)
                .maybeSingle(),
              admin
                .from('project_client_visible_files')
                .select('file_id, visibility_status')
                .eq('project_id', project.id),
              admin
                .from('project_feedback')
                .select('*')
                .eq('project_id', project.id)
                .order('created_at', { ascending: false }),
              hydrateClientDeliverables(admin, String(project.id), {
                workspaceId: String(project.workspace_id),
                clientUserId: null,
                guestExpiresAt: (share.expires_at as string | null) ?? null,
                includeProjectFilesIfUnconfigured: true,
                defaultFallbackVisibility: 'downloadable',
              }),
            ]);

            const hiddenIds = new Set(
              (visRows ?? [])
                .filter((r) => r.visibility_status === 'hidden')
                .map((r) => String(r.file_id))
            );
            const visibleFiles = (files ?? []).filter((f) => !hiddenIds.has(String(f.id)));

            const effectiveAllowAll = pdSettings
              ? Boolean(pdSettings.downloads_enabled) && pdSettings.default_permission_mode !== 'disabled'
              : (policy?.allow_all_downloads ?? true);
            const effectiveZip = pdSettings
              ? Boolean(pdSettings.downloads_enabled && pdSettings.zip_download_enabled)
              : (policy?.allow_zip_download ?? true);
            const effectiveReqApproval = pdSettings
              ? Boolean(pdSettings.approval_required)
              : (policy?.require_client_approval ?? true);
            const effectiveReqPayment = pdSettings
              ? Boolean(pdSettings.payment_required)
              : (policy?.require_verified_payment ?? false);

            res.json({
              slug,
              requiresPasscode: false,
              allowGuestComments: Boolean(share.allow_guest_comments),
              studio: {
                name: project.workspaces?.studio_name || 'Creative Studio',
                professionLabel: project.workspaces?.profession || 'Creative Project',
                contactEmail: project.workspaces?.contact_email || '',
                primaryColor: project.workspaces?.primary_color || '#171918',
                accentColor: project.workspaces?.accent_color || '#B7D96C',
              },
              project: {
                id: project.id,
                title: project.title,
                description: project.description,
                template_category: project.template_category,
                status: project.status,
                cover_image_url: project.cover_image_url || '',
                revision_limit: project.revision_limit,
                revisions_used: project.revisions_used,
                client_name: 'Client Guest',
              },
              downloadPolicy: {
                policy_mode: pdSettings
                  ? toLegacyPolicyMode(pdSettings.default_permission_mode)
                  : (policy?.policy_mode || 'after_approval'),
                allow_all_downloads: effectiveAllowAll,
                allow_zip_download: effectiveZip,
                require_client_approval: effectiveReqApproval,
                require_verified_payment: effectiveReqPayment,
                is_approved: project.status === 'approved' || project.status === 'completed',
                is_paid: false,
              },
              files: visibleFiles,
              deliverables: deliverablesBundle.deliverables,
              deliverySummary: deliverablesBundle.deliverySummary,
              feedback: feedback ?? [],
            });
            return;
          }
        }

        const { data: website } = await admin
          .from('project_websites')
          .select('id, project_id, workspace_id, slug, website_title, website_description, website_status')
          .eq('slug', slug)
          .neq('website_status', 'unpublished')
          .maybeSingle();

        if (website?.project_id) {
          const { data: project } = await admin
            .from('projects')
            .select('*, workspaces(studio_name, profession, contact_email, primary_color, accent_color)')
            .eq('id', website.project_id)
            .maybeSingle();

          if (project && project.status !== 'archived') {
            const [
              { data: files },
              { data: policy },
              { data: pdSettings },
              { data: visRows },
              deliverablesBundle,
            ] = await Promise.all([
              admin
                .from('project_files')
                .select('*')
                .eq('project_id', project.id)
                .eq('storage_status', 'stored')
                .is('deleted_at', null)
                .order('sort_order', { ascending: true }),
              admin
                .from('download_policies')
                .select('*')
                .eq('project_id', project.id)
                .maybeSingle(),
              admin
                .from('project_download_settings')
                .select('*')
                .eq('project_id', project.id)
                .maybeSingle(),
              admin
                .from('project_client_visible_files')
                .select('file_id, visibility_status')
                .eq('project_id', project.id),
              hydrateClientDeliverables(admin, String(project.id), {
                workspaceId: String(project.workspace_id),
                clientUserId: null,
                includeProjectFilesIfUnconfigured: true,
                defaultFallbackVisibility: 'downloadable',
              }),
            ]);

            const hiddenIds = new Set(
              (visRows ?? [])
                .filter((r) => r.visibility_status === 'hidden')
                .map((r) => String(r.file_id))
            );
            const visibleFiles = (files ?? []).filter((f) => !hiddenIds.has(String(f.id)));

            const effectiveAllowAll = pdSettings
              ? Boolean(pdSettings.downloads_enabled) && pdSettings.default_permission_mode !== 'disabled'
              : (policy?.allow_all_downloads ?? true);
            const effectiveZip = pdSettings
              ? Boolean(pdSettings.downloads_enabled && pdSettings.zip_download_enabled)
              : (policy?.allow_zip_download ?? true);
            const effectiveReqApproval = pdSettings
              ? Boolean(pdSettings.approval_required)
              : (policy?.require_client_approval ?? false);
            const effectiveReqPayment = pdSettings
              ? Boolean(pdSettings.payment_required)
              : (policy?.require_verified_payment ?? false);

            res.json({
              slug,
              requiresPasscode: false,
              allowGuestComments: false,
              studio: {
                name: project.workspaces?.studio_name || 'Creative Studio',
                professionLabel: project.workspaces?.profession || 'Creative Project',
                contactEmail: project.workspaces?.contact_email || '',
                primaryColor: project.workspaces?.primary_color || '#171918',
                accentColor: project.workspaces?.accent_color || '#B7D96C',
              },
              project: {
                id: project.id,
                title: website.website_title || project.title,
                description: website.website_description || project.description,
                template_category: project.template_category,
                status: project.status,
                cover_image_url: project.cover_image_url || '',
                revision_limit: project.revision_limit,
                revisions_used: project.revisions_used,
                client_name: 'Client Guest',
              },
              downloadPolicy: {
                policy_mode: pdSettings
                  ? toLegacyPolicyMode(pdSettings.default_permission_mode)
                  : (policy?.policy_mode || 'always_open'),
                allow_all_downloads: effectiveAllowAll,
                allow_zip_download: effectiveZip,
                require_client_approval: effectiveReqApproval,
                require_verified_payment: effectiveReqPayment,
                is_approved: project.status === 'approved' || project.status === 'completed',
                is_paid: false,
              },
              files: visibleFiles,
              deliverables: deliverablesBundle.deliverables,
              deliverySummary: deliverablesBundle.deliverySummary,
              feedback: [],
            });
            return;
          }
        }
      } catch {
        // DB share lookup failed
      }
    }

    res.status(404).json({ error: 'Shared project link not found.' });
  });

  async function resolvePublicSlugTarget(
    admin: ReturnType<typeof getSupabaseAdmin>,
    slug: string,
    suppliedPasscode: string
  ): Promise<
    | {
        ok: true;
        projectId: string;
        workspaceId: string | null;
        source: 'share' | 'website';
        approvedWebsiteFileIds: string[];
        guestExpiresAt: string | null;
      }
    | { ok: false; status: number; error: string }
  > {
    if (!admin) {
      return { ok: false, status: 503, error: 'File download service is unavailable.' };
    }

    const { data: share } = await admin
      .from('project_shares')
      .select('id, project_id, passcode_hash, expires_at, is_active')
      .eq('share_slug', slug)
      .eq('is_active', true)
      .maybeSingle();

    if (share) {
      if (share.expires_at && new Date(share.expires_at).getTime() < Date.now()) {
        return { ok: false, status: 410, error: 'This shared project link has expired.' };
      }
      if (share.passcode_hash) {
        const { createHash, scryptSync, timingSafeEqual } = await import('crypto');
        let passcodeValid = false;
        if (suppliedPasscode) {
          if (share.passcode_hash.includes(':')) {
            const [salt, storedHex] = share.passcode_hash.split(':');
            if (salt && storedHex) {
              const derived = scryptSync(suppliedPasscode, salt, 32);
              const storedBuf = Buffer.from(storedHex, 'hex');
              passcodeValid =
                derived.length === storedBuf.length && timingSafeEqual(derived, storedBuf);
            }
          } else {
            const a = createHash('sha256').update(suppliedPasscode).digest();
            const b = createHash('sha256').update(share.passcode_hash).digest();
            passcodeValid = timingSafeEqual(a, b);
          }
        }
        if (!passcodeValid) {
          return { ok: false, status: 403, error: 'Valid passcode required to download files.' };
        }
      }
      return {
        ok: true,
        projectId: String(share.project_id),
        workspaceId: null,
        source: 'share',
        approvedWebsiteFileIds: [],
        guestExpiresAt: (share.expires_at as string | null) ?? null,
      };
    }

    const { data: website } = await admin
      .from('project_websites')
      .select('project_id, workspace_id, website_status, published_snapshot')
      .eq('slug', slug)
      .neq('website_status', 'unpublished')
      .maybeSingle();

    if (website?.project_id) {
      const snap = (website.published_snapshot ?? {}) as Record<string, unknown>;
      const mediaLinks = Array.isArray(snap.media_links)
        ? (snap.media_links as Array<Record<string, unknown>>)
        : [];
      const approvedWebsiteFileIds = mediaLinks
        .filter((m) => m.is_public_approved !== false && typeof m.file_id === 'string')
        .map((m) => String(m.file_id));

      return {
        ok: true,
        projectId: String(website.project_id),
        workspaceId: String(website.workspace_id || '') || null,
        source: 'website',
        approvedWebsiteFileIds,
        guestExpiresAt: null,
      };
    }

    return { ok: false, status: 404, error: 'Published project or share link not found.' };
  }

  // Public Guest Original File Download (supports both project_shares and published project_websites slugs)
  app.get('/api/public/projects/:slug/files/:fileId/download', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const fileId = String(req.params.fileId || '').trim();
    if (!/^[a-z0-9-]{2,80}$/.test(slug) || !UUID_RE.test(fileId)) {
      res.status(400).json({ error: 'Invalid public file download request.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin || !isSupabaseStorageConfigured()) {
      res.status(503).json({ error: 'File download service is unavailable.' });
      return;
    }

    try {
      const suppliedPasscode = String(req.headers['x-share-passcode'] || '');
      const target = await resolvePublicSlugTarget(admin, slug, suppliedPasscode);
      if (!target.ok) {
        res.status(target.status).json({ error: target.error });
        return;
      }

      const [{ data: project }, { data: file }, { data: fileVisRow }] = await Promise.all([
        admin
          .from('projects')
          .select('id, workspace_id, status')
          .eq('id', target.projectId)
          .maybeSingle(),
        admin
          .from('project_files')
          .select('*')
          .eq('id', fileId)
          .eq('project_id', target.projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null)
          .maybeSingle(),
        admin
          .from('project_client_visible_files')
          .select('visibility_status')
          .eq('project_id', target.projectId)
          .eq('file_id', fileId)
          .maybeSingle(),
      ]);

      if (!project || project.status === 'archived') {
        res.status(404).json({ error: 'Project is unavailable.' });
        return;
      }
      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'Original deliverable file not found.' });
        return;
      }
      if (fileVisRow?.visibility_status === 'hidden') {
        res.status(404).json({ error: 'This deliverable is hidden from client access.' });
        return;
      }

      const authz = await authorizeAndSignSingleDownload(admin, {
        projectId: target.projectId,
        workspaceId: target.workspaceId || String(project.workspace_id),
        file: file as Record<string, unknown>,
        clientUserId: null,
        guestAccessId: null,
        guestExpiresAt: target.guestExpiresAt,
        fallbackVisibility: 'downloadable',
        requesterLabel: `Public Link (${slug})`,
        ipHash: hashIpAddress(req.ip),
        userAgentSummary: String(req.headers['user-agent'] || '').slice(0, 180),
      });

      if (!authz.allowed) {
        res.status(authz.httpStatus).json({ error: authz.error });
        return;
      }

      res.json({
        url: authz.url,
        expiresAt: authz.expiresAt,
        originalFilename: authz.originalFilename,
        fileSizeBytes: authz.fileSizeBytes,
        sha256Checksum: authz.sha256Checksum,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to generate download link.',
      });
    }
  });

  // Public Bulk ZIP Download for both published project_websites slugs and active project_shares slugs
  app.post('/api/public/projects/:slug/download-zip', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) {
      res.status(400).json({ error: 'Invalid public project link identifier.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin || !isSupabaseStorageConfigured()) {
      res.status(503).json({ error: 'ZIP download service is unavailable.' });
      return;
    }

    try {
      const suppliedPasscode = String(
        req.headers['x-share-passcode'] || req.body?.passcode || ''
      );
      const target = await resolvePublicSlugTarget(admin, slug, suppliedPasscode);
      if (!target.ok) {
        res.status(target.status).json({ error: target.error });
        return;
      }

      const [{ data: project }, { data: allVisRows }] = await Promise.all([
        admin
          .from('projects')
          .select('id, workspace_id, title, status')
          .eq('id', target.projectId)
          .maybeSingle(),
        admin
          .from('project_client_visible_files')
          .select('file_id, visibility_status')
          .eq('project_id', target.projectId),
      ]);

      if (!project || project.status === 'archived') {
        res.status(404).json({ error: 'Project is unavailable.' });
        return;
      }

      const workspaceId = target.workspaceId || String(project.workspace_id);
      const hiddenSet = new Set<string>();
      const visibleIdSet = new Set<string>();
      const fallbackVisibilityMap = new Map<string, 'downloadable'>();

      for (const row of allVisRows ?? []) {
        const fid = String(row.file_id);
        const vis = String(row.visibility_status);
        if (vis === 'hidden') {
          hiddenSet.add(fid);
        } else if (vis === 'preview_only' || vis === 'downloadable') {
          visibleIdSet.add(fid);
        }
      }

      if (target.source === 'website') {
        for (const fid of target.approvedWebsiteFileIds) {
          if (!hiddenSet.has(fid) && !visibleIdSet.has(fid)) {
            visibleIdSet.add(fid);
            fallbackVisibilityMap.set(fid, 'downloadable');
          }
        }
      }

      const { data: unconfiguredFiles } = await admin
        .from('project_files')
        .select('id')
        .eq('project_id', target.projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null);

      for (const pf of unconfiguredFiles ?? []) {
        const fid = String(pf.id);
        if (!hiddenSet.has(fid) && !visibleIdSet.has(fid)) {
          visibleIdSet.add(fid);
          fallbackVisibilityMap.set(fid, 'downloadable');
        }
      }

      const requestedIds = Array.isArray(req.body?.fileIds)
        ? req.body.fileIds.filter((id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id))
        : [];
      const allowedCandidateIds = Array.from(visibleIdSet);
      const targetIds =
        requestedIds.length > 0
          ? Array.from(new Set<string>(requestedIds)).filter((id) => visibleIdSet.has(id))
          : allowedCandidateIds;

      if (targetIds.length === 0) {
        res.status(400).json({ error: 'No deliverable files are available for ZIP download.' });
        return;
      }

      const [{ data: files }, ctx] = await Promise.all([
        admin
          .from('project_files')
          .select('id, original_filename, file_size_bytes, version_number, storage_status, storage_key, deleted_at')
          .in('id', targetIds)
          .eq('project_id', target.projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null),
        loadProjectDownloadContext(admin, target.projectId, workspaceId, targetIds),
      ]);

      const requesterLabel = `Public Link (${slug})`;
      const ipHash = hashIpAddress(req.ip);
      const ua = String(req.headers['user-agent'] || '').slice(0, 180);

      if (!ctx.projectSettings.zip_download_enabled || !ctx.projectSettings.downloads_enabled) {
        await recordDownloadAttempt(admin, {
          projectId: target.projectId,
          workspaceId,
          fileId: null,
          requesterLabel,
          downloadMethod: 'zip',
          authorizationStatus: 'denied',
          denialReason: 'Bulk ZIP downloads disabled by creator',
          ipHash,
          userAgentSummary: ua,
        });
        res.status(403).json({ error: 'Bulk ZIP downloads are disabled for this project.' });
        return;
      }

      const authorizedEntries: Array<{
        fileId: string;
        versionNumber: number;
        fileVersionId: string | null;
        storageKey: string;
        originalFilename: string;
        fileSizeBytes: number;
      }> = [];

      let totalBytes = 0;
      let firstDeniedReason: string | null = null;

      for (const f of files ?? []) {
        const fid = String(f.id);
        const versionNumber = Number(f.version_number ?? 1);
        const approval = ctx.approvalMap.get(`${fid}:${versionNumber}`) ?? null;
        const fileVersionId =
          approval?.fileVersionId ?? ctx.latestFileVersionsMap.get(`${fid}:${versionNumber}`) ?? null;

        const evaluation = resolveEffectiveFileDownloadPolicy({
          file: {
            id: fid,
            version_number: versionNumber,
            storage_status: String(f.storage_status || ''),
            storage_key: (f.storage_key as string | null) ?? null,
            deleted_at: (f.deleted_at as string | null) ?? null,
          },
          visibilityStatus: ctx.visibilityMap.get(fid) ?? fallbackVisibilityMap.get(fid) ?? null,
          projectSettings: ctx.projectSettings,
          fileSettings: ctx.fileSettingsMap.get(fid) ?? null,
          approval,
          entitlements: ctx.entitlements,
          clientUserId: null,
          guestExpiresAt: target.guestExpiresAt,
        });

        if (!evaluation.canDownload) {
          if (!firstDeniedReason) firstDeniedReason = evaluation.reasonLabel;
          await recordDownloadAttempt(admin, {
            projectId: target.projectId,
            workspaceId,
            fileId: fid,
            fileVersionId,
            versionNumber,
            requesterLabel,
            downloadMethod: 'zip',
            authorizationStatus: 'denied',
            denialReason: evaluation.reasonLabel,
            originalFilename: String(f.original_filename || ''),
            fileSizeBytes: Number(f.file_size_bytes ?? 0),
            ipHash,
            userAgentSummary: ua,
          });
          continue;
        }

        const bytes = Number(f.file_size_bytes ?? 0);
        totalBytes += bytes;
        authorizedEntries.push({
          fileId: fid,
          versionNumber,
          fileVersionId,
          storageKey: String(f.storage_key),
          originalFilename: String(f.original_filename || 'deliverable'),
          fileSizeBytes: bytes,
        });
      }

      if (authorizedEntries.length === 0) {
        res.status(403).json({
          error:
            firstDeniedReason ||
            'None of the selected deliverables are unlocked for download under the project delivery policy.',
        });
        return;
      }

      if (authorizedEntries.length > MAX_ZIP_FILE_COUNT || totalBytes > MAX_ZIP_TOTAL_BYTES) {
        res.status(413).json({
          error: `ZIP selection exceeds safety limit (max ${MAX_ZIP_FILE_COUNT} files or 2 GB per archive). Please select fewer files.`,
        });
        return;
      }

      for (const entry of authorizedEntries) {
        await recordDownloadAttempt(admin, {
          projectId: target.projectId,
          workspaceId,
          fileId: entry.fileId,
          fileVersionId: entry.fileVersionId,
          versionNumber: entry.versionNumber,
          requesterLabel,
          downloadMethod: 'zip',
          authorizationStatus: 'allowed',
          originalFilename: entry.originalFilename,
          fileSizeBytes: entry.fileSizeBytes,
          ipHash,
          userAgentSummary: ua,
        });
      }

      await streamAuthorizedZipArchive(admin, res, {
        archiveBaseName: `${String(project.title || slug)}-deliverables`,
        entries: authorizedEntries,
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to stream deliverables ZIP archive.',
        });
      }
    }
  });

  // Public Guest Feedback submission (no login required when guest comments are allowed)
  app.post('/api/public/projects/:slug/feedback', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const { authorName, body, fileId, videoTimestampSeconds } = req.body ?? {};

    if (typeof authorName !== 'string' || authorName.trim().length < 2 || authorName.trim().length > 60) {
      res.status(400).json({ error: 'Please enter your name (2–60 characters).' });
      return;
    }
    if (typeof body !== 'string' || body.trim().length < 2 || body.trim().length > 800) {
      res.status(400).json({ error: 'Feedback note must be between 2 and 800 characters.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (admin) {
      const { data: share } = await admin
        .from('project_shares')
        .select('project_id, allow_guest_comments, is_active')
        .eq('share_slug', slug)
        .eq('is_active', true)
        .maybeSingle();

      if (share) {
        if (!share.allow_guest_comments) {
          res.status(403).json({ error: 'Guest commenting is disabled for this project link.' });
          return;
        }
        const { data: inserted, error } = await admin
          .from('project_feedback')
          .insert({
            project_id: share.project_id,
            file_id: typeof fileId === 'string' ? fileId : null,
            author_name: authorName.trim(),
            body: body.trim(),
            video_timestamp_seconds:
              typeof videoTimestampSeconds === 'number' && videoTimestampSeconds >= 0
                ? videoTimestampSeconds
                : null,
          })
          .select('*')
          .single();

        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ comment: inserted, persisted: true });
        return;
      }
    }

    res.json({
      comment: {
        id: `guest-${Date.now()}`,
        file_id: typeof fileId === 'string' ? fileId : null,
        author_name: `${authorName.trim()} (Guest)`,
        body: body.trim(),
        video_timestamp_seconds:
          typeof videoTimestampSeconds === 'number' && videoTimestampSeconds >= 0
            ? videoTimestampSeconds
            : null,
        status: 'open',
        created_at: new Date().toISOString(),
      },
      persisted: false,
    });
  });

  return app;
}

async function startServer() {
  const app = await createApiApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CREOVIO server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start CREOVIO server:', err);
    process.exit(1);
  });
}
