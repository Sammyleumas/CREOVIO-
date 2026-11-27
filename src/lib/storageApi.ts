import type {
  CreativeFileCategory,
  FileDerivativeRecord,
  FileFolderRecord,
  FileUploadSessionRecord,
  ProjectFileRecord,
  StorageUsageSummary,
  UploadMode,
} from '../types/database';

export interface ProjectFilesResponse {
  files: ProjectFileRecord[];
  folders: FileFolderRecord[];
  derivatives: FileDerivativeRecord[];
  storageUsage: StorageUsageSummary;
  canManage: boolean;
  role: string;
  storageConfigured: boolean;
  bucketName: string;
}

export interface InitUploadPayload {
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  magicBytesHex?: string;
  folderId?: string | null;
  description?: string;
}

export interface InitUploadResponse {
  session: {
    id: string;
    file_id: string;
    upload_mode: UploadMode;
    bucket_name: string;
    storage_key: string;
    chunk_size_bytes: number;
    total_chunks: number;
    expected_file_size: number;
    expected_checksum: string;
    mime_type: string;
    file_category: CreativeFileCategory;
    version_number: number;
    expires_at: string;
    signed_upload_url: string | null;
    signed_upload_token: string | null;
    tus_endpoint: string | null;
  };
}

export interface FileDetailResponse {
  file: ProjectFileRecord;
  versions: ProjectFileRecord[];
  derivatives: FileDerivativeRecord[];
  downloadCount: number;
  canManage: boolean;
}

export interface SignedDownloadResponse {
  url: string;
  expiresAt: string;
  originalFilename: string;
  fileSizeBytes: number;
  sha256Checksum: string;
}

export interface SignedPreviewResponse {
  previewable: boolean;
  source?: string;
  url?: string;
  expiresAt?: string;
  mimeType?: string;
  reason?: string;
}

export interface VerifyIntegrityResponse {
  verified: boolean;
  expectedSha256: string;
  actualSha256: string;
  expectedBytes: number;
  actualBytes: number;
  verifiedAt: string;
}

async function storageFetch<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<{ data?: T; error?: string; status: number; code?: string }> {
  try {
    const res = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(options.headers || {}),
      },
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        status: res.status,
        error:
          (typeof json.error === 'string' && json.error) ||
          `Storage request failed (${res.status}).`,
        code: typeof json.code === 'string' ? json.code : undefined,
      };
    }
    return { status: res.status, data: json as unknown as T };
  } catch (err) {
    return {
      status: 0,
      error: err instanceof Error ? err.message : 'Network error communicating with storage API.',
    };
  }
}

export function fetchProjectFiles(accessToken: string, projectId: string) {
  return storageFetch<ProjectFilesResponse>(`/api/projects/${projectId}/files`, accessToken);
}

export function createProjectFolder(
  accessToken: string,
  projectId: string,
  folderName: string,
  parentFolderId: string | null = null
) {
  return storageFetch<{ folder: FileFolderRecord }>(
    `/api/projects/${projectId}/folders`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ folderName, parentFolderId }),
    }
  );
}

export function renameProjectFolder(
  accessToken: string,
  projectId: string,
  folderId: string,
  folderName: string
) {
  return storageFetch<{ folder: FileFolderRecord }>(
    `/api/projects/${projectId}/folders/${folderId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ folderName }),
    }
  );
}

export function deleteProjectFolder(accessToken: string, projectId: string, folderId: string) {
  return storageFetch<{ deleted: boolean; id: string }>(
    `/api/projects/${projectId}/folders/${folderId}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export function initProjectUpload(
  accessToken: string,
  projectId: string,
  payload: InitUploadPayload
) {
  return storageFetch<InitUploadResponse>(
    `/api/projects/${projectId}/uploads/init`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function initFileVersionUpload(
  accessToken: string,
  fileId: string,
  payload: InitUploadPayload
) {
  return storageFetch<InitUploadResponse>(`/api/files/${fileId}/versions`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getUploadSession(accessToken: string, sessionId: string) {
  return storageFetch<{ session: FileUploadSessionRecord; tus_endpoint: string | null }>(
    `/api/uploads/sessions/${sessionId}`,
    accessToken
  );
}

export function updateUploadSessionStatus(
  accessToken: string,
  sessionId: string,
  payload: {
    uploadStatus?: 'uploading' | 'paused';
    tusUploadUrl?: string;
    tusOffsetBytes?: number;
  }
) {
  return storageFetch<{ session: FileUploadSessionRecord }>(
    `/api/uploads/sessions/${sessionId}/status`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export function completeUploadSession(accessToken: string, sessionId: string) {
  return storageFetch<{
    file: ProjectFileRecord;
    verified: boolean;
    sha256: string;
    storageUsage: StorageUsageSummary;
  }>(`/api/uploads/sessions/${sessionId}/complete`, accessToken, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function abortUploadSession(accessToken: string, sessionId: string) {
  return storageFetch<{ cancelled: boolean; storageUsage: StorageUsageSummary }>(
    `/api/uploads/sessions/${sessionId}/abort`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export function fetchFileDetail(accessToken: string, fileId: string) {
  return storageFetch<FileDetailResponse>(`/api/files/${fileId}`, accessToken);
}

export function updateFileMetadata(
  accessToken: string,
  fileId: string,
  payload: { displayName?: string; description?: string | null; folderId?: string | null }
) {
  return storageFetch<{ file: ProjectFileRecord }>(`/api/files/${fileId}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function fetchSignedDownloadUrl(accessToken: string, fileId: string) {
  return storageFetch<SignedDownloadResponse>(`/api/files/${fileId}/download-url`, accessToken);
}

export function fetchSignedPreviewUrl(accessToken: string, fileId: string) {
  return storageFetch<SignedPreviewResponse>(`/api/files/${fileId}/preview-url`, accessToken);
}

export function verifyFileIntegrity(accessToken: string, fileId: string) {
  return storageFetch<VerifyIntegrityResponse>(
    `/api/files/${fileId}/verify-integrity`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export function deleteProjectFile(accessToken: string, fileId: string) {
  return storageFetch<{ deleted: boolean; id: string; storageUsage: StorageUsageSummary }>(
    `/api/files/${fileId}`,
    accessToken,
    { method: 'DELETE' }
  );
}
