import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MAX_SINGLE_FILE_BYTES } from './fileSecurity.ts';

export const SUPABASE_STORAGE_BUCKET =
  process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'creovio-files';

export function getConfiguredSupabaseUrl(): string {
  return (
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    ''
  );
}

export function getConfiguredSupabasePublishableKey(): string {
  return (
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    ''
  );
}

export function getConfiguredSupabaseServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
}

export function isSupabaseAdminConfigured(): boolean {
  const url = getConfiguredSupabaseUrl();
  const serviceKey = getConfiguredSupabaseServiceRoleKey();
  if (!url || !serviceKey) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSupabaseStorageConfigured(): boolean {
  const url = getConfiguredSupabaseUrl();
  const key = getConfiguredSupabaseServiceRoleKey() || getConfiguredSupabasePublishableKey();
  if (!url || !key) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSupabaseTusEndpoint(): string | null {
  const url = getConfiguredSupabaseUrl();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return `${url.replace(/\/+$/, '')}/storage/v1/upload/resumable`;
  } catch {
    return null;
  }
}

let bucketVerified = false;

export async function ensurePrivateStorageBucket(
  client: SupabaseClient,
  isServiceRole = true
): Promise<void> {
  if (!isServiceRole || bucketVerified) return;

  const { data: existing, error: getErr } = await client.storage.getBucket(SUPABASE_STORAGE_BUCKET);
  if (!getErr && existing) {
    if (existing.public) {
      await client.storage.updateBucket(SUPABASE_STORAGE_BUCKET, {
        public: false,
        fileSizeLimit: MAX_SINGLE_FILE_BYTES,
      });
    }
    bucketVerified = true;
    return;
  }

  const { error: createErr } = await client.storage.createBucket(SUPABASE_STORAGE_BUCKET, {
    public: false,
    fileSizeLimit: MAX_SINGLE_FILE_BYTES,
  });

  if (createErr && !createErr.message.toLowerCase().includes('already exists')) {
    throw new Error(
      `Failed to ensure private bucket "${SUPABASE_STORAGE_BUCKET}": ${createErr.message}`
    );
  }

  bucketVerified = true;
}

export async function createSignedStandardUpload(
  client: SupabaseClient,
  storagePath: string,
  isServiceRole = true
): Promise<{ signedUrl: string; token: string; path: string }> {
  await ensurePrivateStorageBucket(client, isServiceRole);
  const { data, error } = await client.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: false });

  if (error || !data) {
    throw new Error(error?.message || 'Supabase Storage did not return a signed upload URL.');
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
  };
}

export async function headStorageObject(
  client: SupabaseClient,
  storagePath: string
): Promise<{ exists: boolean; contentLength: number; mimeType: string }> {
  const infoApi = client.storage.from(SUPABASE_STORAGE_BUCKET) as unknown as {
    info?: (path: string) => Promise<{
      data: { size?: number; contentType?: string; metadata?: Record<string, unknown> } | null;
      error: { message: string } | null;
    }>;
  };

  if (typeof infoApi.info === 'function') {
    const { data, error } = await infoApi.info(storagePath);
    if (!error && data) {
      const sizeFromMeta =
        typeof data.size === 'number'
          ? data.size
          : Number((data.metadata as Record<string, unknown> | undefined)?.size ?? 0);
      const mime =
        typeof data.contentType === 'string'
          ? data.contentType
          : String(
              (data.metadata as Record<string, unknown> | undefined)?.mimetype ||
                'application/octet-stream'
            );
      return {
        exists: true,
        contentLength: sizeFromMeta,
        mimeType: mime,
      };
    }
  }

  const slashIdx = storagePath.lastIndexOf('/');
  const folder = slashIdx >= 0 ? storagePath.slice(0, slashIdx) : '';
  const filename = slashIdx >= 0 ? storagePath.slice(slashIdx + 1) : storagePath;

  const { data: listData, error: listErr } = await client.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .list(folder, { search: filename, limit: 20 });

  if (listErr || !listData) {
    return { exists: false, contentLength: 0, mimeType: '' };
  }

  const match = listData.find((entry) => entry.name === filename);
  if (!match) {
    return { exists: false, contentLength: 0, mimeType: '' };
  }

  const meta = (match.metadata ?? {}) as Record<string, unknown>;
  return {
    exists: true,
    contentLength: Number(meta.size ?? 0),
    mimeType: String(meta.mimetype || 'application/octet-stream'),
  };
}

export async function verifyStorageObjectSha256(
  client: SupabaseClient,
  storagePath: string
): Promise<{ sha256: string; byteLength: number }> {
  const { data: blob, error } = await client.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .download(storagePath);

  if (error || !blob) {
    throw new Error(
      error?.message ||
        'Unable to stream object from Supabase Storage for SHA-256 verification.'
    );
  }

  const hash = createHash('sha256');
  let byteLength = 0;

  if (typeof blob.stream === 'function') {
    const reader = blob.stream().getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        hash.update(value);
        byteLength += value.byteLength;
      }
    }
  } else {
    const buf = new Uint8Array(await blob.arrayBuffer());
    hash.update(buf);
    byteLength = buf.byteLength;
  }

  return {
    sha256: hash.digest('hex'),
    byteLength,
  };
}

export async function createSignedDownloadUrl(
  client: SupabaseClient,
  params: {
    storagePath: string;
    originalFilename: string;
    forceAttachment: boolean;
    expiresInSeconds?: number;
  }
): Promise<{ url: string; expiresAt: string }> {
  const ttl = params.expiresInSeconds ?? 300;
  const options = params.forceAttachment ? { download: params.originalFilename } : undefined;
  const { data, error } = await client.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .createSignedUrl(params.storagePath, ttl, options);

  if (error || !data?.signedUrl) {
    throw new Error(
      error?.message || 'Could not generate signed Supabase Storage download URL.'
    );
  }

  return {
    url: data.signedUrl,
    expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
  };
}

export async function deleteStorageObject(
  client: SupabaseClient,
  storagePath: string
): Promise<void> {
  if (!storagePath) return;
  await client.storage.from(SUPABASE_STORAGE_BUCKET).remove([storagePath]);
}
