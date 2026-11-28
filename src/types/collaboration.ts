export type CollaborationActorRole = 'creator' | 'team_member' | 'client' | 'system';

export type ProjectMessageType =
  | 'text'
  | 'image'
  | 'pdf'
  | 'file'
  | 'system_notification'
  | 'revision_update'
  | 'approval_update';

export interface ProjectMessageRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_role: CollaborationActorRole;
  message_content: string;
  message_type: ProjectMessageType;
  attachment_file_id: string | null;
  attachment_filename: string | null;
  attachment_mime_type: string | null;
  attachment_size_bytes: number | null;
  client_nonce?: string | null;
  created_at: string;
  updated_at: string;
  read_by_user_ids?: string[];
  read_count?: number;
}

export interface FileCommentRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  file_id: string;
  root_file_id: string | null;
  file_version_id: string | null;
  version_number: number;
  author_id: string | null;
  author_name: string;
  author_role: 'creator' | 'team_member' | 'client';
  parent_comment_id: string | null;
  comment_content: string;
  comment_status: 'open' | 'resolved';
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ImageAnnotationReplyRecord {
  id: string;
  annotation_id: string;
  project_id: string;
  author_id: string | null;
  author_name: string;
  author_role: 'creator' | 'team_member' | 'client';
  reply_content: string;
  created_at: string;
  updated_at: string;
}

export interface ImageAnnotationRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  file_id: string;
  root_file_id: string | null;
  file_version_id: string | null;
  version_number: number;
  author_id: string | null;
  author_name: string;
  author_role: 'creator' | 'team_member' | 'client';
  coordinate_x: number;
  coordinate_y: number;
  marker_number: number;
  annotation_content: string;
  annotation_status: 'open' | 'resolved';
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  replies?: ImageAnnotationReplyRecord[];
}

export interface VideoCommentRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  file_id: string;
  root_file_id: string | null;
  file_version_id: string | null;
  version_number: number;
  author_id: string | null;
  author_name: string;
  author_role: 'creator' | 'team_member' | 'client';
  parent_comment_id: string | null;
  timestamp_seconds: number;
  comment_content: string;
  comment_status: 'open' | 'resolved';
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export type Phase6RevisionStatus =
  | 'requested'
  | 'acknowledged'
  | 'in_progress'
  | 'submitted_for_review'
  | 'changes_requested'
  | 'completed'
  | 'cancelled';

export type RevisionPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface RevisionHistoryRecord {
  id: string;
  revision_id: string;
  project_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_by_name: string;
  explanation: string | null;
  created_at: string;
}

export interface Phase6RevisionRecord {
  id: string;
  project_id: string;
  workspace_id: string | null;
  requested_by: string | null;
  requested_by_name: string;
  requested_by_email: string | null;
  assigned_to: string | null;
  assigned_to_name: string | null;
  round_number: number;
  title: string;
  description: string;
  priority: RevisionPriority;
  revision_status: Phase6RevisionStatus;
  related_file_id: string | null;
  related_file_version_id: string | null;
  related_version_number: number | null;
  related_file_name?: string | null;
  attachment_file_id: string | null;
  attachment_filename?: string | null;
  reference_annotation_id: string | null;
  reference_video_comment_id: string | null;
  resolved_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  history?: RevisionHistoryRecord[];
}

export type DeliverableApprovalStatus =
  | 'not_submitted'
  | 'awaiting_client_review'
  | 'approved'
  | 'changes_requested'
  | 'withdrawn';

export interface ApprovalHistoryRecord {
  id: string;
  approval_request_id: string;
  project_id: string;
  file_id: string;
  file_version_id: string | null;
  version_number: number;
  previous_status: string | null;
  new_status: string;
  actor_id: string | null;
  actor_name: string;
  comment: string | null;
  created_at: string;
}

export interface ApprovalRequestRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  file_id: string;
  root_file_id: string | null;
  file_version_id: string | null;
  version_number: number;
  file_name?: string;
  file_mime_type?: string;
  file_size_bytes?: number;
  sha256_checksum?: string;
  submitted_by: string | null;
  submitted_by_name: string;
  approval_status: DeliverableApprovalStatus;
  submission_comment: string | null;
  submitted_at: string;
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollaborationFileVersionRecord {
  id: string;
  root_file_id: string;
  file_version_id: string | null;
  version_number: number;
  original_filename: string;
  display_name: string;
  mime_type: string;
  file_extension: string;
  file_size_bytes: number;
  sha256_checksum: string;
  is_latest_version: boolean;
  uploaded_by: string | null;
  uploader_name: string;
  created_at: string;
  checksum_verified: boolean;
  previewable: boolean;
}

export interface CollaborationActivityRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  actor_user_id: string | null;
  actor_name: string;
  action_type: string;
  summary: string;
  related_file_id: string | null;
  is_client_visible: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CreatorNotificationRecord {
  id: string;
  user_id: string;
  workspace_id: string | null;
  project_id: string | null;
  type: string;
  title: string;
  body: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export interface CollaborationParticipant {
  userId: string;
  name: string;
  role: 'creator' | 'team_member' | 'client';
  email?: string;
}

export interface ProjectCollaborationSummary {
  projectId: string;
  projectTitle: string;
  projectStatus: string;
  actorRole: 'creator' | 'team_member' | 'client';
  canManage: boolean;
  unreadMessages: number;
  openComments: number;
  unresolvedAnnotations: number;
  openVideoComments: number;
  pendingRevisions: number;
  awaitingApprovals: number;
  revisionLimit: number;
  revisionsUsed: number;
  revisionsRemaining: number;
  requireRevisionAcknowledgment: boolean;
  allowAdditionalRevisions: boolean;
  additionalRevisionRoundsGranted: number;
  participants: CollaborationParticipant[];
}

export interface CollaborationDeliverableOption {
  id: string;
  root_file_id: string | null;
  file_version_id: string | null;
  version_number: number;
  display_name: string;
  original_filename: string;
  mime_type: string;
  file_extension: string;
  file_size_bytes: number;
  sha256_checksum: string;
  is_latest_version: boolean;
  created_at: string;
  visibility_status?: 'preview_only' | 'downloadable' | 'hidden' | 'workspace';
}
