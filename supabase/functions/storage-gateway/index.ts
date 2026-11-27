// CREOVIO — Phase 3 Supabase Edge Function: Storage Gateway
// Handles upload initialization, workspace/project authorization, SHA-256 verification, and signed download URLs
// Bucket: private "creovio-files"

import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET_NAME = Deno.env.get('SUPABASE_STORAGE_BUCKET') || 'creovio-files';
const TUS_THRESHOLD_BYTES = 6 * 1024 * 1024;
const TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[0-9a-f]{64}$/i;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function computeBlobSha256Hex(blob: Blob): Promise<{ sha256: string; byteLength: number }> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return { sha256: hex, byteLength: buf.byteLength };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase Edge Function environment variables are missing.' }, 503);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Bearer token.' }, 401);
  }
  const token = authHeader.slice('Bearer '.length).trim();

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userRes, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !userRes.user) {
    return jsonResponse({ error: 'Invalid or expired session token.' }, 401);
  }
  const userId = userRes.user.id;

  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';

  if (req.method === 'POST' && action === 'upload-init') {
    const body = await req.json();
    const { projectId, filename, mimeType, fileSizeBytes, sha256Checksum } = body ?? {};
    if (typeof projectId !== 'string' || !UUID_RE.test(projectId)) {
      return jsonResponse({ error: 'Invalid projectId.' }, 400);
    }
    if (typeof filename !== 'string' || !filename.trim()) {
      return jsonResponse({ error: 'Filename required.' }, 400);
    }
    if (typeof sha256Checksum !== 'string' || !SHA256_RE.test(sha256Checksum)) {
      return jsonResponse({ error: 'Valid 64-char SHA-256 checksum required.' }, 400);
    }

    const { data: project } = await admin
      .from('projects')
      .select('id, workspace_id')
      .eq('id', projectId)
      .maybeSingle();
    if (!project) return jsonResponse({ error: 'Project not found.' }, 404);

    const { data: canManage } = await admin.rpc('can_manage_workspace_files', {
      target_workspace_id: project.workspace_id,
    });

    // Fallback explicit check with service role client
    const { data: ws } = await admin
      .from('workspaces')
      .select('owner_id')
      .eq('id', project.workspace_id)
      .maybeSingle();
    const { data: member } = await admin
      .from('workspace_members')
      .select('role, status')
      .eq('workspace_id', project.workspace_id)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    const authorized =
      Boolean(canManage) ||
      ws?.owner_id === userId ||
      (member && ['owner', 'admin', 'editor'].includes(member.role));
    if (!authorized) {
      return jsonResponse({ error: 'Forbidden.' }, 403);
    }

    const fileId = crypto.randomUUID();
    const cleanTail = filename.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'original';
    const storageKey = `workspaces/${project.workspace_id}/projects/${project.id}/originals/${fileId}/v1/${crypto.randomUUID().slice(0, 12)}_${cleanTail}`;
    const sizeNum = Number(fileSizeBytes);
    const isTus = sizeNum > TUS_THRESHOLD_BYTES;

    if (isTus) {
      return jsonResponse({
        fileId,
        bucketName: BUCKET_NAME,
        storageKey,
        uploadMode: 'tus_resumable',
        tusEndpoint: `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/upload/resumable`,
        chunkSizeBytes: TUS_CHUNK_SIZE_BYTES,
        mimeType: mimeType || 'application/octet-stream',
      });
    }

    const { data: signed, error: signErr } = await admin.storage
      .from(BUCKET_NAME)
      .createSignedUploadUrl(storageKey, { upsert: false });

    if (signErr || !signed) {
      return jsonResponse({ error: signErr?.message || 'Could not create signed upload URL.' }, 502);
    }

    return jsonResponse({
      fileId,
      bucketName: BUCKET_NAME,
      storageKey,
      uploadMode: 'standard_signed',
      signedUrl: signed.signedUrl,
      token: signed.token,
    });
  }

  if (req.method === 'POST' && action === 'verify-integrity') {
    const { fileId } = await req.json();
    if (typeof fileId !== 'string' || !UUID_RE.test(fileId)) {
      return jsonResponse({ error: 'Invalid fileId.' }, 400);
    }

    const { data: file } = await admin
      .from('project_files')
      .select('id, workspace_id, storage_key, sha256_checksum, file_size_bytes')
      .eq('id', fileId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!file || !file.storage_key) {
      return jsonResponse({ error: 'File not found.' }, 404);
    }

    const { data: blob, error: dlErr } = await admin.storage
      .from(BUCKET_NAME)
      .download(file.storage_key);
    if (dlErr || !blob) {
      return jsonResponse({ error: dlErr?.message || 'Download for SHA-256 verification failed.' }, 502);
    }

    const verified = await computeBlobSha256Hex(blob);
    const matches =
      verified.sha256 === String(file.sha256_checksum).toLowerCase() &&
      verified.byteLength === Number(file.file_size_bytes);

    return jsonResponse({
      verified: matches,
      expectedSha256: file.sha256_checksum,
      actualSha256: verified.sha256,
      actualBytes: verified.byteLength,
    });
  }

  if (req.method === 'GET' && action === 'download-url') {
    const fileId = url.searchParams.get('fileId') || '';
    if (!UUID_RE.test(fileId)) {
      return jsonResponse({ error: 'Invalid fileId.' }, 400);
    }

    const { data: file } = await admin
      .from('project_files')
      .select('id, workspace_id, project_id, storage_key, original_filename, storage_status')
      .eq('id', fileId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!file || !file.storage_key || file.storage_status !== 'stored') {
      return jsonResponse({ error: 'Stored original file not found.' }, 404);
    }

    const { data: ws } = await admin
      .from('workspaces')
      .select('owner_id')
      .eq('id', file.workspace_id)
      .maybeSingle();
    const { data: member } = await admin
      .from('workspace_members')
      .select('id')
      .eq('workspace_id', file.workspace_id)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    if (ws?.owner_id !== userId && !member) {
      return jsonResponse({ error: 'Forbidden.' }, 403);
    }

    const { data: signed, error: signErr } = await admin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(file.storage_key, 300, { download: file.original_filename });

    if (signErr || !signed?.signedUrl) {
      return jsonResponse({ error: signErr?.message || 'Failed to sign download URL.' }, 502);
    }

    return jsonResponse({
      url: signed.signedUrl,
      originalFilename: file.original_filename,
      expiresInSeconds: 300,
    });
  }

  return jsonResponse({ error: 'Unknown Edge Function action.' }, 400);
});
