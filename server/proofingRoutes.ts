import { createHash, scryptSync, timingSafeEqual } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashTokenSha256 } from './clientPortalRoutes.ts';
import { checkGuestProof } from './deliveryRoutes.ts';
import {
  MAX_ZIP_FILE_COUNT,
  MAX_ZIP_TOTAL_BYTES,
  streamAuthorizedZipArchive,
} from './deliveryService.ts';
import { dispatchNotification } from './notificationService.ts';
import { isSupabaseStorageConfigured } from './supabaseStorage.ts';
import { logWorkspaceActivity, resolveProjectTeamAccess } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_HEX_RE = /^[0-9a-f]{32,128}$/i;
const SLUG_RE = /^[a-z0-9-]{2,80}$/;

const MAX_NOTE_LENGTH = 500;
const MAX_LABEL_LENGTH = 120;

export interface ProofingAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface ProofingRouterDeps {
  getSupabaseForRequest: (req: ProofingAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: ProofingAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

interface ResolvedPublicProofingTarget {
  projectId: string;
  workspaceId: string;
  projectTitle: string;
  shareSource: 'guest_token' | 'slug';
  sessionKey: string;
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function sanitizePlainText(input: unknown, maxLength: number, allowNewlines = false): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = allowNewlines
    ? input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
    : input.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

function verifyPasscodeMatch(suppliedPasscode: string, storedHash: string): boolean {
  if (!suppliedPasscode || !storedHash) return false;
  try {
    if (storedHash.includes(':')) {
      const [salt, storedHex] = storedHash.split(':');
      if (!salt || !storedHex) return false;
      const derived = scryptSync(suppliedPasscode, salt, 32);
      const storedBuf = Buffer.from(storedHex, 'hex');
      return derived.length === storedBuf.length && timingSafeEqual(derived, storedBuf);
    }
    const a = createHash('sha256').update(suppliedPasscode).digest();
    const b = createHash('sha256').update(storedHash).digest();
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function resolveGuestProofingTarget(
  admin: SupabaseClient,
  req: Request
): Promise<
  | { ok: true; target: ResolvedPublicProofingTarget }
  | { ok: false; status: number; error: string }
> {
  const rawToken = String(req.params.token || '').trim();
  if (!TOKEN_HEX_RE.test(rawToken)) {
    return { ok: false, status: 400, error: 'Invalid guest token.' };
  }

  const tokenHash = hashTokenSha256(rawToken);
  const { data: guest } = await admin
    .from('project_guest_access')
    .select('id, project_id, workspace_id, password_hash, require_email_verification, revoked_at, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (!guest || guest.revoked_at) {
    return { ok: false, status: 403, error: 'Guest link is invalid or revoked.' };
  }
  if (guest.expires_at && new Date(String(guest.expires_at)).getTime() < Date.now()) {
    return { ok: false, status: 410, error: 'Guest link has expired.' };
  }

  if (guest.password_hash || guest.require_email_verification) {
    const proof = String(
      req.headers['x-guest-session'] || req.body?.guestSessionToken || ''
    ).trim();
    if (!checkGuestProof(proof, String(guest.id), tokenHash)) {
      return { ok: false, status: 403, error: 'Guest verification is required.' };
    }
  }

  const projectId = String(guest.project_id);
  const [{ data: project }, { data: website }] = await Promise.all([
    admin
      .from('projects')
      .select('id, workspace_id, title, status, is_published')
      .eq('id', projectId)
      .maybeSingle(),
    admin
      .from('project_websites')
      .select('website_status')
      .eq('project_id', projectId)
      .maybeSingle(),
  ]);

  const explicitlyUnpublished = website?.website_status === 'unpublished' && !project?.is_published;
  if (!project || project.status === 'archived' || explicitlyUnpublished) {
    return { ok: false, status: 403, error: 'Project is unavailable.' };
  }

  return {
    ok: true,
    target: {
      projectId,
      workspaceId: String(guest.workspace_id || project.workspace_id),
      projectTitle: String(project.title || 'Project'),
      shareSource: 'guest_token',
      sessionKey: createHash('sha256').update(`guest:${tokenHash}`).digest('hex'),
    },
  };
}

async function resolveSlugProofingTarget(
  admin: SupabaseClient,
  req: Request
): Promise<
  | { ok: true; target: ResolvedPublicProofingTarget }
  | { ok: false; status: number; error: string }
> {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return { ok: false, status: 400, error: 'Invalid share link identifier.' };
  }

  const suppliedPasscode = String(
    req.headers['x-share-passcode'] || req.query.passcode || req.body?.passcode || ''
  ).trim();

  let projectId: string | null = null;
  let workspaceId: string | null = null;

  const { data: share } = await admin
    .from('project_shares')
    .select('id, project_id, passcode_hash, expires_at, is_active')
    .eq('share_slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (share) {
    if (share.expires_at && new Date(String(share.expires_at)).getTime() < Date.now()) {
      return { ok: false, status: 410, error: 'This shared project link has expired.' };
    }
    if (share.passcode_hash && !verifyPasscodeMatch(suppliedPasscode, String(share.passcode_hash))) {
      return { ok: false, status: 403, error: 'Valid passcode required.' };
    }
    projectId = String(share.project_id);
  } else {
    const { data: website } = await admin
      .from('project_websites')
      .select('project_id, workspace_id, website_status')
      .eq('slug', slug)
      .neq('website_status', 'unpublished')
      .maybeSingle();

    if (website?.project_id) {
      projectId = String(website.project_id);
      workspaceId = website.workspace_id ? String(website.workspace_id) : null;
    }
  }

  if (!projectId) {
    return { ok: false, status: 404, error: 'Shared project link not found.' };
  }

  const { data: project } = await admin
    .from('projects')
    .select('id, workspace_id, title, status')
    .eq('id', projectId)
    .maybeSingle();

  if (!project || project.status === 'archived') {
    return { ok: false, status: 403, error: 'Project is unavailable.' };
  }

  return {
    ok: true,
    target: {
      projectId,
      workspaceId: workspaceId || String(project.workspace_id),
      projectTitle: String(project.title || 'Project'),
      shareSource: 'slug',
      sessionKey: createHash('sha256').update(`slug:${slug}`).digest('hex'),
    },
  };
}

async function isFileVisibleForProject(
  admin: SupabaseClient,
  projectId: string,
  fileId: string
): Promise<boolean> {
  const [{ data: file }, { data: vis }] = await Promise.all([
    admin
      .from('project_files')
      .select('id, project_id, storage_status, deleted_at')
      .eq('id', fileId)
      .eq('project_id', projectId)
      .eq('storage_status', 'stored')
      .is('deleted_at', null)
      .maybeSingle(),
    admin
      .from('project_client_visible_files')
      .select('visibility_status')
      .eq('project_id', projectId)
      .eq('file_id', fileId)
      .maybeSingle(),
  ]);

  if (!file) return false;
  if (vis && String(vis.visibility_status) === 'hidden') return false;
  return true;
}

async function loadPublicSelectionSettings(admin: SupabaseClient, projectId: string) {
  const { data, error } = await admin
    .from('project_selection_settings')
    .select('project_id, selection_enabled, max_selects, allow_notes, updated_at')
    .eq('project_id', projectId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { migrationRequired: true, settings: null };
    }
    throw error;
  }

  return {
    migrationRequired: false,
    settings: {
      projectId,
      selectionEnabled: data ? Boolean(data.selection_enabled) : true,
      maxSelects: data && typeof data.max_selects === 'number' ? data.max_selects : null,
      allowNotes: data ? Boolean(data.allow_notes) : true,
      updatedAt: (data?.updated_at as string | null) ?? null,
    },
  };
}

async function loadPublicSelectionState(
  admin: SupabaseClient,
  target: ResolvedPublicProofingTarget
) {
  const settingsRes = await loadPublicSelectionSettings(admin, target.projectId);
  if (settingsRes.migrationRequired || !settingsRes.settings) {
    return {
      configured: false,
      migrationRequired: true,
      selectionEnabled: false,
      maxSelects: null,
      allowNotes: false,
      status: 'in_progress' as const,
      submittedAt: null,
      clientLabel: null,
      items: [],
      selectedCount: 0,
    };
  }

  const { settings } = settingsRes;
  const { data: session, error: sessionErr } = await admin
    .from('client_selection_sessions')
    .select('id, status, submitted_at, client_label')
    .eq('project_id', target.projectId)
    .eq('share_source', target.shareSource)
    .eq('session_key', target.sessionKey)
    .maybeSingle();

  if (sessionErr) {
    if (isMissingTableError(sessionErr)) {
      return {
        configured: false,
        migrationRequired: true,
        selectionEnabled: false,
        maxSelects: null,
        allowNotes: false,
        status: 'in_progress' as const,
        submittedAt: null,
        clientLabel: null,
        items: [],
        selectedCount: 0,
      };
    }
    throw sessionErr;
  }

  if (!session) {
    return {
      configured: true,
      selectionEnabled: settings.selectionEnabled,
      maxSelects: settings.maxSelects,
      allowNotes: settings.allowNotes,
      status: 'in_progress' as const,
      submittedAt: null,
      clientLabel: null,
      items: [],
      selectedCount: 0,
    };
  }

  const { data: rows, error: itemsErr } = await admin
    .from('client_selection_items')
    .select('file_id, note, selected_at')
    .eq('session_id', session.id)
    .order('selected_at', { ascending: true });

  if (itemsErr) {
    if (isMissingTableError(itemsErr)) {
      return {
        configured: false,
        migrationRequired: true,
        selectionEnabled: false,
        maxSelects: null,
        allowNotes: false,
        status: 'in_progress' as const,
        submittedAt: null,
        clientLabel: null,
        items: [],
        selectedCount: 0,
      };
    }
    throw itemsErr;
  }

  const items = (rows ?? []).map((r) => ({
    fileId: String(r.file_id),
    note: typeof r.note === 'string' && r.note.trim() ? r.note : null,
    selectedAt: String(r.selected_at),
  }));

  return {
    configured: true,
    selectionEnabled: settings.selectionEnabled,
    maxSelects: settings.maxSelects,
    allowNotes: settings.allowNotes,
    status: (session.status === 'submitted' ? 'submitted' : 'in_progress') as
      | 'in_progress'
      | 'submitted',
    submittedAt: (session.submitted_at as string | null) ?? null,
    clientLabel: (session.client_label as string | null) ?? null,
    items,
    selectedCount: items.length,
  };
}

async function ensureSelectionSession(
  admin: SupabaseClient,
  target: ResolvedPublicProofingTarget
): Promise<{
  id: string;
  status: 'in_progress' | 'submitted';
  submitted_at: string | null;
  client_label: string | null;
}> {
  const { data: existing, error: fetchErr } = await admin
    .from('client_selection_sessions')
    .select('id, status, submitted_at, client_label')
    .eq('project_id', target.projectId)
    .eq('share_source', target.shareSource)
    .eq('session_key', target.sessionKey)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (existing) {
    return {
      id: String(existing.id),
      status: existing.status === 'submitted' ? 'submitted' : 'in_progress',
      submitted_at: (existing.submitted_at as string | null) ?? null,
      client_label: (existing.client_label as string | null) ?? null,
    };
  }

  const { data: created, error: insertErr } = await admin
    .from('client_selection_sessions')
    .upsert(
      {
        project_id: target.projectId,
        workspace_id: target.workspaceId,
        share_source: target.shareSource,
        session_key: target.sessionKey,
        status: 'in_progress',
      },
      { onConflict: 'project_id,share_source,session_key' }
    )
    .select('id, status, submitted_at, client_label')
    .single();

  if (insertErr) throw insertErr;
  return {
    id: String(created.id),
    status: created.status === 'submitted' ? 'submitted' : 'in_progress',
    submitted_at: (created.submitted_at as string | null) ?? null,
    client_label: (created.client_label as string | null) ?? null,
  };
}

async function handlePublicToggleItem(
  admin: SupabaseClient,
  target: ResolvedPublicProofingTarget,
  fileId: string,
  body: Record<string, unknown>,
  res: Response
) {
  if (!UUID_RE.test(fileId)) {
    res.status(400).json({ error: 'Invalid file ID.' });
    return;
  }

  const selected = Boolean(body.selected);
  const hasNoteField = Object.prototype.hasOwnProperty.call(body, 'note');
  const sanitizedNote = hasNoteField
    ? sanitizePlainText(body.note, MAX_NOTE_LENGTH, true)
    : undefined;

  const settingsRes = await loadPublicSelectionSettings(admin, target.projectId);
  if (settingsRes.migrationRequired || !settingsRes.settings) {
    res.status(503).json({
      error: 'Client proofing requires running the latest database migration.',
      migrationRequired: true,
    });
    return;
  }

  if (!settingsRes.settings.selectionEnabled) {
    res.status(403).json({ error: 'Client favorites selection is currently disabled for this project.' });
    return;
  }

  const visible = await isFileVisibleForProject(admin, target.projectId, fileId);
  if (!visible) {
    res.status(404).json({ error: 'Deliverable file not found or unavailable for selection.' });
    return;
  }

  const session = await ensureSelectionSession(admin, target);
  if (session.status === 'submitted') {
    res.status(409).json({
      error: 'Your selection has already been submitted. Ask the creator to reopen it if you need changes.',
    });
    return;
  }

  if (!selected) {
    const { error: delErr } = await admin
      .from('client_selection_items')
      .delete()
      .eq('session_id', session.id)
      .eq('file_id', fileId);

    if (delErr) throw delErr;
  } else {
    const { data: existingItem } = await admin
      .from('client_selection_items')
      .select('id, note')
      .eq('session_id', session.id)
      .eq('file_id', fileId)
      .maybeSingle();

    if (!existingItem && settingsRes.settings.maxSelects !== null) {
      const { count } = await admin
        .from('client_selection_items')
        .select('id', { count: 'exact', head: true })
        .eq('session_id', session.id);

      if ((count ?? 0) >= settingsRes.settings.maxSelects) {
        res.status(409).json({
          error: `Selection limit reached (${settingsRes.settings.maxSelects} max). Deselect an item first to choose another.`,
        });
        return;
      }
    }

    const nextNote = settingsRes.settings.allowNotes
      ? sanitizedNote !== undefined
        ? sanitizedNote
        : (existingItem?.note as string | null) ?? null
      : null;

    const { error: upsertErr } = await admin
      .from('client_selection_items')
      .upsert(
        {
          session_id: session.id,
          project_id: target.projectId,
          file_id: fileId,
          note: nextNote,
        },
        { onConflict: 'session_id,file_id' }
      );

    if (upsertErr) throw upsertErr;
  }

  await admin
    .from('client_selection_sessions')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', session.id);

  const state = await loadPublicSelectionState(admin, target);
  res.json(state);
}

async function handlePublicSubmitSelection(
  admin: SupabaseClient,
  target: ResolvedPublicProofingTarget,
  body: Record<string, unknown>,
  res: Response
) {
  const settingsRes = await loadPublicSelectionSettings(admin, target.projectId);
  if (settingsRes.migrationRequired || !settingsRes.settings) {
    res.status(503).json({
      error: 'Client proofing requires running the latest database migration.',
      migrationRequired: true,
    });
    return;
  }

  if (!settingsRes.settings.selectionEnabled) {
    res.status(403).json({ error: 'Client favorites selection is currently disabled for this project.' });
    return;
  }

  const session = await ensureSelectionSession(admin, target);
  if (session.status === 'submitted') {
    const state = await loadPublicSelectionState(admin, target);
    res.json(state);
    return;
  }

  const { count } = await admin
    .from('client_selection_items')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', session.id);

  const selectedCount = count ?? 0;
  if (selectedCount === 0) {
    res.status(400).json({ error: 'Select at least one favorite deliverable before submitting.' });
    return;
  }

  const clientLabel = sanitizePlainText(body.clientLabel, MAX_LABEL_LENGTH, false);
  const nowIso = new Date().toISOString();

  const { error: updateErr } = await admin
    .from('client_selection_sessions')
    .update({
      status: 'submitted',
      submitted_at: nowIso,
      client_label: clientLabel ?? session.client_label,
      updated_at: nowIso,
    })
    .eq('id', session.id);

  if (updateErr) throw updateErr;

  // Non-blocking notification to workspace owner
  try {
    const { data: workspace } = await admin
      .from('workspaces')
      .select('owner_id')
      .eq('id', target.workspaceId)
      .maybeSingle();

    if (workspace?.owner_id) {
      const displayClient = clientLabel ?? session.client_label ?? 'Your client';
      await dispatchNotification(admin, {
        target: 'creator',
        userId: String(workspace.owner_id),
        workspaceId: target.workspaceId,
        projectId: target.projectId,
        type: 'client_selection_submitted',
        category: 'client',
        title: `${displayClient} submitted ${selectedCount} favorite${selectedCount === 1 ? '' : 's'}`,
        body: `Selection locked for "${target.projectTitle}". Open the project to review, copy filenames, export CSV, or download selects as ZIP.`,
        actionUrl: `/workspace?project=${target.projectId}`,
        dedupeKey: `client_selection_submitted:${session.id}:${nowIso.slice(0, 16)}`,
        metadata: {
          sessionId: session.id,
          selectedCount,
          shareSource: target.shareSource,
          clientLabel: displayClient,
        },
      });
    }
  } catch {
    // Non-blocking
  }

  const state = await loadPublicSelectionState(admin, target);
  res.json(state);
}

export function createProofingRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  requireSupabaseUser,
}: ProofingRouterDeps) {
  const router = Router();

  // ===========================================================================
  // A. PUBLIC GUEST TOKEN PROOFING ROUTES
  // ===========================================================================
  router.get('/proofing/guest/:token', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveGuestProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      const state = await loadPublicSelectionState(admin, resolved.target);
      res.json(state);
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.json({
          configured: false,
          migrationRequired: true,
          selectionEnabled: false,
          maxSelects: null,
          allowNotes: false,
          status: 'in_progress',
          submittedAt: null,
          clientLabel: null,
          items: [],
          selectedCount: 0,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to load client selections.' });
    }
  });

  router.put('/proofing/guest/:token/items/:fileId', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveGuestProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      await handlePublicToggleItem(
        admin,
        resolved.target,
        String(req.params.fileId || '').trim(),
        (req.body ?? {}) as Record<string, unknown>,
        res
      );
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.status(503).json({
          error: 'Client proofing requires running the latest database migration.',
          migrationRequired: true,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to update selection.' });
    }
  });

  router.post('/proofing/guest/:token/submit', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveGuestProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      await handlePublicSubmitSelection(
        admin,
        resolved.target,
        (req.body ?? {}) as Record<string, unknown>,
        res
      );
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.status(503).json({
          error: 'Client proofing requires running the latest database migration.',
          migrationRequired: true,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to submit selection.' });
    }
  });

  // ===========================================================================
  // B. PUBLIC SLUG PROOFING ROUTES (/p/:slug & project_shares)
  // ===========================================================================
  router.get('/proofing/public/:slug', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveSlugProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      const state = await loadPublicSelectionState(admin, resolved.target);
      res.json(state);
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.json({
          configured: false,
          migrationRequired: true,
          selectionEnabled: false,
          maxSelects: null,
          allowNotes: false,
          status: 'in_progress',
          submittedAt: null,
          clientLabel: null,
          items: [],
          selectedCount: 0,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to load client selections.' });
    }
  });

  router.put('/proofing/public/:slug/items/:fileId', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveSlugProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      await handlePublicToggleItem(
        admin,
        resolved.target,
        String(req.params.fileId || '').trim(),
        (req.body ?? {}) as Record<string, unknown>,
        res
      );
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.status(503).json({
          error: 'Client proofing requires running the latest database migration.',
          migrationRequired: true,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to update selection.' });
    }
  });

  router.post('/proofing/public/:slug/submit', async (req: Request, res: Response) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      res.status(503).json({ error: 'Proofing service unavailable.' });
      return;
    }

    try {
      const resolved = await resolveSlugProofingTarget(admin, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      await handlePublicSubmitSelection(
        admin,
        resolved.target,
        (req.body ?? {}) as Record<string, unknown>,
        res
      );
    } catch (err) {
      if (isMissingTableError(err as { code?: string; message?: string })) {
        res.status(503).json({
          error: 'Client proofing requires running the latest database migration.',
          migrationRequired: true,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to submit selection.' });
    }
  });

  // ===========================================================================
  // C. CREATOR WORKSPACE PROOFING & SHORTLIST ROUTES
  // ===========================================================================
  router.get(
    '/projects/:projectId/proofing',
    requireSupabaseUser,
    async (req: ProofingAuthRequest, res: Response) => {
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

      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      try {
        const [{ data: settingsRow, error: settingsErr }, { data: sessionRows, error: sessErr }, { data: itemRows, error: itemsErr }, { data: fileRows }] =
          await Promise.all([
            client
              .from('project_selection_settings')
              .select('project_id, selection_enabled, max_selects, allow_notes, updated_at')
              .eq('project_id', projectId)
              .maybeSingle(),
            client
              .from('client_selection_sessions')
              .select('id, share_source, client_label, status, submitted_at, updated_at')
              .eq('project_id', projectId)
              .order('updated_at', { ascending: false }),
            client
              .from('client_selection_items')
              .select('id, session_id, file_id, note, selected_at')
              .eq('project_id', projectId)
              .order('selected_at', { ascending: true }),
            client
              .from('project_files')
              .select('id, original_filename, display_name, mime_type, file_size_bytes, deleted_at, storage_status')
              .eq('project_id', projectId)
              .eq('storage_status', 'stored')
              .is('deleted_at', null),
          ]);

        if (
          isMissingTableError(settingsErr) ||
          isMissingTableError(sessErr) ||
          isMissingTableError(itemsErr)
        ) {
          res.json({
            migrationRequired: true,
            settings: {
              projectId,
              selectionEnabled: true,
              maxSelects: null,
              allowNotes: true,
              updatedAt: null,
            },
            sessions: [],
            selectedFileIds: [],
            selectedFiles: [],
            totalSelectedCount: 0,
            submittedSessionCount: 0,
          });
          return;
        }

        if (settingsErr) throw settingsErr;
        if (sessErr) throw sessErr;
        if (itemsErr) throw itemsErr;

        const fileMap = new Map<
          string,
          { filename: string; mimeType: string | null; sizeBytes: number | null }
        >();
        for (const f of fileRows ?? []) {
          fileMap.set(String(f.id), {
            filename: String(f.original_filename || f.display_name || 'file'),
            mimeType: typeof f.mime_type === 'string' ? f.mime_type : null,
            sizeBytes: typeof f.file_size_bytes === 'number' ? f.file_size_bytes : null,
          });
        }

        const sessionMetaMap = new Map<
          string,
          {
            id: string;
            shareSource: 'guest_token' | 'slug';
            clientLabel: string | null;
            status: 'in_progress' | 'submitted';
            submittedAt: string | null;
            updatedAt: string;
          }
        >();

        const sessionItemsMap = new Map<
          string,
          { fileIds: string[]; notesByFileId: Record<string, string> }
        >();

        for (const s of sessionRows ?? []) {
          const sid = String(s.id);
          sessionMetaMap.set(sid, {
            id: sid,
            shareSource: s.share_source === 'guest_token' ? 'guest_token' : 'slug',
            clientLabel: (s.client_label as string | null) ?? null,
            status: s.status === 'submitted' ? 'submitted' : 'in_progress',
            submittedAt: (s.submitted_at as string | null) ?? null,
            updatedAt: String(s.updated_at),
          });
          sessionItemsMap.set(sid, { fileIds: [], notesByFileId: {} });
        }

        const perFileMap = new Map<
          string,
          Array<{
            sessionId: string;
            clientLabel: string | null;
            shareSource: 'guest_token' | 'slug';
            status: 'in_progress' | 'submitted';
            note: string | null;
            selectedAt: string;
          }>
        >();

        for (const item of itemRows ?? []) {
          const fid = String(item.file_id);
          const sid = String(item.session_id);
          const meta = sessionMetaMap.get(sid);
          if (!meta || !fileMap.has(fid)) continue;

          const note = typeof item.note === 'string' && item.note.trim() ? item.note : null;
          const bucket = sessionItemsMap.get(sid);
          if (bucket) {
            if (!bucket.fileIds.includes(fid)) bucket.fileIds.push(fid);
            if (note) bucket.notesByFileId[fid] = note;
          }

          const arr = perFileMap.get(fid) ?? [];
          arr.push({
            sessionId: sid,
            clientLabel: meta.clientLabel,
            shareSource: meta.shareSource,
            status: meta.status,
            note,
            selectedAt: String(item.selected_at),
          });
          perFileMap.set(fid, arr);
        }

        const sessions = Array.from(sessionMetaMap.values()).map((meta) => {
          const bucket = sessionItemsMap.get(meta.id) ?? { fileIds: [], notesByFileId: {} };
          return {
            ...meta,
            selectedCount: bucket.fileIds.length,
            selectedFileIds: bucket.fileIds,
            notesByFileId: bucket.notesByFileId,
          };
        });

        const selectedFileIds = Array.from(perFileMap.keys());
        const selectedFiles = selectedFileIds
          .map((fid) => {
            const fMeta = fileMap.get(fid)!;
            const sessList = perFileMap.get(fid) ?? [];
            return {
              fileId: fid,
              filename: fMeta.filename,
              mimeType: fMeta.mimeType,
              sizeBytes: fMeta.sizeBytes,
              selectedCount: sessList.length,
              sessions: sessList,
            };
          })
          .sort((a, b) => a.filename.localeCompare(b.filename));

        res.json({
          settings: {
            projectId,
            selectionEnabled: settingsRow ? Boolean(settingsRow.selection_enabled) : true,
            maxSelects:
              settingsRow && typeof settingsRow.max_selects === 'number'
                ? settingsRow.max_selects
                : null,
            allowNotes: settingsRow ? Boolean(settingsRow.allow_notes) : true,
            updatedAt: (settingsRow?.updated_at as string | null) ?? null,
          },
          sessions,
          selectedFileIds,
          selectedFiles,
          totalSelectedCount: selectedFileIds.length,
          submittedSessionCount: sessions.filter((s) => s.status === 'submitted').length,
        });
      } catch {
        res.status(500).json({ error: 'Failed to load project proofing summary.' });
      }
    }
  );

  router.put(
    '/projects/:projectId/proofing/settings',
    requireSupabaseUser,
    async (req: ProofingAuthRequest, res: Response) => {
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

      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access || !access.canManageProject) {
        res.status(403).json({ error: 'You do not have permission to update proofing settings.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const selectionEnabled =
        typeof body.selectionEnabled === 'boolean' ? body.selectionEnabled : true;
      const allowNotes = typeof body.allowNotes === 'boolean' ? body.allowNotes : true;
      let maxSelects: number | null = null;
      if (body.maxSelects !== null && body.maxSelects !== undefined && body.maxSelects !== '') {
        const parsed = Number(body.maxSelects);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) {
          res.status(400).json({ error: 'Selection limit must be a whole number between 1 and 10,000.' });
          return;
        }
        maxSelects = parsed;
      }

      const nowIso = new Date().toISOString();
      const { data, error } = await client
        .from('project_selection_settings')
        .upsert(
          {
            project_id: projectId,
            workspace_id: String(access.workspace.id),
            selection_enabled: selectionEnabled,
            max_selects: maxSelects,
            allow_notes: allowNotes,
            updated_by: req.authUser.id,
            updated_at: nowIso,
          },
          { onConflict: 'project_id' }
        )
        .select('project_id, selection_enabled, max_selects, allow_notes, updated_at')
        .single();

      if (error) {
        if (isMissingTableError(error)) {
          res.status(503).json({
            error: 'Client proofing requires running migration 0013_client_proofing_selects.sql in Supabase.',
            migrationRequired: true,
          });
          return;
        }
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        projectId: String(data.project_id),
        selectionEnabled: Boolean(data.selection_enabled),
        maxSelects: typeof data.max_selects === 'number' ? data.max_selects : null,
        allowNotes: Boolean(data.allow_notes),
        updatedAt: (data.updated_at as string | null) ?? nowIso,
      });
    }
  );

  router.post(
    '/projects/:projectId/proofing/sessions/:sessionId/reopen',
    requireSupabaseUser,
    async (req: ProofingAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const sessionId = String(req.params.sessionId || '').trim();
      if (!UUID_RE.test(projectId) || !UUID_RE.test(sessionId)) {
        res.status(400).json({ error: 'Invalid project or session ID.' });
        return;
      }

      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access || !access.canManageProject) {
        res.status(403).json({ error: 'You do not have permission to reopen client selections.' });
        return;
      }

      const { data: updated, error } = await client
        .from('client_selection_sessions')
        .update({
          status: 'in_progress',
          submitted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', sessionId)
        .eq('project_id', projectId)
        .select('id, status, submitted_at, updated_at')
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          res.status(503).json({
            error: 'Client proofing requires running migration 0013_client_proofing_selects.sql in Supabase.',
            migrationRequired: true,
          });
          return;
        }
        res.status(500).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Selection session not found.' });
        return;
      }

      void logWorkspaceActivity(client, {
        workspaceId: String(access.workspace.id),
        projectId,
        actorUserId: req.authUser.id,
        actorName: req.authUser.email || 'Team member',
        actionType: 'client_selection_reopened',
        summary: 'Reopened a submitted client selection for editing.',
        metadata: { sessionId },
      });

      res.json({
        id: String(updated.id),
        status: 'in_progress',
        submittedAt: null,
        updatedAt: String(updated.updated_at),
      });
    }
  );

  router.post(
    '/projects/:projectId/proofing/zip',
    requireSupabaseUser,
    async (req: ProofingAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      const admin = getSupabaseAdmin();
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Storage is not configured.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const requestedIds = Array.isArray(req.body?.fileIds)
        ? req.body.fileIds.filter((id: unknown): id is string => typeof id === 'string' && UUID_RE.test(id))
        : [];
      const sessionId =
        typeof req.body?.sessionId === 'string' && UUID_RE.test(req.body.sessionId)
          ? req.body.sessionId
          : null;

      let targetFileIds = Array.from(new Set<string>(requestedIds));
      if (targetFileIds.length === 0) {
        let query = client
          .from('client_selection_items')
          .select('file_id')
          .eq('project_id', projectId);
        if (sessionId) {
          query = query.eq('session_id', sessionId);
        }
        const { data: items, error: itemErr } = await query;
        if (itemErr) {
          res.status(isMissingTableError(itemErr) ? 503 : 500).json({
            error: isMissingTableError(itemErr)
              ? 'Client proofing requires running migration 0013_client_proofing_selects.sql in Supabase.'
              : itemErr.message,
          });
          return;
        }
        targetFileIds = Array.from(new Set((items ?? []).map((i) => String(i.file_id))));
      }

      if (targetFileIds.length === 0) {
        res.status(400).json({ error: 'No selected deliverables found to archive.' });
        return;
      }

      const { data: files, error: fileErr } = await client
        .from('project_files')
        .select('id, original_filename, storage_key, file_size_bytes, version_number')
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null)
        .in('id', targetFileIds);

      if (fileErr) {
        res.status(500).json({ error: fileErr.message });
        return;
      }

      const entries = (files ?? []).map((f) => ({
        fileId: String(f.id),
        versionNumber: Number(f.version_number || 1),
        fileVersionId: null,
        storageKey: String(f.storage_key),
        originalFilename: String(f.original_filename || 'deliverable'),
        fileSizeBytes: Number(f.file_size_bytes || 0),
      }));

      if (entries.length === 0) {
        res.status(404).json({ error: 'Selected files are unavailable in storage.' });
        return;
      }
      if (entries.length > MAX_ZIP_FILE_COUNT) {
        res.status(400).json({ error: `Select up to ${MAX_ZIP_FILE_COUNT} files per ZIP archive.` });
        return;
      }
      const totalBytes = entries.reduce((sum, e) => sum + e.fileSizeBytes, 0);
      if (totalBytes > MAX_ZIP_TOTAL_BYTES) {
        res.status(400).json({ error: 'Selected archive exceeds maximum single ZIP size limit.' });
        return;
      }

      const projectTitle = String(access.project.title || 'project')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);

      await streamAuthorizedZipArchive(admin ?? client, res, {
        archiveBaseName: `${projectTitle || 'project'}-client-selects`,
        entries,
      });
    }
  );

  return router;
}
