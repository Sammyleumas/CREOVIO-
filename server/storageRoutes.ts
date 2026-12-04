import { randomUUID } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildOriginalStorageKey,
  hashIpAddress,
  validateUploadCandidate,
} from './fileSecurity.ts';
import {
  createSignedDownloadUrl,
  createSignedStandardUpload,
  deleteStorageObject,
  ensurePrivateStorageBucket,
  getSupabaseTusEndpoint,
  headStorageObject,
  isSupabaseAdminConfigured,
  isSupabaseStorageConfigured,
  SUPABASE_STORAGE_BUCKET,
  verifyStorageObjectSha256,
} from './supabaseStorage.ts';
import { resolveProjectTeamAccess, type EffectiveWorkspaceRole } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export const TUS_THRESHOLD_BYTES = 6 * 1024 * 1024; // 6 MB (Supabase Storage official TUS threshold)
export const TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB per TUS chunk
const UPLOAD_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB fallback

export interface StorageAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface StorageRouterDeps {
  getSupabaseForRequest: (req: StorageAuthRequest) => SupabaseClient | null;
  requireSupabaseUser: (
    req: StorageAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

interface WorkspaceAccessContext {
  workspaceId: string;
  ownerId: string;
  studioName: string;
  role: EffectiveWorkspaceRole;
  canManage: boolean;
  quotaBytes: number;
}

function getSafeUserAgent(req: Request): string {
  return String(req.headers['user-agent'] || 'unknown')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .slice(0, 180);
}

function sanitizeTusUploadUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 1000);
    }
  } catch {
    return null;
  }
  return null;
}

async function resolveActorName(
  admin: SupabaseClient,
  userId: string,
  fallbackEmail: string
): Promise<string> {
  const { data } = await admin
    .from('profiles')
    .select('full_name')
    .eq('id', userId)
    .maybeSingle();
  return (typeof data?.full_name === 'string' && data.full_name.trim()) || fallbackEmail || 'Creator';
}

async function resolveWorkspaceAccessForProject(
  admin: SupabaseClient,
  projectId: string,
  userId: string
): Promise<{
  project: Record<string, unknown>;
  access: WorkspaceAccessContext;
} | null> {
  const teamAccess = await resolveProjectTeamAccess(admin, projectId, userId);
  if (!teamAccess) return null;

  const { data: subscription } = await admin
    .from('subscriptions')
    .select('storage_limit_bytes')
    .eq('workspace_id', teamAccess.workspaceId)
    .maybeSingle();

  const subLimit = Number(subscription?.storage_limit_bytes ?? 0);
  const wsLimit = Number(teamAccess.workspace.storage_quota_bytes ?? 0);
  const quotaBytes =
    subLimit > 0 ? subLimit : wsLimit > 0 ? wsLimit : DEFAULT_QUOTA_BYTES;

  return {
    project: teamAccess.project,
    access: {
      workspaceId: teamAccess.workspaceId,
      ownerId: String(teamAccess.workspace.owner_id),
      studioName: String(teamAccess.workspace.studio_name || 'Workspace'),
      role: teamAccess.effectiveRole,
      canManage: teamAccess.canEdit,
      quotaBytes,
      isSuspended: Boolean(teamAccess.workspace.is_suspended),
    } as WorkspaceAccessContext & { isSuspended?: boolean },
  };
}

export async function reconcileWorkspaceStorageUsage(
  admin: SupabaseClient,
  workspaceId: string
): Promise<{
  originals_bytes: number;
  previews_bytes: number;
  attachments_bytes: number;
  reserved_bytes: number;
  total_bytes: number;
  file_count: number;
}> {
  const [{ data: files }, { data: derivatives }, { data: activeSessions }] = await Promise.all([
    admin
      .from('project_files')
      .select('file_size_bytes, is_original')
      .eq('workspace_id', workspaceId)
      .eq('storage_status', 'stored')
      .is('deleted_at', null),
    admin
      .from('file_derivatives')
      .select('file_size_bytes')
      .eq('workspace_id', workspaceId)
      .eq('processing_status', 'ready'),
    admin
      .from('file_upload_sessions')
      .select('reserved_bytes')
      .eq('workspace_id', workspaceId)
      .in('upload_status', ['preparing', 'uploading', 'paused', 'processing', 'verifying']),
  ]);

  let originalsBytes = 0;
  let attachmentsBytes = 0;
  let fileCount = 0;
  for (const f of files ?? []) {
    const size = Math.max(0, Number(f.file_size_bytes ?? 0));
    if (f.is_original !== false) {
      originalsBytes += size;
    } else {
      attachmentsBytes += size;
    }
    fileCount += 1;
  }

  let previewsBytes = 0;
  for (const d of derivatives ?? []) {
    previewsBytes += Math.max(0, Number(d.file_size_bytes ?? 0));
  }

  let reservedBytes = 0;
  for (const s of activeSessions ?? []) {
    reservedBytes += Math.max(0, Number(s.reserved_bytes ?? 0));
  }

  await admin.from('storage_usage').upsert(
    {
      workspace_id: workspaceId,
      originals_bytes: originalsBytes,
      previews_bytes: previewsBytes,
      attachments_bytes: attachmentsBytes,
      reserved_bytes: reservedBytes,
      file_count: fileCount,
    },
    { onConflict: 'workspace_id' }
  );

  return {
    originals_bytes: originalsBytes,
    previews_bytes: previewsBytes,
    attachments_bytes: attachmentsBytes,
    reserved_bytes: reservedBytes,
    total_bytes: originalsBytes + previewsBytes + attachmentsBytes,
    file_count: fileCount,
  };
}

async function expireStaleUploadSessions(admin: SupabaseClient, workspaceId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: stale } = await admin
    .from('file_upload_sessions')
    .select('id, storage_key, file_id')
    .eq('workspace_id', workspaceId)
    .in('upload_status', ['preparing', 'uploading', 'paused'])
    .lt('expires_at', nowIso);

  if (!stale || stale.length === 0) return;

  for (const session of stale) {
    await deleteStorageObject(admin, String(session.storage_key)).catch(() => undefined);

    await admin
      .from('file_upload_sessions')
      .update({
        upload_status: 'expired',
        reserved_bytes: 0,
        error_message: 'Upload session expired after 24 hours.',
      })
      .eq('id', session.id);

    if (session.file_id) {
      await admin
        .from('project_files')
        .update({ storage_status: 'failed' })
        .eq('id', session.file_id)
        .in('storage_status', ['pending', 'uploading']);
    }
  }
}

export function createStorageRouter({ getSupabaseForRequest, requireSupabaseUser }: StorageRouterDeps) {
  const router = Router();

  // Shared Upload Initializer for both fresh uploads and new immutable file versions
  async function handleInitUpload(params: {
    admin: SupabaseClient;
    userId: string;
    userEmail: string;
    projectId: string;
    body: Record<string, unknown>;
    existingTargetFile?: Record<string, unknown> | null;
    res: Response;
  }) {
    const { admin, userId, userEmail, projectId, body, existingTargetFile, res } = params;

    if (!isSupabaseStorageConfigured()) {
      res.status(503).json({
        error:
          'Supabase Storage credentials are not configured on this server. Add VITE_SUPABASE_URL and your Supabase key in Secrets.',
        code: 'STORAGE_NOT_CONFIGURED',
      });
      return;
    }

    const resolved = await resolveWorkspaceAccessForProject(admin, projectId, userId);
    if (!resolved) {
      res.status(404).json({ error: 'Project not found or access denied.' });
      return;
    }
    if (!resolved.access.canManage) {
      res.status(403).json({ error: 'Your workspace role (viewer) cannot upload files.' });
      return;
    }
    if ((resolved.access as WorkspaceAccessContext & { isSuspended?: boolean }).isSuspended) {
      res.status(403).json({ error: 'This workspace is currently suspended. Contact platform support.' });
      return;
    }

    const { filename, mimeType, fileSizeBytes, sha256Checksum, magicBytesHex, folderId, description } =
      body;

    if (typeof filename !== 'string' || !filename.trim()) {
      res.status(400).json({ error: 'Original filename is required.' });
      return;
    }

    if (typeof sha256Checksum !== 'string' || !SHA256_HEX_RE.test(sha256Checksum.trim())) {
      res.status(400).json({
        error: 'Valid 64-character SHA-256 checksum is required before upload.',
      });
      return;
    }

    const normalizedSha256 = sha256Checksum.trim().toLowerCase();
    const parsedSize = Number(fileSizeBytes);
    const validation = validateUploadCandidate({
      filename,
      mimeType: typeof mimeType === 'string' ? mimeType : '',
      fileSizeBytes: parsedSize,
      magicBytesHex: typeof magicBytesHex === 'string' ? magicBytesHex : undefined,
    });

    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const workspaceId = resolved.access.workspaceId;

    // Validate folder_id belongs to same workspace & project
    let safeFolderId: string | null =
      existingTargetFile && typeof existingTargetFile.folder_id === 'string'
        ? existingTargetFile.folder_id
        : null;
    if (folderId !== undefined) {
      if (folderId === null || folderId === '') {
        safeFolderId = null;
      } else if (typeof folderId === 'string' && UUID_RE.test(folderId)) {
        const { data: folderRow } = await admin
          .from('file_folders')
          .select('id')
          .eq('id', folderId)
          .eq('project_id', projectId)
          .eq('workspace_id', workspaceId)
          .maybeSingle();
        if (!folderRow) {
          res.status(400).json({ error: 'Target folder does not belong to this project.' });
          return;
        }
        safeFolderId = folderRow.id;
      } else {
        res.status(400).json({ error: 'Invalid folder ID.' });
        return;
      }
    }

    // Expire stale reservations first, then compute authoritative workspace storage consumption
    await expireStaleUploadSessions(admin, workspaceId);
    const usage = await reconcileWorkspaceStorageUsage(admin, workspaceId);
    const projectedBytes = usage.total_bytes + usage.reserved_bytes + parsedSize;

    if (projectedBytes > resolved.access.quotaBytes) {
      res.status(413).json({
        error: `Storage quota exceeded. Upload requires ${parsedSize} bytes, but workspace quota is ${resolved.access.quotaBytes} bytes (${usage.total_bytes} used, ${usage.reserved_bytes} reserved).`,
        code: 'QUOTA_EXCEEDED',
        quotaBytes: resolved.access.quotaBytes,
        usedBytes: usage.total_bytes,
        reservedBytes: usage.reserved_bytes,
      });
      return;
    }

    const fileId: string = randomUUID();
    let rootFileId: string = fileId;
    let parentFileId: string | null = null;
    let versionNumber = 1;

    if (existingTargetFile) {
      rootFileId = String(existingTargetFile.root_file_id || existingTargetFile.id);
      parentFileId = String(existingTargetFile.id);
      const { data: maxVersionRow } = await admin
        .from('project_files')
        .select('version_number')
        .eq('root_file_id', rootFileId)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();
      versionNumber =
        Number(maxVersionRow?.version_number ?? existingTargetFile.version_number ?? 1) + 1;
    }

    const storageKey = buildOriginalStorageKey({
      workspaceId,
      projectId,
      fileId,
      versionNumber,
      originalFilename: validation.originalFilename,
    });

    const isTus = parsedSize > TUS_THRESHOLD_BYTES;
    const uploadMode = isTus ? 'tus_resumable' : 'standard_signed';
    const totalChunks = isTus ? Math.ceil(parsedSize / TUS_CHUNK_SIZE_BYTES) : 1;
    const expiresAt = new Date(Date.now() + UPLOAD_SESSION_TTL_MS).toISOString();

    let signedUploadUrl: string | null = null;
    let signedUploadToken: string | null = null;
    let tusEndpoint: string | null = null;

    try {
      const hasServiceRole = isSupabaseAdminConfigured();
      await ensurePrivateStorageBucket(admin, hasServiceRole);
      if (isTus) {
        tusEndpoint = getSupabaseTusEndpoint();
        if (!tusEndpoint) {
          throw new Error('Could not resolve Supabase Storage TUS resumable endpoint.');
        }
      } else {
        const signed = await createSignedStandardUpload(admin, storageKey, hasServiceRole);
        signedUploadUrl = signed.signedUrl;
        signedUploadToken = signed.token;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to initialize Supabase Storage upload.';
      res.status(502).json({ error: msg });
      return;
    }

    const displayName =
      existingTargetFile &&
      typeof existingTargetFile.display_name === 'string' &&
      existingTargetFile.display_name
        ? existingTargetFile.display_name
        : validation.originalFilename;

    const { error: fileInsertErr } = await admin.from('project_files').insert({
      id: fileId,
      project_id: projectId,
      workspace_id: workspaceId,
      uploaded_by: userId,
      original_filename: validation.originalFilename,
      display_name: displayName,
      file_extension: validation.extension,
      mime_type: validation.mimeType,
      file_size_bytes: parsedSize,
      sha256_checksum: normalizedSha256,
      storage_key: storageKey,
      bucket_name: SUPABASE_STORAGE_BUCKET,
      file_category: validation.category,
      storage_status: 'uploading',
      is_original: true,
      parent_file_id: parentFileId,
      root_file_id: rootFileId,
      version_number: versionNumber,
      current_version: versionNumber,
      is_latest_version: false,
      description:
        typeof description === 'string' ? description.trim().slice(0, 1000) || null : null,
      folder_id: safeFolderId,
      checksum_verified: false,
      metadata_json: {
        isActiveUntrusted: validation.isActiveUntrusted,
        isSafePreviewable: validation.isSafePreviewable,
        uploaderEmail: userEmail,
      },
    });

    if (fileInsertErr) {
      res.status(500).json({ error: `Failed to register file metadata: ${fileInsertErr.message}` });
      return;
    }

    const { data: sessionRow, error: sessInsertErr } = await admin
      .from('file_upload_sessions')
      .insert({
        workspace_id: workspaceId,
        project_id: projectId,
        uploaded_by: userId,
        file_id: fileId,
        storage_key: storageKey,
        bucket_name: SUPABASE_STORAGE_BUCKET,
        original_filename: validation.originalFilename,
        mime_type: validation.mimeType,
        file_extension: validation.extension,
        file_category: validation.category,
        expected_file_size: parsedSize,
        reserved_bytes: parsedSize,
        expected_checksum: normalizedSha256,
        chunk_size_bytes: TUS_CHUNK_SIZE_BYTES,
        total_chunks: totalChunks,
        upload_mode: uploadMode,
        upload_status: 'uploading',
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (sessInsertErr || !sessionRow) {
      await admin.from('project_files').delete().eq('id', fileId);
      res.status(500).json({ error: `Failed to create upload session: ${sessInsertErr?.message}` });
      return;
    }

    await reconcileWorkspaceStorageUsage(admin, workspaceId);

    res.status(201).json({
      session: {
        id: sessionRow.id,
        file_id: fileId,
        upload_mode: uploadMode,
        bucket_name: SUPABASE_STORAGE_BUCKET,
        storage_key: storageKey,
        chunk_size_bytes: TUS_CHUNK_SIZE_BYTES,
        total_chunks: totalChunks,
        expected_file_size: parsedSize,
        expected_checksum: normalizedSha256,
        mime_type: validation.mimeType,
        file_category: validation.category,
        version_number: versionNumber,
        expires_at: expiresAt,
        signed_upload_url: signedUploadUrl,
        signed_upload_token: signedUploadToken,
        tus_endpoint: tusEndpoint,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Project Files & Folders Listing
  // ---------------------------------------------------------------------------
  router.get(
    '/projects/:projectId/files',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(admin, projectId, req.authUser.id);
      if (!resolved) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }

      const workspaceId = resolved.access.workspaceId;
      await expireStaleUploadSessions(admin, workspaceId);
      const storageUsage = await reconcileWorkspaceStorageUsage(admin, workspaceId);

      const [
        { data: files, error: filesErr },
        { data: folders, error: foldersErr },
        { data: derivatives },
      ] = await Promise.all([
        admin
          .from('project_files')
          .select('*')
          .eq('project_id', projectId)
          .eq('workspace_id', workspaceId)
          .is('deleted_at', null)
          .neq('storage_status', 'deleted')
          .order('created_at', { ascending: false }),
        admin
          .from('file_folders')
          .select('*')
          .eq('project_id', projectId)
          .eq('workspace_id', workspaceId)
          .order('folder_name', { ascending: true }),
        admin
          .from('file_derivatives')
          .select('*')
          .eq('project_id', projectId)
          .eq('workspace_id', workspaceId),
      ]);

      if (filesErr || foldersErr) {
        res.status(500).json({ error: filesErr?.message || foldersErr?.message });
        return;
      }

      res.json({
        files: files ?? [],
        folders: folders ?? [],
        derivatives: derivatives ?? [],
        storageUsage: {
          ...storageUsage,
          quota_bytes: resolved.access.quotaBytes,
        },
        canManage: resolved.access.canManage,
        role: resolved.access.role,
        storageConfigured: isSupabaseStorageConfigured(),
        bucketName: SUPABASE_STORAGE_BUCKET,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 2. Folder Management (Create / Rename / Delete)
  // ---------------------------------------------------------------------------
  router.post(
    '/projects/:projectId/folders',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(admin, projectId, req.authUser.id);
      if (!resolved) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!resolved.access.canManage) {
        res
          .status(403)
          .json({ error: 'Only workspace owners, admins, or editors can create folders.' });
        return;
      }

      const { folderName, parentFolderId } = req.body ?? {};
      if (
        typeof folderName !== 'string' ||
        folderName.trim().length < 1 ||
        folderName.trim().length > 100
      ) {
        res.status(400).json({ error: 'Folder name must be between 1 and 100 characters.' });
        return;
      }

      let safeParentId: string | null = null;
      if (typeof parentFolderId === 'string' && parentFolderId.trim()) {
        if (!UUID_RE.test(parentFolderId)) {
          res.status(400).json({ error: 'Invalid parent folder ID.' });
          return;
        }
        const { data: parentRow } = await admin
          .from('file_folders')
          .select('id')
          .eq('id', parentFolderId)
          .eq('project_id', projectId)
          .eq('workspace_id', resolved.access.workspaceId)
          .maybeSingle();
        if (!parentRow) {
          res.status(400).json({ error: 'Parent folder not found in this project.' });
          return;
        }
        safeParentId = parentRow.id;
      }

      const { data: folder, error } = await admin
        .from('file_folders')
        .insert({
          workspace_id: resolved.access.workspaceId,
          project_id: projectId,
          parent_folder_id: safeParentId,
          folder_name: folderName.trim(),
          created_by: req.authUser.id,
        })
        .select('*')
        .single();

      if (error) {
        const msg =
          error.code === '23505' ? 'A folder with that name already exists here.' : error.message;
        res.status(error.code === '23505' ? 409 : 500).json({ error: msg });
        return;
      }

      res.status(201).json({ folder });
    }
  );

  router.patch(
    '/projects/:projectId/folders/:folderId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const folderId = String(req.params.folderId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(folderId)) {
        res.status(400).json({ error: 'Invalid project or folder ID.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(admin, projectId, req.authUser.id);
      if (!resolved) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!resolved.access.canManage) {
        res.status(403).json({ error: 'Insufficient permissions to rename folder.' });
        return;
      }

      const { folderName } = req.body ?? {};
      if (
        typeof folderName !== 'string' ||
        folderName.trim().length < 1 ||
        folderName.trim().length > 100
      ) {
        res.status(400).json({ error: 'Folder name must be between 1 and 100 characters.' });
        return;
      }

      const { data: folder, error } = await admin
        .from('file_folders')
        .update({ folder_name: folderName.trim() })
        .eq('id', folderId)
        .eq('project_id', projectId)
        .eq('workspace_id', resolved.access.workspaceId)
        .select('*')
        .maybeSingle();

      if (error) {
        const msg =
          error.code === '23505' ? 'Another folder here already has that name.' : error.message;
        res.status(error.code === '23505' ? 409 : 500).json({ error: msg });
        return;
      }
      if (!folder) {
        res.status(404).json({ error: 'Folder not found.' });
        return;
      }
      res.json({ folder });
    }
  );

  router.delete(
    '/projects/:projectId/folders/:folderId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const folderId = String(req.params.folderId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(folderId)) {
        res.status(400).json({ error: 'Invalid project or folder ID.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(admin, projectId, req.authUser.id);
      if (!resolved) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      if (!resolved.access.canManage) {
        res.status(403).json({ error: 'Insufficient permissions to delete folder.' });
        return;
      }

      await admin
        .from('project_files')
        .update({ folder_id: null })
        .eq('folder_id', folderId)
        .eq('project_id', projectId);

      const { error } = await admin
        .from('file_folders')
        .delete()
        .eq('id', folderId)
        .eq('project_id', projectId)
        .eq('workspace_id', resolved.access.workspaceId);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ deleted: true, id: folderId });
    }
  );

  // ---------------------------------------------------------------------------
  // 3. Upload Initialization (Standard Signed + TUS Resumable + Immutable Version)
  // ---------------------------------------------------------------------------
  router.post(
    '/projects/:projectId/uploads/init',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      await handleInitUpload({
        admin,
        userId: req.authUser.id,
        userEmail: req.authUser.email,
        projectId,
        body: (req.body ?? {}) as Record<string, unknown>,
        res,
      });
    }
  );

  router.post(
    '/files/:fileId/versions',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: targetFile } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!targetFile) {
        res.status(404).json({ error: 'Original file not found.' });
        return;
      }

      await handleInitUpload({
        admin,
        userId: req.authUser.id,
        userEmail: req.authUser.email,
        projectId: String(targetFile.project_id),
        body: (req.body ?? {}) as Record<string, unknown>,
        existingTargetFile: targetFile as Record<string, unknown>,
        res,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 4. Upload Session Inspection, TUS Pause/Resume, Complete, Abort
  // ---------------------------------------------------------------------------
  router.get(
    '/uploads/sessions/:sessionId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '');
      if (!UUID_RE.test(sessionId)) {
        res.status(400).json({ error: 'Invalid upload session ID.' });
        return;
      }

      const { data: session } = await admin
        .from('file_upload_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (!session) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(session.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (session.uploaded_by !== req.authUser.id && resolved.access.ownerId !== req.authUser.id) {
        res.status(403).json({
          error: 'Only the upload initiator or workspace owner can inspect or resume this session.',
        });
        return;
      }

      if (new Date(session.expires_at).getTime() < Date.now()) {
        await expireStaleUploadSessions(admin, resolved.access.workspaceId);
        res.status(410).json({ error: 'Upload session has expired.' });
        return;
      }

      res.json({
        session,
        tus_endpoint: getSupabaseTusEndpoint(),
      });
    }
  );

  router.patch(
    '/uploads/sessions/:sessionId/status',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '');
      if (!UUID_RE.test(sessionId)) {
        res.status(400).json({ error: 'Invalid upload session ID.' });
        return;
      }

      const { data: session } = await admin
        .from('file_upload_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (!session) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }
      if (session.uploaded_by !== req.authUser.id) {
        res.status(403).json({ error: 'Only the upload initiator can update upload progress.' });
        return;
      }
      if (['completed', 'cancelled', 'expired'].includes(session.upload_status)) {
        res.status(409).json({ error: `Upload session is already ${session.upload_status}.` });
        return;
      }

      const updates: Record<string, unknown> = {};
      if (req.body?.uploadStatus === 'paused' || req.body?.uploadStatus === 'uploading') {
        updates.upload_status = req.body.uploadStatus;
      }
      if (req.body?.tusUploadUrl !== undefined) {
        const cleanUrl = sanitizeTusUploadUrl(req.body.tusUploadUrl);
        if (cleanUrl) updates.tus_upload_url = cleanUrl;
      }
      if (
        typeof req.body?.tusOffsetBytes === 'number' &&
        Number.isFinite(req.body.tusOffsetBytes) &&
        req.body.tusOffsetBytes >= 0
      ) {
        updates.tus_offset_bytes = Math.floor(req.body.tusOffsetBytes);
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'No valid status or TUS progress fields provided.' });
        return;
      }

      const { data: updated, error } = await admin
        .from('file_upload_sessions')
        .update(updates)
        .eq('id', sessionId)
        .select('*')
        .single();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ session: updated });
    }
  );

  router.post(
    '/uploads/sessions/:sessionId/complete',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured on the server.' });
        return;
      }

      const sessionId = String(req.params.sessionId || '');
      if (!UUID_RE.test(sessionId)) {
        res.status(400).json({ error: 'Invalid upload session ID.' });
        return;
      }

      const { data: session } = await admin
        .from('file_upload_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (!session) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }
      if (session.uploaded_by !== req.authUser.id) {
        res.status(403).json({ error: 'Only the upload initiator can complete this upload.' });
        return;
      }
      if (session.upload_status === 'completed' && session.file_id) {
        const { data: existingFile } = await admin
          .from('project_files')
          .select('*')
          .eq('id', session.file_id)
          .maybeSingle();
        res.json({ file: existingFile, verified: true });
        return;
      }
      if (['cancelled', 'expired'].includes(session.upload_status)) {
        res.status(409).json({ error: `Cannot complete a ${session.upload_status} upload.` });
        return;
      }

      await admin
        .from('file_upload_sessions')
        .update({ upload_status: 'verifying' })
        .eq('id', sessionId);

      const workspaceId = String(session.workspace_id);
      const projectId = String(session.project_id);

      try {
        const head = await headStorageObject(admin, String(session.storage_key));
        if (!head.exists) {
          throw new Error(
            `Uploaded object was not found in Supabase Storage bucket "${SUPABASE_STORAGE_BUCKET}".`
          );
        }

        const expectedSize = Number(session.expected_file_size);
        if (head.contentLength > 0 && head.contentLength !== expectedSize) {
          await deleteStorageObject(admin, String(session.storage_key)).catch(() => undefined);
          throw new Error(
            `Byte size verification failed: expected ${expectedSize} bytes, Supabase Storage reports ${head.contentLength} bytes.`
          );
        }

        // Stream full binary from Supabase Storage through SHA-256 verification
        const verification = await verifyStorageObjectSha256(admin, String(session.storage_key));
        if (
          verification.byteLength !== expectedSize ||
          verification.sha256.toLowerCase() !== String(session.expected_checksum).toLowerCase()
        ) {
          await deleteStorageObject(admin, String(session.storage_key)).catch(() => undefined);
          throw new Error(
            `Zero-loss integrity check failed (SHA-256 mismatch). Expected ${session.expected_checksum}, got ${verification.sha256}.`
          );
        }

        const nowIso = new Date().toISOString();

        if (session.file_id) {
          const { data: fileRow } = await admin
            .from('project_files')
            .select('id, root_file_id, version_number')
            .eq('id', session.file_id)
            .maybeSingle();

          if (fileRow?.root_file_id) {
            await admin
              .from('project_files')
              .update({ is_latest_version: false })
              .eq('root_file_id', fileRow.root_file_id)
              .neq('id', session.file_id);
          }

          const { data: completedFile, error: updateErr } = await admin
            .from('project_files')
            .update({
              storage_status: 'stored',
              is_latest_version: true,
              checksum_verified: true,
              checksum_verified_at: nowIso,
              sha256_checksum: verification.sha256,
              file_size_bytes: verification.byteLength,
            })
            .eq('id', session.file_id)
            .select('*')
            .single();

          if (updateErr || !completedFile) {
            throw new Error(updateErr?.message || 'Failed to finalize project_files metadata.');
          }

          await admin.from('file_versions').upsert(
            {
              file_id: completedFile.id,
              project_id: projectId,
              version_number: completedFile.version_number,
              r2_object_key: session.storage_key,
              original_filename: completedFile.original_filename,
              mime_type: completedFile.mime_type,
              file_size_bytes: verification.byteLength,
              sha256_checksum: verification.sha256,
              uploaded_by: req.authUser.id,
            },
            { onConflict: 'file_id,version_number' }
          );

          await admin
            .from('file_upload_sessions')
            .update({
              upload_status: 'completed',
              reserved_bytes: 0,
              tus_offset_bytes: verification.byteLength,
              error_message: null,
            })
            .eq('id', sessionId);

          const usage = await reconcileWorkspaceStorageUsage(admin, workspaceId);
          const actorName = await resolveActorName(admin, req.authUser.id, req.authUser.email);

          // Automatically make newly uploaded project deliverables visible & downloadable for clients unless explicitly hidden
          const { data: existingVisRow } = await admin
            .from('project_client_visible_files')
            .select('id')
            .eq('project_id', projectId)
            .eq('file_id', completedFile.id)
            .maybeSingle();

          if (!existingVisRow) {
            await admin
              .from('project_client_visible_files')
              .upsert(
                {
                  project_id: projectId,
                  workspace_id: workspaceId,
                  file_id: completedFile.id,
                  visibility_status: 'downloadable',
                  added_by: req.authUser.id,
                },
                { onConflict: 'project_id,file_id' }
              )
              .then(() => undefined, () => undefined);
          }

          // Ensure unconfigured projects have immediate download settings initialized
          const { data: existingSettings } = await admin
            .from('project_download_settings')
            .select('project_id')
            .eq('project_id', projectId)
            .maybeSingle();

          if (!existingSettings) {
            await admin
              .from('project_download_settings')
              .upsert(
                {
                  project_id: projectId,
                  workspace_id: workspaceId,
                  downloads_enabled: true,
                  default_permission_mode: 'always_available',
                  approval_required: false,
                  payment_required: false,
                  zip_download_enabled: true,
                  updated_by: req.authUser.id,
                },
                { onConflict: 'project_id' }
              )
              .then(() => undefined, () => undefined);
          }

          await admin.from('project_activity').insert({
            project_id: projectId,
            workspace_id: workspaceId,
            actor_user_id: req.authUser.id,
            actor_name: actorName,
            action_type: 'file_uploaded',
            summary: `Uploaded original deliverable "${completedFile.original_filename}" (v${completedFile.version_number}, SHA-256 verified)`,
          });

          res.json({
            file: completedFile,
            verified: true,
            sha256: verification.sha256,
            storageUsage: usage,
          });
          return;
        }

        throw new Error('Upload session is missing its associated file record.');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload completion failed.';
        await admin
          .from('file_upload_sessions')
          .update({
            upload_status: 'failed',
            reserved_bytes: 0,
            error_message: message,
          })
          .eq('id', sessionId);

        if (session.file_id) {
          await admin
            .from('project_files')
            .update({ storage_status: 'failed' })
            .eq('id', session.file_id);
        }

        await reconcileWorkspaceStorageUsage(admin, workspaceId);
        res.status(422).json({ error: message });
      }
    }
  );

  router.post(
    '/uploads/sessions/:sessionId/abort',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const sessionId = String(req.params.sessionId || '');
      if (!UUID_RE.test(sessionId)) {
        res.status(400).json({ error: 'Invalid upload session ID.' });
        return;
      }

      const { data: session } = await admin
        .from('file_upload_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (!session) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }
      if (session.uploaded_by !== req.authUser.id) {
        res.status(403).json({ error: 'Only the upload initiator can cancel this upload.' });
        return;
      }

      await deleteStorageObject(admin, String(session.storage_key)).catch(() => undefined);

      await admin
        .from('file_upload_sessions')
        .update({
          upload_status: 'cancelled',
          reserved_bytes: 0,
          error_message: 'Cancelled by user.',
        })
        .eq('id', sessionId);

      if (session.file_id) {
        await admin
          .from('project_files')
          .delete()
          .eq('id', session.file_id)
          .neq('storage_status', 'stored');
      }

      const usage = await reconcileWorkspaceStorageUsage(admin, String(session.workspace_id));
      res.json({ cancelled: true, storageUsage: usage });
    }
  );

  // ---------------------------------------------------------------------------
  // 5. File Metadata, Versions, Integrity Check, Signed Preview & Download, Delete
  // ---------------------------------------------------------------------------
  router.get(
    '/files/:fileId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const rootId = String(file.root_file_id || file.id);
      const [{ data: versions }, { data: derivatives }, { count: downloadCount }] = await Promise.all(
        [
          admin
            .from('project_files')
            .select('*')
            .eq('root_file_id', rootId)
            .is('deleted_at', null)
            .eq('storage_status', 'stored')
            .order('version_number', { ascending: false }),
          admin.from('file_derivatives').select('*').eq('original_file_id', fileId),
          admin
            .from('file_download_logs')
            .select('id', { count: 'exact', head: true })
            .eq('file_id', fileId),
        ]
      );

      res.json({
        file,
        versions: versions && versions.length > 0 ? versions : [file],
        derivatives: derivatives ?? [],
        downloadCount: downloadCount ?? 0,
        canManage: resolved.access.canManage,
      });
    }
  );

  router.patch(
    '/files/:fileId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!resolved.access.canManage) {
        res.status(403).json({ error: 'Insufficient permissions to edit file metadata.' });
        return;
      }

      const { displayName, description, folderId } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (displayName !== undefined) {
        if (
          typeof displayName !== 'string' ||
          displayName.trim().length < 1 ||
          displayName.trim().length > 180
        ) {
          res.status(400).json({ error: 'Display name must be between 1 and 180 characters.' });
          return;
        }
        updates.display_name = displayName.trim();
      }

      if (description !== undefined) {
        updates.description =
          typeof description === 'string' ? description.trim().slice(0, 1000) || null : null;
      }

      if (folderId !== undefined) {
        if (folderId === null || folderId === '') {
          updates.folder_id = null;
        } else if (typeof folderId === 'string' && UUID_RE.test(folderId)) {
          const { data: folderRow } = await admin
            .from('file_folders')
            .select('id')
            .eq('id', folderId)
            .eq('project_id', file.project_id)
            .eq('workspace_id', resolved.access.workspaceId)
            .maybeSingle();
          if (!folderRow) {
            res.status(400).json({ error: 'Target folder does not belong to this project.' });
            return;
          }
          updates.folder_id = folderRow.id;
        } else {
          res.status(400).json({ error: 'Invalid folder ID.' });
          return;
        }
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'No editable metadata fields provided.' });
        return;
      }

      const { data: updated, error } = await admin
        .from('project_files')
        .update(updates)
        .eq('id', fileId)
        .select('*')
        .single();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ file: updated });
    }
  );

  router.get(
    '/files/:fileId/download-url',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured on this server.' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (file.storage_status !== 'stored' || !file.storage_key) {
        res.status(409).json({ error: 'File upload has not finished verification yet.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const head = await headStorageObject(admin, String(file.storage_key));
      if (!head.exists) {
        res.status(404).json({
          error: `Original file object missing in Supabase Storage bucket "${SUPABASE_STORAGE_BUCKET}".`,
        });
        return;
      }

      try {
        const signed = await createSignedDownloadUrl(admin, {
          storagePath: String(file.storage_key),
          originalFilename: String(file.original_filename),
          forceAttachment: true,
          expiresInSeconds: 300,
        });

        await admin.from('file_download_logs').insert({
          file_id: file.id,
          project_id: file.project_id,
          workspace_id: file.workspace_id,
          user_id: req.authUser.id,
          download_type: 'original',
          ip_hash: hashIpAddress(req.ip),
          user_agent_summary: getSafeUserAgent(req),
        });

        res.json({
          url: signed.url,
          expiresAt: signed.expiresAt,
          originalFilename: file.original_filename,
          fileSizeBytes: file.file_size_bytes,
          sha256Checksum: file.sha256_checksum,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to generate signed download link.';
        res.status(502).json({ error: msg });
      }
    }
  );

  router.get(
    '/files/:fileId/preview-url',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured on this server.' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (file.storage_status !== 'stored' || !file.storage_key) {
        res.status(409).json({ error: 'File is not ready for preview.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      // Check for dedicated separate derivative asset first (never alters original binary)
      const { data: derivative } = await admin
        .from('file_derivatives')
        .select('*')
        .eq('original_file_id', fileId)
        .eq('processing_status', 'ready')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (derivative?.storage_key) {
        const signedDeriv = await createSignedDownloadUrl(admin, {
          storagePath: String(derivative.storage_key),
          originalFilename: `preview_${file.original_filename}`,
          forceAttachment: false,
          expiresInSeconds: 300,
        });
        res.json({
          previewable: true,
          source: 'derivative',
          url: signedDeriv.url,
          expiresAt: signedDeriv.expiresAt,
          mimeType: derivative.mime_type,
        });
        return;
      }

      const meta = (file.metadata_json ?? {}) as Record<string, unknown>;
      const ext = String(file.file_extension || '').toLowerCase();
      const isSafeBrowserPreview =
        meta.isActiveUntrusted !== true &&
        ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'm4v', 'pdf'].includes(ext);

      if (!isSafeBrowserPreview) {
        res.json({
          previewable: false,
          reason:
            meta.isActiveUntrusted === true
              ? 'SVG, HTML, CSS, JavaScript, JSON, and ZIP files are served strictly as attachment downloads for XSS protection.'
              : `No inline browser preview is available for .${ext.toUpperCase()} master deliverables. Download the original file safely.`,
        });
        return;
      }

      const signed = await createSignedDownloadUrl(admin, {
        storagePath: String(file.storage_key),
        originalFilename: String(file.original_filename),
        forceAttachment: false,
        expiresInSeconds: 300,
      });

      await admin.from('file_download_logs').insert({
        file_id: file.id,
        project_id: file.project_id,
        workspace_id: file.workspace_id,
        user_id: req.authUser.id,
        download_type: 'preview',
        ip_hash: hashIpAddress(req.ip),
        user_agent_summary: getSafeUserAgent(req),
      });

      res.json({
        previewable: true,
        source: 'original_readonly_signed_url',
        url: signed.url,
        expiresAt: signed.expiresAt,
        mimeType: file.mime_type,
      });
    }
  );

  router.post(
    '/files/:fileId/verify-integrity',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured on this server.' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'File or storage path not found.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      try {
        const result = await verifyStorageObjectSha256(admin, String(file.storage_key));
        const matches =
          result.sha256.toLowerCase() === String(file.sha256_checksum).toLowerCase() &&
          result.byteLength === Number(file.file_size_bytes);

        const verifiedAt = new Date().toISOString();
        await admin
          .from('project_files')
          .update({
            checksum_verified: matches,
            checksum_verified_at: verifiedAt,
          })
          .eq('id', fileId);

        res.json({
          verified: matches,
          expectedSha256: file.sha256_checksum,
          actualSha256: result.sha256,
          expectedBytes: Number(file.file_size_bytes),
          actualBytes: result.byteLength,
          verifiedAt,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Integrity verification failed.';
        res.status(502).json({ error: msg });
      }
    }
  );

  router.delete(
    '/files/:fileId',
    requireSupabaseUser,
    async (req: StorageAuthRequest, res: Response) => {
      const admin = getSupabaseForRequest(req);
      if (!admin || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }

      const { data: file } = await admin
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      const resolved = await resolveWorkspaceAccessForProject(
        admin,
        String(file.project_id),
        req.authUser.id
      );
      if (!resolved) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!resolved.access.canManage) {
        res.status(403).json({ error: 'Your workspace role cannot delete files.' });
        return;
      }

      const workspaceId = String(file.workspace_id);
      const projectId = String(file.project_id);
      const nowIso = new Date().toISOString();

      // Remove any separate derivative objects in Supabase Storage first
      const { data: derivs } = await admin
        .from('file_derivatives')
        .select('id, storage_key')
        .eq('original_file_id', fileId);

      for (const deriv of derivs ?? []) {
        if (deriv.storage_key && isSupabaseStorageConfigured()) {
          await deleteStorageObject(admin, String(deriv.storage_key)).catch(() => undefined);
        }
      }
      if (derivs && derivs.length > 0) {
        await admin.from('file_derivatives').delete().eq('original_file_id', fileId);
      }

      // Delete original object ONLY if no other non-deleted row references the same storage_key
      if (file.storage_key && isSupabaseStorageConfigured()) {
        const { count: refCount } = await admin
          .from('project_files')
          .select('id', { count: 'exact', head: true })
          .eq('storage_key', file.storage_key)
          .neq('id', fileId)
          .is('deleted_at', null);

        if ((refCount ?? 0) === 0) {
          await deleteStorageObject(admin, String(file.storage_key)).catch(() => undefined);
        }
      }

      const { error: delErr } = await admin
        .from('project_files')
        .update({
          storage_status: 'deleted',
          is_latest_version: false,
          deleted_at: nowIso,
        })
        .eq('id', fileId);

      if (delErr) {
        res.status(500).json({ error: delErr.message });
        return;
      }

      // Promote most recent remaining stored version if deleting the latest
      if (file.is_latest_version && file.root_file_id) {
        const { data: fallbackVersion } = await admin
          .from('project_files')
          .select('id')
          .eq('root_file_id', file.root_file_id)
          .is('deleted_at', null)
          .eq('storage_status', 'stored')
          .order('version_number', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (fallbackVersion?.id) {
          await admin
            .from('project_files')
            .update({ is_latest_version: true })
            .eq('id', fallbackVersion.id);
        }
      }

      const usage = await reconcileWorkspaceStorageUsage(admin, workspaceId);
      const actorName = await resolveActorName(admin, req.authUser.id, req.authUser.email);

      await admin.from('project_activity').insert({
        project_id: projectId,
        workspace_id: workspaceId,
        actor_user_id: req.authUser.id,
        actor_name: actorName,
        action_type: 'file_deleted',
        summary: `Deleted "${file.original_filename}" (v${file.version_number ?? 1})`,
      });

      res.json({ deleted: true, id: fileId, storageUsage: usage });
    }
  );

  return router;
}
