export type UserRole = 'super_admin' | 'creator' | 'team_member' | 'client';

export type CreativeProfession =
  | 'photographer'
  | 'videographer'
  | 'graphic_designer'
  | 'brand_identity_designer'
  | 'web_designer'
  | 'web_developer'
  | 'creative_agency';

export type TemplateCategory =
  | 'photography'
  | 'videography'
  | 'graphic_design'
  | 'brand_identity'
  | 'web_design_dev'
  | 'other_creative';

export type ProjectStatus =
  | 'draft'
  | 'in_progress'
  | 'in_review'
  | 'revision_requested'
  | 'revision_in_progress'
  | 'approved'
  | 'completed'
  | 'archived';

export type ProjectVisibility = 'private' | 'link' | 'password' | 'portal_only';

export type DownloadPolicyMode =
  | 'immediate'
  | 'after_approval'
  | 'after_payment'
  | 'after_approval_and_payment'
  | 'disabled';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  creative_profession: CreativeProfession | null;
  avatar_url: string | null;
  phone: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export type DownloadPermissionModeSetting =
  | 'free'
  | 'approval_required'
  | 'payment_required'
  | 'approval_and_payment'
  | 'disabled';

export interface DefaultProjectSettings {
  default_visibility: ProjectVisibility;
  default_revision_limit: number;
  default_download_permission_mode: DownloadPermissionModeSetting;
  default_template_category: TemplateCategory;
  notify_client_on_share: boolean;
}

export interface TeamGovernanceSettings {
  require_assignment_for_members: boolean;
  allow_managers_to_invite_clients: boolean;
  allow_editors_to_publish_websites: boolean;
  invitation_expiry_days: number;
}

export interface Workspace {
  id: string;
  owner_id: string;
  studio_name: string;
  slug: string;
  tagline?: string;
  description?: string;
  profession: CreativeProfession;
  logo_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website_url: string | null;
  primary_color: string;
  accent_color: string;
  background_color: string;
  custom_domain: string | null;
  custom_domain_status?: 'none' | 'pending' | 'verified' | 'failed';
  custom_domain_verification_token?: string | null;
  custom_domain_verified_at?: string | null;
  is_suspended?: boolean;
  suspended_reason?: string | null;
  storage_quota_bytes: number;
  team_members_limit?: number;
  default_project_settings?: DefaultProjectSettings;
  team_settings?: TeamGovernanceSettings;
  created_at: string;
  updated_at: string;
}

export type WorkspaceMemberRole =
  | 'owner'
  | 'admin'
  | 'project_manager'
  | 'editor'
  | 'viewer';

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string | null;
  invited_email: string;
  role: WorkspaceMemberRole;
  assigned_project_ids: string[];
  status: 'pending' | 'active' | 'revoked';
  joined_at?: string | null;
  last_active_at?: string | null;
  full_name?: string;
  avatar_url?: string | null;
  creative_profession?: CreativeProfession | null;
  assigned_projects?: Array<{
    project_id: string;
    title: string;
    status: string;
    assignment_role: string;
  }>;
  assigned_project_count?: number;
  created_at: string;
  updated_at: string;
}

export interface ClientRecord {
  id: string;
  workspace_id: string;
  full_name: string;
  company_name: string | null;
  email: string;
  phone: string | null;
  notes: string | null;
  invite_status?: 'not_invited' | 'invited' | 'accepted';
  invited_at?: string | null;
  created_at: string;
  updated_at: string;
  projects?: Array<{
    id: string;
    title: string;
    status: ProjectStatus;
    template_category: TemplateCategory;
    deadline: string | null;
  }>;
}

export interface ProjectTemplate {
  id: string;
  slug: string;
  name: string;
  category: TemplateCategory;
  description: string;
  default_layout_config?: Record<string, unknown>;
  is_system: boolean;
}

export interface ProjectRecord {
  id: string;
  workspace_id: string;
  created_by: string;
  client_id: string | null;
  template_id: string | null;
  template_category: TemplateCategory;
  title: string;
  description: string;
  brief: string | null;
  terms: string | null;
  cover_image_url: string | null;
  status: ProjectStatus;
  start_date: string | null;
  deadline: string | null;
  revision_limit: number;
  revisions_used: number;
  visibility: ProjectVisibility;
  assigned_member_ids?: string[];
  presentation_config?: Record<string, unknown>;
  is_published: boolean;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  client?: Pick<ClientRecord, 'id' | 'full_name' | 'company_name' | 'email'> | null;
  template?: Pick<ProjectTemplate, 'id' | 'slug' | 'name' | 'category'> | null;
}

export interface ProjectActivityRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  actor_user_id: string | null;
  actor_name: string;
  action_type: string;
  summary: string;
  created_at: string;
  project_title?: string;
}

export interface RecentMessageRecord {
  id: string;
  project_id: string;
  sender_name: string;
  sender_role: UserRole;
  body: string;
  created_at: string;
  project_title?: string;
}

export interface RevisionRequestRecord {
  id: string;
  project_id: string;
  requested_by_name: string;
  round_number: number;
  description: string;
  status: 'requested' | 'in_progress' | 'ready_for_review' | 'resolved' | 'declined';
  created_at: string;
  project_title?: string;
}

export interface ServiceConfigStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  storageConfigured: boolean;
  paystackConfigured: boolean;
  supabaseUrl?: string;
  appUrl: string;
}

export interface WorkspaceStats {
  totalProjects: number;
  activeProjects: number;
  awaitingClientReview: number;
  awaitingApproval: number;
  completedProjects: number;
  pendingRevisionsCount: number;
  storageUsedBytes: number;
  originalsBytes?: number;
  previewsBytes?: number;
  reservedBytes?: number;
  totalFilesCount?: number;
  totalClients: number;
}

export type CreativeFileCategory =
  | 'photography'
  | 'videography'
  | 'graphic_design'
  | 'brand_identity'
  | 'web_design_dev'
  | 'documents_archives'
  | 'other';

export type StorageStatus =
  | 'pending'
  | 'uploading'
  | 'verifying'
  | 'stored'
  | 'failed'
  | 'deleted';

export type UploadSessionStatus =
  | 'preparing'
  | 'hashing'
  | 'uploading'
  | 'paused'
  | 'processing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type UploadMode = 'standard_signed' | 'tus_resumable';

export interface FileFolderRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  parent_folder_id: string | null;
  folder_name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectFileRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  section_id: string | null;
  uploaded_by: string | null;
  original_filename: string;
  display_name: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  storage_key: string | null;
  bucket_name: string | null;
  file_category: CreativeFileCategory;
  storage_status: StorageStatus;
  is_original: boolean;
  parent_file_id: string | null;
  root_file_id: string | null;
  version_number: number;
  current_version: number;
  is_latest_version: boolean;
  description: string | null;
  folder_id: string | null;
  metadata_json: Record<string, unknown>;
  checksum_verified: boolean;
  checksum_verified_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FileUploadSessionRecord {
  id: string;
  workspace_id: string;
  project_id: string;
  uploaded_by: string;
  file_id: string | null;
  storage_key: string;
  bucket_name: string;
  original_filename: string;
  mime_type: string;
  file_extension: string;
  file_category: CreativeFileCategory;
  expected_file_size: number;
  reserved_bytes: number;
  expected_checksum: string;
  chunk_size_bytes: number;
  total_chunks: number;
  tus_upload_url: string | null;
  tus_offset_bytes: number;
  upload_mode: UploadMode;
  upload_status: UploadSessionStatus;
  error_message: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface FileDerivativeRecord {
  id: string;
  original_file_id: string;
  workspace_id: string;
  project_id: string;
  derivative_type:
    | 'thumbnail'
    | 'image_preview'
    | 'video_poster'
    | 'video_preview'
    | 'pdf_preview';
  storage_key: string;
  mime_type: string;
  file_size_bytes: number;
  processing_status: 'pending' | 'ready' | 'failed';
  created_at: string;
}

export interface StorageUsageSummary {
  originals_bytes: number;
  previews_bytes: number;
  attachments_bytes: number;
  reserved_bytes: number;
  total_bytes: number;
  file_count: number;
  quota_bytes: number;
}

export interface UploadQueueItem {
  localId: string;
  projectId: string;
  workspaceId: string;
  file: File;
  folderId: string | null;
  targetFileIdForVersion?: string | null;
  status: UploadSessionStatus;
  uploadMode: UploadMode;
  sessionId: string | null;
  fileId: string | null;
  sha256: string | null;
  hashProgress: number;
  uploadProgress: number;
  bytesUploaded: number;
  totalBytes: number;
  completedPartsCount: number;
  totalParts: number;
  resumedFromSession: boolean;
  errorMessage: string | null;
}

export interface WorkspaceBootstrapData {
  profile: Profile;
  workspace: Workspace | null;
  subscription: {
    plan_code: string;
    plan_name: string;
    status: string;
    billing_interval?: 'monthly' | 'annual';
    storage_limit_bytes: number;
    active_projects_limit: number;
    team_members_limit?: number;
    custom_branding_enabled?: boolean;
    custom_domain_enabled?: boolean;
    cancel_at_period_end?: boolean;
    current_period_end?: string | null;
  } | null;
  stats: WorkspaceStats;
}

export interface DashboardSnapshot {
  stats: WorkspaceStats;
  recentProjects: ProjectRecord[];
  recentActivity: ProjectActivityRecord[];
  recentMessages: RecentMessageRecord[];
  pendingRevisions: RevisionRequestRecord[];
}

export const CREATIVE_PROFESSIONS: Array<{
  value: CreativeProfession;
  label: string;
  summary: string;
}> = [
  {
    value: 'photographer',
    label: 'Photographer',
    summary: 'Masonry proof galleries, favorites & RAW/TIFF lossless delivery',
  },
  {
    value: 'videographer',
    label: 'Videographer & Filmmaker',
    summary: 'Cinema reel screening room, timestamp notes & master downloads',
  },
  {
    value: 'graphic_designer',
    label: 'Graphic Designer',
    summary: 'Campaign posters, version diffs, pinned annotations & PSD/AI files',
  },
  {
    value: 'brand_identity_designer',
    label: 'Brand Identity Designer',
    summary: 'Interactive 3D emblems, clear-space specs, palette & guidelines PDF',
  },
  {
    value: 'web_designer',
    label: 'Web Designer',
    summary: 'Responsive desktop/tablet/mobile previews & design system docs',
  },
  {
    value: 'web_developer',
    label: 'Web Developer',
    summary: 'Live staging embeds, technical handover docs & source ZIPs',
  },
  {
    value: 'creative_agency',
    label: 'Creative Agency',
    summary: 'Multi-client workspaces, assigned team roles & agency billing',
  },
];

export const PROJECT_CATEGORIES: Array<{
  value: TemplateCategory;
  label: string;
  shortLabel: string;
  description: string;
  deliverablesHint: string;
}> = [
  {
    value: 'photography',
    label: 'Photography',
    shortLabel: 'Photography',
    description: 'Editorial shoots, commercial campaigns, architecture, portraits, and RAW/TIFF sets.',
    deliverablesHint: 'Masonry proof gallery, client favorites, lightbox, RAW/JPG release',
  },
  {
    value: 'videography',
    label: 'Videography',
    shortLabel: 'Videography',
    description: 'Commercial films, music videos, documentary cuts, and cinema master reels.',
    deliverablesHint: 'Cinema screening player, timecode review notes, ProRes/MP4 handover',
  },
  {
    value: 'graphic_design',
    label: 'Graphic Design',
    shortLabel: 'Graphic Design',
    description: 'Campaign posters, packaging, print layouts, social kits, and artwork versions.',
    deliverablesHint: 'Print & digital boards, version comparison, pinned visual notes',
  },
  {
    value: 'brand_identity',
    label: 'Brand Identity',
    shortLabel: 'Brand Identity',
    description: 'Logo suites, typography systems, color specifications, and brand guidelines.',
    deliverablesHint: 'Interactive 3D emblem stage, HEX/Pantone specs, vector pack',
  },
  {
    value: 'web_design_dev',
    label: 'Web Design and Development',
    shortLabel: 'Web Design & Dev',
    description: 'UI systems, responsive websites, web apps, staging builds, and source archives.',
    deliverablesHint: 'Desktop/tablet/mobile frames, staging preview, technical docs & ZIP',
  },
  {
    value: 'other_creative',
    label: 'Other Creative Projects',
    shortLabel: 'Other Creative',
    description: '3D art, illustration, sound design, architectural visualization, or bespoke retainers.',
    deliverablesHint: 'Modular editorial sections, multi-format asset vault & client sign-off',
  },
];

export const PROJECT_STATUSES: Array<{
  value: ProjectStatus;
  label: string;
  tone: string;
}> = [
  { value: 'draft', label: 'Draft', tone: 'neutral' },
  { value: 'in_progress', label: 'In Progress', tone: 'active' },
  { value: 'in_review', label: 'In Review', tone: 'review' },
  { value: 'revision_requested', label: 'Revision Requested', tone: 'warning' },
  { value: 'revision_in_progress', label: 'Revision in Progress', tone: 'active' },
  { value: 'approved', label: 'Approved', tone: 'success' },
  { value: 'completed', label: 'Completed', tone: 'success' },
  { value: 'archived', label: 'Archived', tone: 'muted' },
];

export const PROJECT_VISIBILITIES: Array<{
  value: ProjectVisibility;
  label: string;
  summary: string;
}> = [
  {
    value: 'private',
    label: 'Private (Workspace Only)',
    summary: 'Visible only to you and assigned workspace team members.',
  },
  {
    value: 'link',
    label: 'Shareable Link',
    summary: 'Anyone with the private project link can view and comment.',
  },
  {
    value: 'password',
    label: 'Passcode Protected Link',
    summary: 'Requires a client passcode before viewing deliverables.',
  },
  {
    value: 'portal_only',
    label: 'Client Portal Only',
    summary: 'Restricted to the invited client associated with this project.',
  },
];

export const SYSTEM_TEMPLATE_FALLBACKS: ProjectTemplate[] = [
  {
    id: 'sys-photography',
    slug: 'editorial-photography',
    name: 'Editorial Photography Gallery',
    category: 'photography',
    description:
      'Large photographic hero, masonry collections, client favorites & selection, fullscreen lightbox, and lossless RAW/TIFF delivery.',
    default_layout_config: { heroStyle: 'full-bleed', galleryLayout: 'masonry' },
    is_system: true,
  },
  {
    id: 'sys-videography',
    slug: 'cinema-videography',
    name: 'Cinema & Film Screening Room',
    category: 'videography',
    description:
      'Cinematic widescreen player, reel collections, timestamp-pinned client review notes, and uncompressed master downloads.',
    default_layout_config: { heroStyle: 'cinema-reel', playerControls: 'frame-accurate' },
    is_system: true,
  },
  {
    id: 'sys-graphic',
    slug: 'graphic-design-showcase',
    name: 'Graphic Design & Print Studio',
    category: 'graphic_design',
    description:
      'Poster & campaign gallery, side-by-side version comparison, pinned visual annotations, and PSD/AI/PDF handover.',
    default_layout_config: { heroStyle: 'split-editorial', compareVersions: true },
    is_system: true,
  },
  {
    id: 'sys-brand',
    slug: 'brand-identity-system',
    name: 'Brand Identity Presentation',
    category: 'brand_identity',
    description:
      'Interactive 3D emblem showcase, logo construction & clear-space grid, color palette HEX specs, typography, and guidelines PDF.',
    default_layout_config: { heroStyle: '3d-emblem', showColorSpecs: true },
    is_system: true,
  },
  {
    id: 'sys-web',
    slug: 'web-design-development',
    name: 'Web Design & Dev Handover',
    category: 'web_design_dev',
    description:
      'Interactive desktop, tablet & mobile device previews, live staging URL, design system tokens, and ZIP source handover.',
    default_layout_config: { heroStyle: 'device-stage', deviceFrames: ['desktop', 'tablet', 'mobile'] },
    is_system: true,
  },
  {
    id: 'sys-other',
    slug: 'other-creative-studio',
    name: 'Custom Creative Showcase',
    category: 'other_creative',
    description:
      'Flexible modular presentation layout for 3D art, illustration, sound design, architecture, copywriting, and multidisciplinary deliverables.',
    default_layout_config: { heroStyle: 'minimal-editorial', galleryLayout: 'grid' },
    is_system: true,
  },
];
