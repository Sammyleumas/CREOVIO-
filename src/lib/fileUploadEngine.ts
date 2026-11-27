import { createSHA256 } from 'hash-wasm';
import * as tus from 'tus-js-client';
import { getSupabaseClient } from './supabase';
import type { UploadQueueItem } from '../types/database';
import {
  abortUploadSession,
  completeUploadSession,
  getUploadSession,
  initFileVersionUpload,
  initProjectUpload,
  updateUploadSessionStatus,
} from './storageApi';

const HASH_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB streaming hash slices
export const TUS_THRESHOLD_BYTES = 6 * 1024 * 1024; // 6 MB Supabase Storage threshold
export const TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB TUS chunks
const MAX_STANDARD_RETRIES = 3;
export const DEFAULT_UPLOAD_CONCURRENCY = 3;

export async function readMagicBytesHex(file: File, byteCount = 64): Promise<string> {
  const slice = file.slice(0, Math.min(file.size, byteCount));
  const buffer = await slice.arrayBuffer();
  const view = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function computeFileSha256Streaming(
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const hasher = await createSHA256();
  hasher.init();

  const total = file.size;
  if (total === 0) {
    onProgress?.(1);
    return hasher.digest('hex');
  }

  let offset = 0;
  while (offset < total) {
    if (signal?.aborted) {
      throw new DOMException('Hashing aborted by user', 'AbortError');
    }
    const end = Math.min(offset + HASH_CHUNK_BYTES, total);
    const buffer = await file.slice(offset, end).arrayBuffer();
    hasher.update(new Uint8Array(buffer));
    offset = end;
    onProgress?.(Math.min(1, offset / total));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return hasher.digest('hex');
}

function getResumeStorageKey(params: {
  workspaceId: string;
  projectId: string;
  filename: string;
  size: number;
  sha256: string;
  targetFileIdForVersion?: string | null;
}): string {
  const suffix = params.targetFileIdForVersion ? `_ver_${params.targetFileIdForVersion}` : '';
  return `creovio_supa_upload_${params.workspaceId}_${params.projectId}_${params.filename}_${params.size}_${params.sha256}${suffix}`;
}

function readStoredSessionId(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { sessionId?: string; expiresAt?: string };
    if (!parsed.sessionId || !parsed.expiresAt) return null;
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.sessionId;
  } catch {
    return null;
  }
}

function writeStoredSessionId(key: string, sessionId: string, expiresAt: string): void {
  try {
    localStorage.setItem(key, JSON.stringify({ sessionId, expiresAt }));
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredSessionId(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

async function withRetries<T>(
  fn: () => Promise<T>,
  signal: AbortSignal,
  maxRetries = MAX_STANDARD_RETRIES
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt < maxRetries) {
    if (signal.aborted) {
      throw new DOMException('Upload aborted', 'AbortError');
    }
    try {
      return await fn();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastError = err;
      attempt += 1;
      if (attempt >= maxRetries) break;
      await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** (attempt - 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Upload failed after retries.');
}

function executeTusUpload(params: {
  file: File;
  endpoint: string;
  bucketName: string;
  storageKey: string;
  mimeType: string;
  accessToken: string;
  chunkSizeBytes: number;
  existingTusUrl?: string | null;
  signal: AbortSignal;
  onProgress: (bytesUploaded: number, bytesTotal: number) => void;
  onUploadUrlReady: (url: string, offsetBytes: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    if (params.signal.aborted) {
      reject(new DOMException('Upload aborted', 'AbortError'));
      return;
    }

    let settled = false;
    let lastReportedOffset = 0;

    const upload = new tus.Upload(params.file, {
      endpoint: params.endpoint,
      retryDelays: [0, 1500, 3000, 6000],
      headers: {
        authorization: `Bearer ${params.accessToken}`,
        'x-upsert': 'false',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: params.chunkSizeBytes || TUS_CHUNK_SIZE_BYTES,
      metadata: {
        bucketName: params.bucketName,
        objectName: params.storageKey,
        contentType: params.mimeType,
        cacheControl: '3600',
      },
      onError: (err) => {
        if (settled) return;
        settled = true;
        params.signal.removeEventListener('abort', handleAbort);
        reject(new Error(err.message || 'TUS resumable upload failed.'));
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        params.onProgress(bytesUploaded, bytesTotal);
        if (upload.url && bytesUploaded - lastReportedOffset >= params.chunkSizeBytes) {
          lastReportedOffset = bytesUploaded;
          params.onUploadUrlReady(upload.url, bytesUploaded);
        }
      },
      onSuccess: () => {
        if (settled) return;
        settled = true;
        params.signal.removeEventListener('abort', handleAbort);
        resolve();
      },
    });

    if (params.existingTusUrl) {
      upload.url = params.existingTusUrl;
    }

    const handleAbort = () => {
      void upload.abort(false).finally(() => {
        if (settled) return;
        settled = true;
        reject(new DOMException('Upload aborted', 'AbortError'));
      });
    };

    params.signal.addEventListener('abort', handleAbort, { once: true });

    void upload
      .findPreviousUploads()
      .then((previousUploads) => {
        if (params.signal.aborted || settled) return;
        if (previousUploads.length > 0 && !upload.url) {
          upload.resumeFromPreviousUpload(previousUploads[0]);
        }
        upload.start();
      })
      .catch(() => {
        if (!params.signal.aborted && !settled) {
          upload.start();
        }
      });
  });
}

export interface UploadExecutionCallbacks {
  accessToken: string;
  onUpdate: (localId: string, patch: Partial<UploadQueueItem>) => void;
  onCompleted: (localId: string) => void;
  abortController: AbortController;
}

export async function executeQueuedFileUpload(
  item: UploadQueueItem,
  callbacks: UploadExecutionCallbacks
): Promise<void> {
  const { accessToken, onUpdate, onCompleted, abortController } = callbacks;
  const { signal } = abortController;

  let resumeKey: string | null = null;
  let activeSessionId: string | null = item.sessionId;

  try {
    // 1. Streaming SHA-256 + Magic Bytes Inspection
    let sha256 = item.sha256;
    if (!sha256) {
      onUpdate(item.localId, { status: 'hashing', hashProgress: 0, errorMessage: null });
      sha256 = await computeFileSha256Streaming(
        item.file,
        (fraction) => {
          onUpdate(item.localId, { hashProgress: Math.round(fraction * 100) });
        },
        signal
      );
      onUpdate(item.localId, { sha256, hashProgress: 100 });
    }

    const magicBytesHex = await readMagicBytesHex(item.file, 64);

    resumeKey = getResumeStorageKey({
      workspaceId: item.workspaceId,
      projectId: item.projectId,
      filename: item.file.name,
      size: item.file.size,
      sha256,
      targetFileIdForVersion: item.targetFileIdForVersion,
    });

    // 2. Recover an existing resumable TUS session if interrupted/paused
    const candidateSessionId = activeSessionId || readStoredSessionId(resumeKey);
    if (candidateSessionId) {
      const check = await getUploadSession(accessToken, candidateSessionId);
      const sess = check.data?.session;
      const tusEndpoint = check.data?.tus_endpoint;
      if (
        sess &&
        sess.upload_mode === 'tus_resumable' &&
        tusEndpoint &&
        ['preparing', 'uploading', 'paused'].includes(sess.upload_status) &&
        Number(sess.expected_file_size) === item.file.size &&
        sess.expected_checksum.toLowerCase() === sha256.toLowerCase()
      ) {
        activeSessionId = sess.id;
        await updateUploadSessionStatus(accessToken, sess.id, { uploadStatus: 'uploading' });

        const chunkBytes = Number(sess.chunk_size_bytes) || TUS_CHUNK_SIZE_BYTES;
        const totalChunks = Number(sess.total_chunks) || 1;

        onUpdate(item.localId, {
          status: 'uploading',
          uploadMode: 'tus_resumable',
          sessionId: sess.id,
          fileId: sess.file_id,
          totalParts: totalChunks,
          completedPartsCount: Math.floor(Number(sess.tus_offset_bytes || 0) / chunkBytes),
          bytesUploaded: Number(sess.tus_offset_bytes || 0),
          uploadProgress: Math.min(
            99,
            Math.round((Number(sess.tus_offset_bytes || 0) / item.file.size) * 100)
          ),
          resumedFromSession: true,
        });

        await executeTusUpload({
          file: item.file,
          endpoint: tusEndpoint,
          bucketName: sess.bucket_name,
          storageKey: sess.storage_key,
          mimeType: sess.mime_type,
          accessToken,
          chunkSizeBytes: chunkBytes,
          existingTusUrl: sess.tus_upload_url,
          signal,
          onProgress: (bytesUploaded, bytesTotal) => {
            onUpdate(item.localId, {
              bytesUploaded,
              completedPartsCount: Math.min(totalChunks, Math.floor(bytesUploaded / chunkBytes)),
              uploadProgress: Math.min(99, Math.round((bytesUploaded / bytesTotal) * 100)),
            });
          },
          onUploadUrlReady: (url, offsetBytes) => {
            void updateUploadSessionStatus(accessToken, sess.id, {
              tusUploadUrl: url,
              tusOffsetBytes: offsetBytes,
            });
          },
        });

        onUpdate(item.localId, {
          status: 'verifying',
          uploadProgress: 99,
          completedPartsCount: totalChunks,
          bytesUploaded: item.file.size,
        });

        const completedRes = await completeUploadSession(accessToken, sess.id);
        if (completedRes.error || !completedRes.data) {
          throw new Error(completedRes.error || 'Server SHA-256 verification failed.');
        }

        clearStoredSessionId(resumeKey);
        onUpdate(item.localId, {
          status: 'completed',
          uploadProgress: 100,
          bytesUploaded: item.file.size,
        });
        onCompleted(item.localId);
        return;
      }
      clearStoredSessionId(resumeKey);
    }

    // 3. Initialize a fresh upload session on backend
    onUpdate(item.localId, { status: 'preparing' });
    const initPayload = {
      filename: item.file.name,
      mimeType: item.file.type || 'application/octet-stream',
      fileSizeBytes: item.file.size,
      sha256Checksum: sha256,
      magicBytesHex,
      folderId: item.folderId,
    };

    const initRes = item.targetFileIdForVersion
      ? await initFileVersionUpload(accessToken, item.targetFileIdForVersion, initPayload)
      : await initProjectUpload(accessToken, item.projectId, initPayload);

    if (initRes.error || !initRes.data) {
      throw new Error(initRes.error || 'Could not initialize upload session.');
    }

    const sess = initRes.data.session;
    activeSessionId = sess.id;

    if (sess.upload_mode === 'tus_resumable') {
      if (!sess.tus_endpoint) {
        throw new Error('Server did not provide a Supabase Storage TUS endpoint.');
      }
      writeStoredSessionId(resumeKey, sess.id, sess.expires_at);
      const chunkBytes = sess.chunk_size_bytes || TUS_CHUNK_SIZE_BYTES;

      onUpdate(item.localId, {
        status: 'uploading',
        uploadMode: 'tus_resumable',
        sessionId: sess.id,
        fileId: sess.file_id,
        totalParts: sess.total_chunks,
        completedPartsCount: 0,
        bytesUploaded: 0,
        uploadProgress: 0,
      });

      await executeTusUpload({
        file: item.file,
        endpoint: sess.tus_endpoint,
        bucketName: sess.bucket_name,
        storageKey: sess.storage_key,
        mimeType: sess.mime_type,
        accessToken,
        chunkSizeBytes: chunkBytes,
        signal,
        onProgress: (bytesUploaded, bytesTotal) => {
          onUpdate(item.localId, {
            bytesUploaded,
            completedPartsCount: Math.min(sess.total_chunks, Math.floor(bytesUploaded / chunkBytes)),
            uploadProgress: Math.min(99, Math.round((bytesUploaded / bytesTotal) * 100)),
          });
        },
        onUploadUrlReady: (url, offsetBytes) => {
          void updateUploadSessionStatus(accessToken, sess.id, {
            tusUploadUrl: url,
            tusOffsetBytes: offsetBytes,
          });
        },
      });
    } else {
      const client = getSupabaseClient();
      if (!sess.signed_upload_token || !client) {
        throw new Error('Supabase Storage signed upload token or browser client is unavailable.');
      }
      const uploadToken = sess.signed_upload_token;

      onUpdate(item.localId, {
        status: 'uploading',
        uploadMode: 'standard_signed',
        sessionId: sess.id,
        fileId: sess.file_id,
        totalParts: 1,
        completedPartsCount: 0,
        uploadProgress: 20,
      });

      await withRetries(async () => {
        const { error: uploadErr } = await client.storage
          .from(sess.bucket_name)
          .uploadToSignedUrl(sess.storage_key, uploadToken, item.file, {
            contentType: sess.mime_type,
            upsert: false,
          });

        if (uploadErr) {
          throw new Error(uploadErr.message || 'Signed upload to Supabase Storage failed.');
        }
      }, signal);

      onUpdate(item.localId, {
        uploadProgress: 95,
        completedPartsCount: 1,
        bytesUploaded: item.file.size,
      });
    }

    onUpdate(item.localId, {
      status: 'verifying',
      uploadProgress: 99,
      completedPartsCount: sess.total_chunks,
      bytesUploaded: item.file.size,
    });

    const completedRes = await completeUploadSession(accessToken, sess.id);
    if (completedRes.error || !completedRes.data) {
      throw new Error(completedRes.error || 'Server SHA-256 verification failed.');
    }

    clearStoredSessionId(resumeKey);
    onUpdate(item.localId, {
      status: 'completed',
      uploadProgress: 100,
      bytesUploaded: item.file.size,
    });
    onCompleted(item.localId);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    const message = err instanceof Error ? err.message : 'Upload failed unexpectedly.';
    onUpdate(item.localId, {
      status: 'failed',
      errorMessage: message,
    });
  }
}

export async function cancelQueuedUpload(
  accessToken: string,
  item: UploadQueueItem
): Promise<void> {
  if (item.sessionId) {
    await abortUploadSession(accessToken, item.sessionId);
  }
  if (item.sha256) {
    clearStoredSessionId(
      getResumeStorageKey({
        workspaceId: item.workspaceId,
        projectId: item.projectId,
        filename: item.file.name,
        size: item.file.size,
        sha256: item.sha256,
        targetFileIdForVersion: item.targetFileIdForVersion,
      })
    );
  }
}

export function createInitialQueueItem(params: {
  file: File;
  projectId: string;
  workspaceId: string;
  folderId: string | null;
  targetFileIdForVersion?: string | null;
}): UploadQueueItem {
  const isTus = params.file.size > TUS_THRESHOLD_BYTES;
  return {
    localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    file: params.file,
    folderId: params.folderId,
    targetFileIdForVersion: params.targetFileIdForVersion ?? null,
    status: 'preparing',
    uploadMode: isTus ? 'tus_resumable' : 'standard_signed',
    sessionId: null,
    fileId: null,
    sha256: null,
    hashProgress: 0,
    uploadProgress: 0,
    bytesUploaded: 0,
    totalBytes: params.file.size,
    completedPartsCount: 0,
    totalParts: isTus ? Math.ceil(params.file.size / TUS_CHUNK_SIZE_BYTES) : 1,
    resumedFromSession: false,
    errorMessage: null,
  };
}
