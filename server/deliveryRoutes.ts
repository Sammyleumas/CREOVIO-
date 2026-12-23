import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ALLOWED_PERMISSION_MODES,
  authorizeAndSignSingleDownload,
  deriveModeFlags,
  loadOrInitializeProjectDownloadSettings,
  loadProjectDownloadContext,
  MAX_ZIP_FILE_COUNT,
  MAX_ZIP_TOTAL_BYTES,
  recordDownloadAttempt,
  resolveEffectiveFileDownloadPolicy,
  streamAuthorizedZipArchive,
  toLegacyPolicyMode,
  verifyDeliverableBinaryIntegrity,
  type DownloadPermissionMode,
} from './deliveryService.ts';
import { hashIpAddress } from './fileSecurity.ts';
import { isSupabaseStorageConfigured } from './supabaseStorage.ts';
import { logWorkspaceActivity, resolveProjectTeamAccess } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_HEX_RE = /^[0-9a-f]{32,128}$/i;

export interface DeliveryAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface DeliveryRouterDeps {
  getSupabaseForRequest: (req: DeliveryAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: DeliveryAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function getGuestSessionSecret(): Buffer | null {
  const configured =
    process.env.GUEST_SESSION_SECRET?.trim() || process.env.SESSION_SECRET?.trim() || '';
  if (configured.length >= 16) {
    return createHash('sha256').update(configured).digest();
  }
  return null;
}

function hashTokenSha256(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

function verifyGuestSessionProofForDelivery(
  proofToken: string,
  expectedAccessId: string,
  expectedTokenHash: string
): boolean {
  if (!proofToken || !proofToken.includes('.')) return false;
  const secret = getGuestSessionSecret();
  if (!secret) {
    // When no static secret env is set, clientPortalRoutes signs with an ephemeral key inside the same process;
    // decode & delegate through shared validator if available, or verify HMAC with configured secret.
    return false;
  }
  const [encoded, sig] = proofToken.split('.');
  if (!encoded || !sig) return false;
  try {
    const expectedSig = createHmac('sha256', secret).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      aid?: string;
      th?: string;
      exp?: number;
    };
    return (
      parsed.aid === expectedAccessId &&
      parsed.th === expectedTokenHash.slice(0, 16) &&
      typeof parsed.exp === 'number' &&
      parsed.exp >= Date.now()
    );
  } catch {
    return false;
  }
}

// Importable shared session proof validator hook registered by clientPortalRoutes
let sharedGuestProofValidator:
  | ((proofToken: string, expectedAccessId: string, expectedTokenHash: string) => boolean)
  | null = null;

export function registerGuestSessionProofValidator(
  fn: (proofToken: string, expectedAccessId: string, expectedTokenHash: string) => boolean
) {
  sharedGuestProofValidator = fn;
}

export function checkGuestProof(proof: string, accessId: string, tokenHash: string): boolean {
  if (sharedGuestProofValidator) {
    return sharedGuestProofValidator(proof, accessId, tokenHash);
  }
  return verifyGuestSessionProofForDelivery(proof, accessId, tokenHash);
}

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
    canManage: access.canManageDelivery,
  };
}

function parseOptionalIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const parsed = new Date(value.trim());
  if (!Number.isFinite(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function createDeliveryRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  requireSupabaseUser,
}: DeliveryRouterDeps) {
  const router = Router();

  function readPrivilegedOrUserClient(req: DeliveryAuthRequest): SupabaseClient | null {
    return getSupabaseAdmin() ?? getSupabaseForRequest(req);
  }

  // ===========================================================================
  // A. CREATOR DELIVERY SETTINGS, RENEWAL, INTEGRITY & AUDIT HISTORY
  // ===========================================================================
  router.get(
    '/delivery/projects/:projectId/settings',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const workspaceId = String(accessCtx.workspace.id);
      const { data: files, error: fileErr } = await client
        .from('project_files')
        .select(
          'id, original_filename, display_name, file_extension, mime_type, file_size_bytes, version_number, sha256_checksum, checksum_verified, checksum_verified_at, storage_status, storage_key, created_at, deleted_at'
        )
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (fileErr) {
        res.status(500).json({ error: fileErr.message });
        return;
      }

      const fileList = files ?? [];
      const fileIds = fileList.map((f) => String(f.id));

      const [ctx, downloadCountsRes] = await Promise.all([
        loadProjectDownloadContext(client, projectId, workspaceId, fileIds),
        client
          .from('download_records')
          .select('file_id, authorization_status')
          .eq('project_id', projectId)
          .in('file_id', fileIds.length > 0 ? fileIds : ['00000000-0000-0000-0000-000000000000']),
      ]);

      const countMap = new Map<string, { allowed: number; denied: number }>();
      for (const row of downloadCountsRes.data ?? []) {
        const fid = String(row.file_id || '');
        if (!fid) continue;
        const curr = countMap.get(fid) ?? { allowed: 0, denied: 0 };
        if (row.authorization_status === 'allowed') curr.allowed += 1;
        else curr.denied += 1;
        countMap.set(fid, curr);
      }

      const fileItems = fileList.map((f) => {
        const fid = String(f.id);
        const versionNumber = Number(f.version_number ?? 1);
        const approval = ctx.approvalMap.get(`${fid}:${versionNumber}`) ?? null;
        const vis = ctx.visibilityMap.get(fid) ?? null;
        const fileSettings = ctx.fileSettingsMap.get(fid) ?? null;
        const evaluation = resolveEffectiveFileDownloadPolicy({
          file: {
            id: fid,
            version_number: versionNumber,
            storage_status: String(f.storage_status || ''),
            storage_key: (f.storage_key as string | null) ?? null,
            deleted_at: (f.deleted_at as string | null) ?? null,
          },
          visibilityStatus: vis,
          projectSettings: ctx.projectSettings,
          fileSettings,
          approval,
          entitlements: ctx.entitlements,
          clientUserId: null,
        });

        const counts = countMap.get(fid) ?? { allowed: 0, denied: 0 };

        return {
          id: fid,
          original_filename: f.original_filename,
          display_name: f.display_name || f.original_filename,
          file_extension: f.file_extension,
          mime_type: f.mime_type,
          file_size_bytes: Number(f.file_size_bytes ?? 0),
          version_number: versionNumber,
          sha256_checksum: f.sha256_checksum,
          checksum_verified: Boolean(f.checksum_verified),
          checksum_verified_at: f.checksum_verified_at,
          created_at: f.created_at,
          visibility_status: vis,
          file_settings: fileSettings,
          evaluation,
          allowed_downloads_count: counts.allowed,
          denied_downloads_count: counts.denied,
        };
      });

      res.json({
        project: {
          id: accessCtx.project.id,
          title: accessCtx.project.title,
          status: accessCtx.project.status,
          is_published: Boolean(accessCtx.project.is_published),
        },
        canManage: accessCtx.canManage,
        projectSettings: ctx.projectSettings,
        entitlements: ctx.entitlements,
        files: fileItems,
      });
    }
  );

  router.put(
    '/delivery/projects/:projectId/settings',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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

      const body = req.body ?? {};
      const requestedMode = String(body.defaultPermissionMode || 'approval_required') as DownloadPermissionMode;
      if (!ALLOWED_PERMISSION_MODES.has(requestedMode)) {
        res.status(400).json({ error: 'Invalid permission mode.' });
        return;
      }

      const modeFlags = deriveModeFlags(requestedMode);
      const downloadsEnabled =
        typeof body.downloadsEnabled === 'boolean'
          ? body.downloadsEnabled && requestedMode !== 'disabled'
          : modeFlags.downloadsEnabled;
      const approvalRequired =
        typeof body.approvalRequired === 'boolean'
          ? body.approvalRequired || modeFlags.approvalRequired
          : modeFlags.approvalRequired;
      const paymentRequired =
        typeof body.paymentRequired === 'boolean'
          ? body.paymentRequired || modeFlags.paymentRequired
          : modeFlags.paymentRequired;
      const zipDownloadEnabled =
        typeof body.zipDownloadEnabled === 'boolean' ? body.zipDownloadEnabled : true;
      const defaultExpiration = parseOptionalIsoDate(body.defaultExpiration);
      const deliveryInstructions =
        typeof body.deliveryInstructions === 'string'
          ? body.deliveryInstructions.trim().slice(0, 2000) || null
          : null;
      const paymentAmountKobo =
        typeof body.paymentAmountKobo === 'number' && Number.isFinite(body.paymentAmountKobo)
          ? Math.max(0, Math.round(body.paymentAmountKobo))
          : 0;
      const paymentCurrency =
        typeof body.paymentCurrency === 'string' && ['NGN', 'USD', 'GHS', 'KES'].includes(body.paymentCurrency.toUpperCase())
          ? body.paymentCurrency.toUpperCase()
          : 'NGN';
      const paymentDescription =
        typeof body.paymentDescription === 'string'
          ? body.paymentDescription.trim().slice(0, 300) || null
          : null;

      const workspaceId = String(accessCtx.workspace.id);

      const coreSettingsPayload = {
        project_id: projectId,
        workspace_id: workspaceId,
        downloads_enabled: downloadsEnabled,
        default_permission_mode: requestedMode,
        approval_required: approvalRequired,
        payment_required: paymentRequired,
        zip_download_enabled: zipDownloadEnabled,
        default_expiration: defaultExpiration,
        delivery_instructions: deliveryInstructions,
        updated_by: req.authUser.id,
      };

      const { data: primarySaved, error: saveErr } = await client
        .from('project_download_settings')
        .upsert(
          {
            ...coreSettingsPayload,
            payment_amount_kobo: paymentAmountKobo,
            payment_currency: paymentCurrency,
            payment_description: paymentDescription,
          },
          { onConflict: 'project_id' }
        )
        .select('*')
        .single();

      let saved = primarySaved;
      if (saveErr) {
        const errMsg = String(saveErr.message || '').toLowerCase();
        const isMissingPaymentColumn =
          saveErr.code === 'PGRST204' ||
          saveErr.code === '42703' ||
          errMsg.includes('payment_amount_kobo') ||
          errMsg.includes('payment_currency') ||
          errMsg.includes('payment_description') ||
          errMsg.includes('schema cache');

        if (!isMissingPaymentColumn) {
          res.status(500).json({ error: saveErr.message || 'Failed to save project download settings.' });
          return;
        }

        const { data: fallbackSaved, error: fallbackErr } = await client
          .from('project_download_settings')
          .upsert(coreSettingsPayload, { onConflict: 'project_id' })
          .select('*')
          .single();

        if (fallbackErr || !fallbackSaved) {
          res.status(500).json({ error: fallbackErr?.message || 'Failed to save project download settings.' });
          return;
        }

        if (paymentAmountKobo > 0) {
          res.status(409).json({
            error:
              'Delivery mode saved, but payment_amount_kobo is missing on project_download_settings. Run migration 0012_schema_repair_notifications_and_delivery.sql (or 0009) in Supabase SQL Editor and reload schema.',
            projectSettings: {
              ...fallbackSaved,
              payment_amount_kobo: 0,
              payment_currency: paymentCurrency,
              payment_description: paymentDescription,
            },
          });
          return;
        }

        saved = {
          ...fallbackSaved,
          payment_amount_kobo: 0,
          payment_currency: paymentCurrency,
          payment_description: paymentDescription,
        };
      }

      if (!saved) {
        res.status(500).json({ error: 'Failed to save project download settings.' });
        return;
      }

      // Sync legacy download_policies table seamlessly for Phases 1–5
      await client.from('download_policies').upsert(
        {
          project_id: projectId,
          policy_mode: toLegacyPolicyMode(downloadsEnabled ? requestedMode : 'disabled'),
          allow_all_downloads: downloadsEnabled,
          allow_zip_download: zipDownloadEnabled,
          require_client_approval: approvalRequired,
          require_verified_payment: paymentRequired,
          link_expires_at: defaultExpiration,
          updated_by: req.authUser.id,
        },
        { onConflict: 'project_id' }
      );

      // Sync non-hidden client deliverables with Phase 5 visibility if project enables downloads
      if (downloadsEnabled && body.syncVisibleFiles !== false) {
        await client
          .from('project_client_visible_files')
          .update({ visibility_status: 'downloadable' })
          .eq('project_id', projectId)
          .eq('visibility_status', 'preview_only');
      } else if (!downloadsEnabled && body.syncVisibleFiles === true) {
        await client
          .from('project_client_visible_files')
          .update({ visibility_status: 'preview_only' })
          .eq('project_id', projectId)
          .eq('visibility_status', 'downloadable');
      }

      const { data: prof } = await client
        .from('profiles')
        .select('full_name')
        .eq('id', req.authUser.id)
        .maybeSingle();

      await logWorkspaceActivity(client, {
        projectId,
        workspaceId,
        actorUserId: req.authUser.id,
        actorName: prof?.full_name || req.authUser.email || 'Creator',
        actionType: 'download_policy_updated',
        eventCategory: 'security',
        resourceType: 'project_download_settings',
        resourceId: projectId,
        isClientVisible: true,
        summary: downloadsEnabled
          ? `Updated project delivery policy to "${requestedMode.replace(/_/g, ' ')}" (ZIP: ${zipDownloadEnabled ? 'enabled' : 'disabled'})`
          : 'Disabled all client downloads at the project level',
      });

      res.json({ projectSettings: saved });
    }
  );

  router.put(
    '/delivery/projects/:projectId/files/:fileId/settings',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const fileId = String(req.params.fileId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx || !accessCtx.canManage) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: fileRow } = await client
        .from('project_files')
        .select('id, original_filename, storage_status, deleted_at')
        .eq('id', fileId)
        .eq('project_id', projectId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!fileRow) {
        res.status(404).json({ error: 'File not found in this project.' });
        return;
      }

      const body = req.body ?? {};
      const overrideProjectDefault = Boolean(body.overrideProjectDefault);
      const requestedMode = String(body.permissionMode || 'always_available') as DownloadPermissionMode;
      if (!ALLOWED_PERMISSION_MODES.has(requestedMode)) {
        res.status(400).json({ error: 'Invalid file permission mode.' });
        return;
      }

      const modeFlags = deriveModeFlags(requestedMode);
      const downloadsEnabled =
        typeof body.downloadsEnabled === 'boolean'
          ? body.downloadsEnabled && requestedMode !== 'disabled'
          : modeFlags.downloadsEnabled;
      const approvalRequired =
        typeof body.approvalRequired === 'boolean'
          ? body.approvalRequired || modeFlags.approvalRequired
          : modeFlags.approvalRequired;
      const paymentRequired =
        typeof body.paymentRequired === 'boolean'
          ? body.paymentRequired || modeFlags.paymentRequired
          : modeFlags.paymentRequired;
      const expiresAt = parseOptionalIsoDate(body.expiresAt);
      const workspaceId = String(accessCtx.workspace.id);

      const { data: saved, error: saveErr } = await client
        .from('file_download_settings')
        .upsert(
          {
            file_id: fileId,
            project_id: projectId,
            workspace_id: workspaceId,
            override_project_default: overrideProjectDefault,
            downloads_enabled: overrideProjectDefault ? downloadsEnabled : true,
            permission_mode: requestedMode,
            approval_required: approvalRequired,
            payment_required: paymentRequired,
            expires_at: expiresAt,
            updated_by: req.authUser.id,
          },
          { onConflict: 'file_id' }
        )
        .select('*')
        .single();

      if (saveErr || !saved) {
        res.status(500).json({ error: saveErr?.message || 'Failed to save file download settings.' });
        return;
      }

      // Keep Phase 5 client portal visibility synchronized cleanly (never auto-unhide 'hidden' files unless requested)
      const { data: existingVis } = await client
        .from('project_client_visible_files')
        .select('visibility_status')
        .eq('project_id', projectId)
        .eq('file_id', fileId)
        .maybeSingle();

      if (existingVis && existingVis.visibility_status !== 'hidden') {
        const nextVis =
          overrideProjectDefault && (!downloadsEnabled || requestedMode === 'disabled')
            ? 'preview_only'
            : 'downloadable';
        await client
          .from('project_client_visible_files')
          .update({ visibility_status: nextVis })
          .eq('project_id', projectId)
          .eq('file_id', fileId);
      } else if (!existingVis && body.makeVisibleToClient === true) {
        const nextVis =
          overrideProjectDefault && (!downloadsEnabled || requestedMode === 'disabled')
            ? 'preview_only'
            : 'downloadable';
        await client.from('project_client_visible_files').upsert(
          {
            project_id: projectId,
            workspace_id: workspaceId,
            file_id: fileId,
            visibility_status: nextVis,
            added_by: req.authUser.id,
          },
          { onConflict: 'project_id,file_id' }
        );
      }

      const { data: prof } = await client
        .from('profiles')
        .select('full_name')
        .eq('id', req.authUser.id)
        .maybeSingle();

      await client.from('project_activity').insert({
        project_id: projectId,
        workspace_id: workspaceId,
        actor_user_id: req.authUser.id,
        actor_name: prof?.full_name || req.authUser.email || 'Creator',
        action_type: 'file_download_policy_updated',
        summary: overrideProjectDefault
          ? `Set custom download rule "${requestedMode.replace(/_/g, ' ')}" for "${fileRow.original_filename}"`
          : `Reset "${fileRow.original_filename}" to inherit project download policy`,
      });

      res.json({ fileSettings: saved });
    }
  );

  router.post(
    '/delivery/projects/:projectId/renew-access',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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

      const body = req.body ?? {};
      const fileId = typeof body.fileId === 'string' && UUID_RE.test(body.fileId) ? body.fileId : null;
      const extendDays =
        typeof body.extendDays === 'number' && Number.isFinite(body.extendDays)
          ? Math.max(1, Math.min(365, Math.floor(body.extendDays)))
          : 14;
      const nextExpiration =
        body.clearExpiration === true
          ? null
          : parseOptionalIsoDate(body.newExpiresAt) ??
            new Date(Date.now() + extendDays * 24 * 60 * 60 * 1000).toISOString();

      const workspaceId = String(accessCtx.workspace.id);

      if (fileId) {
        const currentSettings = await loadProjectDownloadContext(client, projectId, workspaceId, [fileId]);
        const prev = currentSettings.fileSettingsMap.get(fileId);
        const mode = prev?.permission_mode ?? currentSettings.projectSettings.default_permission_mode;
        const flags = deriveModeFlags(mode);

        const { data: renewed, error } = await client
          .from('file_download_settings')
          .upsert(
            {
              file_id: fileId,
              project_id: projectId,
              workspace_id: workspaceId,
              override_project_default: true,
              downloads_enabled: mode !== 'disabled',
              permission_mode: mode,
              approval_required: prev ? prev.approval_required : flags.approvalRequired,
              payment_required: prev ? prev.payment_required : flags.paymentRequired,
              expires_at: nextExpiration,
              updated_by: req.authUser.id,
            },
            { onConflict: 'file_id' }
          )
          .select('*')
          .single();

        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }

        const { data: prof } = await client
          .from('profiles')
          .select('full_name')
          .eq('id', req.authUser.id)
          .maybeSingle();

        await client.from('project_activity').insert({
          project_id: projectId,
          workspace_id: workspaceId,
          actor_user_id: req.authUser.id,
          actor_name: prof?.full_name || req.authUser.email || 'Creator',
          action_type: 'download_access_renewed',
          summary: nextExpiration
            ? `Renewed file download window until ${nextExpiration.slice(0, 10)}`
            : 'Removed expiration limit on file downloads',
        });

        res.json({ renewed: true, scope: 'file', expiresAt: nextExpiration, fileSettings: renewed });
        return;
      }

      const currentProj = await loadOrInitializeProjectDownloadSettings(client, projectId, workspaceId);
      const { data: updatedProj, error: projErr } = await client
        .from('project_download_settings')
        .upsert(
          {
            project_id: projectId,
            workspace_id: workspaceId,
            downloads_enabled:
              body.reenableDownloads === true && currentProj.default_permission_mode !== 'disabled'
                ? true
                : currentProj.downloads_enabled,
            default_permission_mode: currentProj.default_permission_mode,
            approval_required: currentProj.approval_required,
            payment_required: currentProj.payment_required,
            zip_download_enabled: currentProj.zip_download_enabled,
            default_expiration: nextExpiration,
            delivery_instructions: currentProj.delivery_instructions,
            updated_by: req.authUser.id,
          },
          { onConflict: 'project_id' }
        )
        .select('*')
        .single();

      if (projErr) {
        res.status(500).json({ error: projErr.message });
        return;
      }

      await client
        .from('download_policies')
        .update({ link_expires_at: nextExpiration })
        .eq('project_id', projectId);

      const { data: prof } = await client
        .from('profiles')
        .select('full_name')
        .eq('id', req.authUser.id)
        .maybeSingle();

      await client.from('project_activity').insert({
        project_id: projectId,
        workspace_id: workspaceId,
        actor_user_id: req.authUser.id,
        actor_name: prof?.full_name || req.authUser.email || 'Creator',
        action_type: 'download_access_renewed',
        summary: nextExpiration
          ? `Renewed project download window until ${nextExpiration.slice(0, 10)}`
          : 'Removed expiration deadline on project downloads',
      });

      res.json({ renewed: true, scope: 'project', expiresAt: nextExpiration, projectSettings: updatedProj });
    }
  );

  router.get(
    '/delivery/projects/:projectId/history',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      let query = client
        .from('download_records')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(200);

      const fileId = typeof req.query.fileId === 'string' && UUID_RE.test(req.query.fileId)
        ? req.query.fileId
        : null;
      const clientUserId =
        typeof req.query.clientUserId === 'string' && UUID_RE.test(req.query.clientUserId)
          ? req.query.clientUserId
          : null;
      const status =
        req.query.status === 'allowed' || req.query.status === 'denied' ? req.query.status : null;
      const method =
        req.query.method === 'individual' || req.query.method === 'zip' ? req.query.method : null;
      const fromIso = parseOptionalIsoDate(req.query.from);
      const toIso = parseOptionalIsoDate(req.query.to);

      if (fileId) query = query.eq('file_id', fileId);
      if (clientUserId) query = query.eq('requester_user_id', clientUserId);
      if (status) query = query.eq('authorization_status', status);
      if (method) query = query.eq('download_method', method);
      if (fromIso) query = query.gte('created_at', fromIso);
      if (toIso) query = query.lte('created_at', toIso);

      const { data: records, error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ records: records ?? [] });
    }
  );

  router.get(
    '/delivery/projects/:projectId/entitlements',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data, error } = await client
        .from('payment_entitlements')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false });

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ entitlements: data ?? [] });
    }
  );

  router.get(
    '/delivery/projects/:projectId/files/:fileId/integrity',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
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

      const accessCtx = await resolveCreatorProjectAccess(client, projectId, req.authUser.id);
      if (!accessCtx) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: file } = await client
        .from('project_files')
        .select('id, storage_key, sha256_checksum, file_size_bytes')
        .eq('id', fileId)
        .eq('project_id', projectId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'Stored original file not found.' });
        return;
      }

      try {
        const result = await verifyDeliverableBinaryIntegrity(
          client,
          String(file.id),
          String(file.storage_key),
          String(file.sha256_checksum),
          Number(file.file_size_bytes ?? 0)
        );
        res.json(result);
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Integrity verification failed.',
        });
      }
    }
  );

  // ===========================================================================
  // B. AUTHENTICATED CLIENT DELIVERY STATUS, HISTORY & STREAMING ZIP
  // ===========================================================================
  router.get(
    '/delivery/projects/:projectId/client-status',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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
        .select('id, workspace_id')
        .eq('project_id', projectId)
        .eq('client_user_id', req.authUser.id)
        .eq('access_status', 'active')
        .maybeSingle();

      if (!grant) {
        res.status(403).json({ error: 'Active client access required.' });
        return;
      }

      const workspaceId = String(grant.workspace_id);
      const { data: visRows } = await reader
        .from('project_client_visible_files')
        .select('file_id, visibility_status')
        .eq('project_id', projectId)
        .in('visibility_status', ['preview_only', 'downloadable']);

      const fileIds = (visRows ?? []).map((r) => String(r.file_id));
      const [{ data: files }, ctx, { data: myHistory }] = await Promise.all([
        fileIds.length > 0
          ? reader
              .from('project_files')
              .select('id, version_number, storage_status, storage_key, deleted_at')
              .in('id', fileIds)
              .eq('project_id', projectId)
              .eq('storage_status', 'stored')
              .is('deleted_at', null)
          : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
        loadProjectDownloadContext(reader, projectId, workspaceId, fileIds),
        reader
          .from('download_records')
          .select('id, file_id, original_filename, version_number, download_method, authorization_status, denial_reason, file_size_bytes, created_at')
          .eq('project_id', projectId)
          .eq('requester_user_id', req.authUser.id)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      const evaluations: Record<string, ReturnType<typeof resolveEffectiveFileDownloadPolicy>> = {};
      for (const f of files ?? []) {
        const fid = String(f.id);
        const versionNumber = Number(f.version_number ?? 1);
        evaluations[fid] = resolveEffectiveFileDownloadPolicy({
          file: {
            id: fid,
            version_number: versionNumber,
            storage_status: String(f.storage_status || ''),
            storage_key: (f.storage_key as string | null) ?? null,
            deleted_at: (f.deleted_at as string | null) ?? null,
          },
          visibilityStatus: ctx.visibilityMap.get(fid) ?? null,
          projectSettings: ctx.projectSettings,
          fileSettings: ctx.fileSettingsMap.get(fid) ?? null,
          approval: ctx.approvalMap.get(`${fid}:${versionNumber}`) ?? null,
          entitlements: ctx.entitlements,
          clientUserId: req.authUser.id,
        });
      }

      res.json({
        zipDownloadEnabled: ctx.projectSettings.zip_download_enabled && ctx.projectSettings.downloads_enabled,
        defaultExpiration: ctx.projectSettings.default_expiration,
        deliveryInstructions: ctx.projectSettings.delivery_instructions,
        paymentRequired: ctx.projectSettings.payment_required,
        paymentAmountKobo: ctx.projectSettings.payment_amount_kobo,
        paymentCurrency: ctx.projectSettings.payment_currency,
        paymentDescription: ctx.projectSettings.payment_description,
        paymentVerified: Object.values(evaluations).some((ev) => ev.paymentRequired && ev.isPaymentVerified),
        evaluations,
        downloadHistory: myHistory ?? [],
      });
    }
  );

  router.post(
    '/delivery/projects/:projectId/zip',
    requireSupabaseUser,
    async (req: DeliveryAuthRequest, res: Response) => {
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
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const { data: grant } = await reader
        .from('project_client_access')
        .select('id, workspace_id')
        .eq('project_id', projectId)
        .eq('client_user_id', req.authUser.id)
        .eq('access_status', 'active')
        .maybeSingle();

      if (!grant) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const workspaceId = String(grant.workspace_id);
      const requestedIds = Array.isArray(req.body?.fileIds)
        ? req.body.fileIds.filter((id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id))
        : [];

      const { data: projectRow } = await reader
        .from('projects')
        .select('id, title, status')
        .eq('id', projectId)
        .neq('status', 'archived')
        .maybeSingle();

      if (!projectRow) {
        res.status(404).json({ error: 'Project is unavailable.' });
        return;
      }

      const { data: visRows } = await reader
        .from('project_client_visible_files')
        .select('file_id, visibility_status')
        .eq('project_id', projectId)
        .in('visibility_status', ['preview_only', 'downloadable']);

      const visibleIds = (visRows ?? []).map((r) => String(r.file_id));
      const targetIds =
        requestedIds.length > 0
          ? Array.from(new Set<string>(requestedIds)).filter((id) => visibleIds.includes(id))
          : visibleIds;

      if (targetIds.length === 0) {
        res.status(400).json({ error: 'No visible deliverables selected for ZIP download.' });
        return;
      }

      const [{ data: files }, ctx] = await Promise.all([
        reader
          .from('project_files')
          .select('id, original_filename, file_size_bytes, version_number, storage_status, storage_key, deleted_at')
          .in('id', targetIds)
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null),
        loadProjectDownloadContext(reader, projectId, workspaceId, targetIds),
      ]);

      const requesterLabel = req.authUser.email || 'Authenticated Client';
      const ipHash = hashIpAddress(req.ip);
      const ua = String(req.headers['user-agent'] || '').slice(0, 180);

      if (!ctx.projectSettings.zip_download_enabled || !ctx.projectSettings.downloads_enabled) {
        await recordDownloadAttempt(reader, {
          projectId,
          workspaceId,
          fileId: null,
          requesterUserId: req.authUser.id,
          requesterLabel,
          downloadMethod: 'zip',
          authorizationStatus: 'denied',
          denialReason: 'Bulk ZIP downloads are disabled by creator',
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
          visibilityStatus: ctx.visibilityMap.get(fid) ?? null,
          projectSettings: ctx.projectSettings,
          fileSettings: ctx.fileSettingsMap.get(fid) ?? null,
          approval,
          entitlements: ctx.entitlements,
          clientUserId: req.authUser.id,
        });

        if (!evaluation.canDownload) {
          await recordDownloadAttempt(reader, {
            projectId,
            workspaceId,
            fileId: fid,
            fileVersionId,
            versionNumber,
            requesterUserId: req.authUser.id,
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

        const size = Number(f.file_size_bytes ?? 0);
        totalBytes += size;
        authorizedEntries.push({
          fileId: fid,
          versionNumber,
          fileVersionId,
          storageKey: String(f.storage_key),
          originalFilename: String(f.original_filename || 'deliverable'),
          fileSizeBytes: size,
        });
      }

      if (authorizedEntries.length === 0) {
        res.status(403).json({
          error: 'None of the selected files are currently authorized for download.',
        });
        return;
      }

      if (authorizedEntries.length > MAX_ZIP_FILE_COUNT) {
        res.status(400).json({
          error: `ZIP archives are capped at ${MAX_ZIP_FILE_COUNT} files per download.`,
        });
        return;
      }

      if (totalBytes > MAX_ZIP_TOTAL_BYTES) {
        res.status(413).json({
          error: 'Selected files exceed the 2 GB single-ZIP streaming threshold. Download in smaller batches.',
        });
        return;
      }

      await Promise.all(
        authorizedEntries.map((entry) =>
          recordDownloadAttempt(reader, {
            projectId,
            workspaceId,
            fileId: entry.fileId,
            fileVersionId: entry.fileVersionId,
            versionNumber: entry.versionNumber,
            requesterUserId: req.authUser!.id,
            requesterLabel,
            downloadMethod: 'zip',
            authorizationStatus: 'allowed',
            originalFilename: entry.originalFilename,
            fileSizeBytes: entry.fileSizeBytes,
            ipHash,
            userAgentSummary: ua,
          })
        )
      );

      await streamAuthorizedZipArchive(reader, res, {
        archiveBaseName: `${String(projectRow.title || 'creovio')}-deliverables`,
        entries: authorizedEntries,
      });
    }
  );

  // ===========================================================================
  // C. GUEST TOKEN STREAMING ZIP DOWNLOAD (/delivery/guest/:token/zip)
  // ===========================================================================
  router.post('/delivery/guest/:token/zip', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(400).json({ error: 'Invalid guest token.' });
      return;
    }

    const admin = getSupabaseAdmin();
    if (!admin || !isSupabaseStorageConfigured()) {
      res.status(503).json({ error: 'Guest ZIP delivery service unavailable.' });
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
      const proof = String(req.headers['x-guest-session'] || req.body?.guestSessionToken || '');
      if (!checkGuestProof(proof, String(guest.id), tokenHash)) {
        res.status(403).json({ error: 'Guest verification required before downloading ZIP.' });
        return;
      }
    }

    const projectId = String(guest.project_id);
    const workspaceId = String(guest.workspace_id);

    const [{ data: project }, { data: website }, { data: visRows }, { data: storedFiles }] = await Promise.all([
      admin
        .from('projects')
        .select('id, title, status, is_published')
        .eq('id', projectId)
        .maybeSingle(),
      admin
        .from('project_websites')
        .select('website_status')
        .eq('project_id', projectId)
        .maybeSingle(),
      admin
        .from('project_client_visible_files')
        .select('file_id, visibility_status')
        .eq('project_id', projectId),
      admin
        .from('project_files')
        .select('id')
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null),
    ]);

    const explicitlyUnpublished = website?.website_status === 'unpublished' && !project?.is_published;
    if (!project || project.status === 'archived' || explicitlyUnpublished) {
      res.status(403).json({ error: 'Project is unavailable.' });
      return;
    }

    const hiddenSet = new Set(
      (visRows ?? [])
        .filter((r) => String(r.visibility_status) === 'hidden')
        .map((r) => String(r.file_id))
    );
    const visibleIdsSet = new Set<string>(
      (visRows ?? [])
        .filter((r) => ['preview_only', 'downloadable'].includes(String(r.visibility_status)))
        .map((r) => String(r.file_id))
    );
    for (const sf of storedFiles ?? []) {
      const fid = String(sf.id);
      if (!hiddenSet.has(fid)) {
        visibleIdsSet.add(fid);
      }
    }

    const requestedIds = Array.isArray(req.body?.fileIds)
      ? req.body.fileIds.filter((id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id))
      : [];
    const visibleIds = Array.from(visibleIdsSet);
    const targetIds =
      requestedIds.length > 0
        ? Array.from(new Set<string>(requestedIds)).filter((id) => visibleIdsSet.has(id))
        : visibleIds;

    if (targetIds.length === 0) {
      res.status(400).json({ error: 'No visible deliverables selected.' });
      return;
    }

    const [{ data: files }, ctx] = await Promise.all([
      admin
        .from('project_files')
        .select('id, original_filename, file_size_bytes, version_number, storage_status, storage_key, deleted_at')
        .in('id', targetIds)
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null),
      loadProjectDownloadContext(admin, projectId, workspaceId, targetIds),
    ]);

    const requesterLabel = `Guest (${String(guest.label || 'Guest Link')})`;
    const ipHash = hashIpAddress(req.ip);
    const ua = String(req.headers['user-agent'] || '').slice(0, 180);

    if (!ctx.projectSettings.zip_download_enabled || !ctx.projectSettings.downloads_enabled) {
      await recordDownloadAttempt(admin, {
        projectId,
        workspaceId,
        fileId: null,
        requesterGuestAccessId: String(guest.id),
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
        visibilityStatus: ctx.visibilityMap.get(fid) ?? 'downloadable',
        projectSettings: ctx.projectSettings,
        fileSettings: ctx.fileSettingsMap.get(fid) ?? null,
        approval,
        entitlements: ctx.entitlements,
        clientUserId: null,
        guestExpiresAt: (guest.expires_at as string | null) ?? null,
      });

      if (!evaluation.canDownload) {
        await recordDownloadAttempt(admin, {
          projectId,
          workspaceId,
          fileId: fid,
          fileVersionId,
          versionNumber,
          requesterGuestAccessId: String(guest.id),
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

      const size = Number(f.file_size_bytes ?? 0);
      totalBytes += size;
      authorizedEntries.push({
        fileId: fid,
        versionNumber,
        fileVersionId,
        storageKey: String(f.storage_key),
        originalFilename: String(f.original_filename || 'deliverable'),
        fileSizeBytes: size,
      });
    }

    if (authorizedEntries.length === 0) {
      res.status(403).json({ error: 'None of the selected files are currently authorized for download.' });
      return;
    }

    if (authorizedEntries.length > MAX_ZIP_FILE_COUNT || totalBytes > MAX_ZIP_TOTAL_BYTES) {
      res.status(413).json({
        error: `ZIP export exceeds limit (${MAX_ZIP_FILE_COUNT} files or 2 GB maximum).`,
      });
      return;
    }

    await Promise.all(
      authorizedEntries.map((entry) =>
        recordDownloadAttempt(admin, {
          projectId,
          workspaceId,
          fileId: entry.fileId,
          fileVersionId: entry.fileVersionId,
          versionNumber: entry.versionNumber,
          requesterGuestAccessId: String(guest.id),
          requesterLabel,
          downloadMethod: 'zip',
          authorizationStatus: 'allowed',
          originalFilename: entry.originalFilename,
          fileSizeBytes: entry.fileSizeBytes,
          ipHash,
          userAgentSummary: ua,
        })
      )
    );

    await streamAuthorizedZipArchive(admin, res, {
      archiveBaseName: `${String(project.title || 'creovio')}-deliverables`,
      entries: authorizedEntries,
    });
  });

  // Expose helper for direct route delegation if needed
  void authorizeAndSignSingleDownload;

  return router;
}
