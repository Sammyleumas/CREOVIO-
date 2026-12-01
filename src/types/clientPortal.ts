import type { ProjectStatus, TemplateCategory } from './database';
import type { PublicWebsitePayload } from './websiteBuilder';
import type { EffectiveDownloadEvaluation } from './delivery';

export type DeliverableVisibilityStatus = 'preview_only' | 'downloadable' | 'hidden';
export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked' | 'declined';
export type ClientNotificationType =
  | 'new_invitation'
  | 'invitation_accepted'
  | 'project_shared'
  | 'project_updated'
  | 'new_deliverable'
  | 'access_revoked'
  | 'guest_expiring_soon';

export interface ClientProfileRecord {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  company_name: string | null;
  phone: string | null;
  avatar_path: string | null;
  avatar_url?: string | null;
  preferences_json: {
    emailNotifications?: boolean;
    portalDensity?: 'editorial' | 'compact';
  };
  created_at: string;
  updated_at: string;
}

export interface ProjectClientAccessRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  client_user_id: string;
  client_record_id: string | null;
  access_type: 'authenticated' | 'viewer' | 'client';
  access_status: 'active' | 'revoked';
  granted_at: string;
  revoked_at: string | null;
  client_name: string;
  client_email: string;
}

export interface ProjectInvitationRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  client_record_id: string | null;
  recipient_name: string | null;
  recipient_email: string;
  invitation_type: 'authenticated' | 'guest';
  invitation_status: InvitationStatus;
  message: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface ProjectGuestAccessRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  label: string;
  has_password: boolean;
  require_email_verification: boolean;
  guest_email: string | null;
  guest_verified_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ClientVisibleFileConfigRow {
  file_id: string;
  original_filename: string;
  display_name: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  version_number: number;
  file_category: string;
  sha256_checksum: string;
  created_at: string;
  visibility_status: DeliverableVisibilityStatus;
}

export interface ClientAccessLogRecord {
  id: string;
  project_id: string;
  client_user_id: string | null;
  guest_access_id: string | null;
  access_action: string;
  accessed_at: string;
  metadata_json: Record<string, unknown>;
}

export interface CreatorProjectClientAccessBundle {
  project: {
    id: string;
    title: string;
    status: ProjectStatus;
    is_published: boolean;
    client_scope_summary: string | null;
    client_instructions: string | null;
    client_visible_notes: string | null;
    start_date: string | null;
    deadline: string | null;
  };
  accessList: ProjectClientAccessRecord[];
  invitations: ProjectInvitationRecord[];
  guestLinks: ProjectGuestAccessRecord[];
  deliverables: ClientVisibleFileConfigRow[];
  accessLogs: ClientAccessLogRecord[];
}

export interface InviteEmailPreviewPayload {
  subject: string;
  recipientEmail: string;
  studioName: string;
  projectTitle: string;
  inviteUrl: string;
  expiresAt: string;
  textBody: string;
}

export interface ClientProjectCardItem {
  accessId: string;
  projectId: string;
  workspaceId: string;
  title: string;
  description: string;
  templateCategory: TemplateCategory;
  status: ProjectStatus;
  coverImageUrl: string | null;
  studioName: string;
  studioLogoUrl: string | null;
  studioContactEmail: string | null;
  websiteSlug: string | null;
  isWebsitePublished: boolean;
  deliverablesCount: number;
  updatedAt: string;
  deadline: string | null;
}

export interface ClientPortalInvitationItem {
  id: string;
  projectId: string;
  projectTitle: string;
  templateCategory: TemplateCategory;
  studioName: string;
  studioLogoUrl: string | null;
  recipientEmail: string;
  invitationType: 'authenticated' | 'guest';
  invitationStatus: InvitationStatus;
  message: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface ClientNotificationRecord {
  id: string;
  user_id: string | null;
  recipient_email: string | null;
  project_id: string | null;
  workspace_id: string | null;
  notification_type: ClientNotificationType;
  title: string;
  description: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface ClientPortalOverviewData {
  clientProfile: ClientProfileRecord;
  projects: ClientProjectCardItem[];
  invitations: ClientPortalInvitationItem[];
  notifications: ClientNotificationRecord[];
  unreadCount: number;
}

export interface ClientDeliverableItem {
  id: string;
  original_filename: string;
  display_name: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  version_number: number;
  file_category: string;
  sha256_checksum: string;
  visibility_status: 'preview_only' | 'downloadable';
  preview_url: string | null;
  poster_url: string | null;
  created_at: string;
  download_evaluation?: EffectiveDownloadEvaluation | null;
}

export interface ClientProjectDeliverySummary {
  zipDownloadEnabled: boolean;
  defaultExpiration: string | null;
  deliveryInstructions: string | null;
  paymentRequired?: boolean;
  paymentAmountKobo?: number;
  paymentCurrency?: string;
  paymentDescription?: string | null;
  paymentVerified?: boolean;
}

export interface ClientProjectExperiencePayload {
  project: {
    id: string;
    title: string;
    description: string;
    template_category: TemplateCategory;
    status: ProjectStatus;
    cover_image_url: string | null;
    start_date: string | null;
    deadline: string | null;
    client_scope_summary: string | null;
    client_instructions: string | null;
    client_visible_notes: string | null;
    updated_at: string;
  };
  studio: {
    id: string;
    name: string;
    logo_url: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    website_url: string | null;
    primary_color: string;
    accent_color: string;
  };
  website: PublicWebsitePayload | null;
  deliverables: ClientDeliverableItem[];
  deliverySummary?: ClientProjectDeliverySummary;
  accessType: string;
}

export interface InvitationInspectionPayload {
  status: 'pending' | 'accepted' | 'expired' | 'revoked' | 'declined' | 'invalid';
  invitation?: {
    id: string;
    project_id: string;
    project_title: string;
    project_description: string;
    template_category: TemplateCategory;
    cover_image_url: string | null;
    studio_name: string;
    studio_logo_url: string | null;
    recipient_email: string;
    recipient_name: string | null;
    invitation_type: 'authenticated' | 'guest';
    message: string | null;
    expires_at: string;
  };
  error?: string;
}

export interface GuestAccessVerifyPayload {
  status: 'ok' | 'requires_auth_factors' | 'expired' | 'revoked' | 'unpublished' | 'invalid';
  requiresPassword?: boolean;
  requiresEmailVerification?: boolean;
  guestEmailHint?: string | null;
  guestSessionToken?: string;
  label?: string;
  expiresAt?: string | null;
  studio?: ClientProjectExperiencePayload['studio'];
  project?: ClientProjectExperiencePayload['project'];
  website?: PublicWebsitePayload | null;
  deliverables?: ClientDeliverableItem[];
  deliverySummary?: ClientProjectDeliverySummary;
  error?: string;
}
