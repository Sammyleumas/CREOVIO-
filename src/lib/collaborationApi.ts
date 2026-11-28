import { getSupabaseClient } from './supabase';
import { computeFileSha256Streaming, readMagicBytesHex } from './fileUploadEngine';
import type {
  ApprovalHistoryRecord,
  ApprovalRequestRecord,
  CollaborationActivityRecord,
  CollaborationDeliverableOption,
  CollaborationFileVersionRecord,
  CreatorNotificationRecord,
  FileCommentRecord,
  ImageAnnotationRecord,
  ImageAnnotationReplyRecord,
  Phase6RevisionRecord,
  Phase6RevisionStatus,
  ProjectCollaborationSummary,
  ProjectMessageRecord,
  RevisionPriority,
  VideoCommentRecord,
} from '../types/collaboration';

async function collabFetch<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<{ data?: T; error?: string; status: number }> {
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
          `Request failed (${res.status})`,
      };
    }
    return { status: res.status, data: json as T };
  } catch (err) {
    return {
      status: 0,
      error: err instanceof Error ? err.message : 'Network error.',
    };
  }
}

export async function fetchCreatorNotifications(accessToken: string) {
  return collabFetch<{
    notifications: CreatorNotificationRecord[];
    unreadCount: number;
  }>('/api/collab/notifications', accessToken);
}

export async function markCreatorNotificationRead(accessToken: string, notificationId: string) {
  return collabFetch<{ ok: boolean }>(
    `/api/collab/notifications/${notificationId}/read`,
    accessToken,
    { method: 'PATCH' }
  );
}

export async function markAllCreatorNotificationsRead(accessToken: string) {
  return collabFetch<{ ok: boolean }>('/api/collab/notifications/read-all', accessToken, {
    method: 'POST',
  });
}

export async function fetchCollaborationSummary(accessToken: string, projectId: string) {
  return collabFetch<{ summary: ProjectCollaborationSummary }>(
    `/api/collab/projects/${projectId}/summary`,
    accessToken
  );
}

export async function fetchCollaborationDeliverables(accessToken: string, projectId: string) {
  return collabFetch<{ deliverables: CollaborationDeliverableOption[] }>(
    `/api/collab/projects/${projectId}/deliverables`,
    accessToken
  );
}

export async function fetchProjectMessages(
  accessToken: string,
  projectId: string,
  params?: { before?: string | null; limit?: number }
) {
  const qs = new URLSearchParams();
  if (params?.before) qs.set('before', params.before);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return collabFetch<{
    messages: ProjectMessageRecord[];
    hasMore: boolean;
    nextCursor: string | null;
  }>(`/api/collab/projects/${projectId}/messages${suffix}`, accessToken);
}

export async function sendProjectMessage(
  accessToken: string,
  projectId: string,
  payload: {
    messageContent: string;
    attachmentFileId?: string | null;
    clientNonce?: string;
  }
) {
  return collabFetch<{ message: ProjectMessageRecord; deduplicated?: boolean }>(
    `/api/collab/projects/${projectId}/messages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function markProjectMessagesRead(
  accessToken: string,
  projectId: string,
  messageIds?: string[]
) {
  return collabFetch<{ markedCount: number }>(
    `/api/collab/projects/${projectId}/messages/read`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ messageIds }),
    }
  );
}

export async function uploadCollaborationAttachment(
  accessToken: string,
  projectId: string,
  file: File,
  purpose: 'message' | 'revision' = 'message'
): Promise<{
  file?: {
    id: string;
    original_filename: string;
    mime_type: string;
    file_size_bytes: number;
  };
  error?: string;
}> {
  const [sha256Checksum, magicBytesHex] = await Promise.all([
    computeFileSha256Streaming(file),
    readMagicBytesHex(file, 64),
  ]);

  const initRes = await collabFetch<{
    fileId: string;
    storageKey: string;
    signedUrl: string;
    token: string;
    mimeType: string;
  }>(`/api/collab/projects/${projectId}/attachments/init`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: file.size,
      sha256Checksum,
      magicBytesHex,
      purpose,
    }),
  });

  if (initRes.error || !initRes.data) {
    return { error: initRes.error || 'Could not initialize attachment upload.' };
  }

  const supabase = getSupabaseClient();
  if (supabase && initRes.data.token) {
    const { error: upErr } = await supabase.storage
      .from('creovio-files')
      .uploadToSignedUrl(initRes.data.storageKey, initRes.data.token, file, {
        contentType: initRes.data.mimeType,
      });
    if (upErr) {
      return { error: upErr.message };
    }
  } else {
    const putRes = await fetch(initRes.data.signedUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': initRes.data.mimeType,
        'x-upsert': 'false',
      },
      body: file,
    });
    if (!putRes.ok) {
      return { error: `Attachment upload failed (${putRes.status}).` };
    }
  }

  const completeRes = await collabFetch<{
    file: {
      id: string;
      original_filename: string;
      mime_type: string;
      file_size_bytes: number;
    };
  }>(`/api/collab/projects/${projectId}/attachments/complete`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ fileId: initRes.data.fileId }),
  });

  if (completeRes.error || !completeRes.data) {
    return { error: completeRes.error || 'Attachment integrity check failed.' };
  }
  return { file: completeRes.data.file };
}

export async function getCollaborationAttachmentUrl(
  accessToken: string,
  projectId: string,
  fileId: string,
  mode: 'preview' | 'download' = 'preview'
) {
  return collabFetch<{
    url: string;
    expiresAt: string;
    previewable: boolean;
    mimeType: string;
    originalFilename: string;
  }>(
    `/api/collab/projects/${projectId}/attachments/${fileId}/url?mode=${mode}`,
    accessToken
  );
}

export async function fetchFileComments(
  accessToken: string,
  projectId: string,
  fileId: string,
  scope: 'root' | 'version' = 'root'
) {
  return collabFetch<{
    comments: FileCommentRecord[];
    currentFileVersion: number;
  }>(`/api/collab/projects/${projectId}/files/${fileId}/comments?scope=${scope}`, accessToken);
}

export async function createFileComment(
  accessToken: string,
  projectId: string,
  fileId: string,
  payload: { commentContent: string; parentCommentId?: string | null }
) {
  return collabFetch<{ comment: FileCommentRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/comments`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateFileComment(
  accessToken: string,
  projectId: string,
  fileId: string,
  commentId: string,
  payload: { commentContent?: string; commentStatus?: 'open' | 'resolved' }
) {
  return collabFetch<{ comment: FileCommentRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/comments/${commentId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteFileComment(
  accessToken: string,
  projectId: string,
  fileId: string,
  commentId: string
) {
  return collabFetch<{ deleted: boolean }>(
    `/api/collab/projects/${projectId}/files/${fileId}/comments/${commentId}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function fetchImageAnnotations(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return collabFetch<{
    annotations: ImageAnnotationRecord[];
    currentFileVersion: number;
  }>(`/api/collab/projects/${projectId}/files/${fileId}/annotations`, accessToken);
}

export async function createImageAnnotation(
  accessToken: string,
  projectId: string,
  fileId: string,
  payload: {
    coordinateX: number;
    coordinateY: number;
    annotationContent: string;
  }
) {
  return collabFetch<{ annotation: ImageAnnotationRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/annotations`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function replyToImageAnnotation(
  accessToken: string,
  projectId: string,
  fileId: string,
  annotationId: string,
  replyContent: string
) {
  return collabFetch<{ reply: ImageAnnotationReplyRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/annotations/${annotationId}/replies`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ replyContent }),
    }
  );
}

export async function updateImageAnnotation(
  accessToken: string,
  projectId: string,
  fileId: string,
  annotationId: string,
  payload: { annotationStatus?: 'open' | 'resolved'; annotationContent?: string }
) {
  return collabFetch<{ annotation: ImageAnnotationRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/annotations/${annotationId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchVideoComments(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return collabFetch<{
    comments: VideoCommentRecord[];
    currentFileVersion: number;
  }>(`/api/collab/projects/${projectId}/files/${fileId}/video-comments`, accessToken);
}

export async function createVideoComment(
  accessToken: string,
  projectId: string,
  fileId: string,
  payload: {
    timestampSeconds: number;
    commentContent: string;
    parentCommentId?: string | null;
  }
) {
  return collabFetch<{ comment: VideoCommentRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/video-comments`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateVideoComment(
  accessToken: string,
  projectId: string,
  fileId: string,
  commentId: string,
  payload: { commentStatus?: 'open' | 'resolved'; commentContent?: string }
) {
  return collabFetch<{ comment: VideoCommentRecord }>(
    `/api/collab/projects/${projectId}/files/${fileId}/video-comments/${commentId}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export interface RevisionPolicySummary {
  baseRevisionLimit: number;
  additionalRevisionRoundsGranted: number;
  totalRevisionLimit: number;
  revisionsUsed: number;
  revisionsRemaining: number;
  requireRevisionAcknowledgment: boolean;
  allowAdditionalRevisions: boolean;
}

export async function fetchProjectRevisions(accessToken: string, projectId: string) {
  return collabFetch<{
    revisions: Phase6RevisionRecord[];
    policy: RevisionPolicySummary;
  }>(`/api/collab/projects/${projectId}/revisions`, accessToken);
}

export async function createRevisionRequest(
  accessToken: string,
  projectId: string,
  payload: {
    title: string;
    description: string;
    priority: RevisionPriority;
    relatedFileId?: string | null;
    attachmentFileId?: string | null;
    referenceAnnotationId?: string | null;
    referenceVideoCommentId?: string | null;
  }
) {
  return collabFetch<{ revision: Phase6RevisionRecord }>(
    `/api/collab/projects/${projectId}/revisions`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateRevisionPolicySettings(
  accessToken: string,
  projectId: string,
  payload: {
    revisionLimit?: number;
    requireRevisionAcknowledgment?: boolean;
    allowAdditionalRevisions?: boolean;
    additionalRevisionRoundsGranted?: number;
  }
) {
  return collabFetch<{ project: Record<string, unknown> }>(
    `/api/collab/projects/${projectId}/revision-settings`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function transitionRevisionStatus(
  accessToken: string,
  projectId: string,
  revisionId: string,
  payload: {
    status: Phase6RevisionStatus;
    explanation?: string;
    assignedTo?: string | null;
    relatedFileId?: string | null;
  }
) {
  return collabFetch<{ revision: Phase6RevisionRecord }>(
    `/api/collab/projects/${projectId}/revisions/${revisionId}/status`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchFileVersionLineage(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return collabFetch<{
    versions: CollaborationFileVersionRecord[];
    supportsImageComparison: boolean;
  }>(`/api/collab/projects/${projectId}/files/${fileId}/versions`, accessToken);
}

export async function restoreFileVersionAsLatest(
  accessToken: string,
  projectId: string,
  fileId: string,
  versionFileId: string
) {
  return collabFetch<{ restoredFile: Record<string, unknown> }>(
    `/api/collab/projects/${projectId}/files/${fileId}/versions/${versionFileId}/restore`,
    accessToken,
    { method: 'POST' }
  );
}

export async function fetchProjectApprovals(accessToken: string, projectId: string) {
  return collabFetch<{
    approvals: ApprovalRequestRecord[];
    history: Array<ApprovalHistoryRecord & { file_name?: string }>;
  }>(`/api/collab/projects/${projectId}/approvals`, accessToken);
}

export async function submitDeliverableForApproval(
  accessToken: string,
  projectId: string,
  payload: { fileId: string; submissionComment?: string }
) {
  return collabFetch<{ approval: ApprovalRequestRecord }>(
    `/api/collab/projects/${projectId}/approvals`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function decideDeliverableApproval(
  accessToken: string,
  projectId: string,
  approvalId: string,
  payload: { decision: 'approved' | 'changes_requested'; decisionComment?: string }
) {
  return collabFetch<{ approval: ApprovalRequestRecord }>(
    `/api/collab/projects/${projectId}/approvals/${approvalId}/decide`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function withdrawDeliverableApproval(
  accessToken: string,
  projectId: string,
  approvalId: string
) {
  return collabFetch<{ approval: ApprovalRequestRecord }>(
    `/api/collab/projects/${projectId}/approvals/${approvalId}/withdraw`,
    accessToken,
    { method: 'POST' }
  );
}

export async function fetchProjectActivityTimeline(
  accessToken: string,
  projectId: string,
  category: 'all' | 'messages' | 'feedback' | 'revisions' | 'approvals' | 'files' = 'all'
) {
  return collabFetch<{ activity: CollaborationActivityRecord[] }>(
    `/api/collab/projects/${projectId}/activity?category=${category}`,
    accessToken
  );
}

export function formatPlaybackTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
