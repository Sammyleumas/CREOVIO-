import type { CreativeProfession, ProjectStatus, TemplateCategory, WorkspaceMember } from './database';

export type AnalyticsRangePreset = 'today' | '7d' | '30d' | '90d' | '6m' | '12m' | 'all' | 'custom';

export interface AnalyticsOverviewPayload {
  dateRange: {
    preset: AnalyticsRangePreset;
    label: string;
    startIso: string | null;
    endIso: string;
    bucketUnit: 'day' | 'week' | 'month';
  };
  scope: 'workspace' | 'assigned_projects';
  projectMetrics: {
    total: number;
    active: number;
    inReview: number;
    completed: number;
    archived: number;
    onTimeRate: number | null;
    byStatus: Array<{ status: string; count: number }>;
    byCategory: Array<{ category: string; count: number }>;
  };
  clientMetrics: {
    totalClients: number;
    activeClients: number;
    authenticatedClients: number;
    guestSessions: number;
  };
  engagementMetrics: {
    websiteViews: number;
    estimatedUniqueVisitors: number;
    filePreviewViews: number;
    originalDownloadsAllowed: number;
    downloadAttemptsDenied: number;
    messagesSent: number;
    commentsAndAnnotations: number;
  };
  productivityMetrics: {
    revisionsRequested: number;
    revisionsResolved: number;
    approvalsRequested: number;
    approvalsCompleted: number;
    avgApprovalResponseHours: number | null;
    avgRevisionTurnaroundHours: number | null;
  };
  storageMetrics: {
    totalBytes: number;
    originalsBytes: number;
    previewsBytes: number;
    attachmentsBytes: number;
    fileCount: number;
    quotaBytes: number;
  };
  timeSeries: Array<{
    bucket: string;
    websiteViews: number;
    filePreviewViews: number;
    originalDownloads: number;
    messages: number;
    approvalsAndRevisions: number;
  }>;
  topProjects: Array<{
    id: string;
    title: string;
    status: ProjectStatus;
    template_category: TemplateCategory;
    views: number;
    downloads: number;
    messages: number;
    revisions: number;
    approvals: number;
    filesCount: number;
    engagementScore: number;
  }>;
  recentActivity: Array<{
    id: string;
    project_id: string | null;
    project_title?: string | null;
    actor_name: string;
    action_type: string;
    event_category?: string;
    summary: string;
    created_at: string;
  }>;
  comparison: {
    available: boolean;
    deltas: {
      websiteViewsPercent: number | null;
      originalDownloadsPercent: number | null;
      messagesPercent: number | null;
    } | null;
  };
}

export interface ProjectAnalyticsPayload {
  project: {
    id: string;
    title: string;
    status: ProjectStatus;
    start_date: string | null;
    deadline: string | null;
    created_at: string;
    durationDays: number;
  };
  metrics: {
    websiteViews: number;
    estimatedUniqueVisitors: number;
    clientVisits: number;
    previewViews: number;
    originalDownloadsAllowed: number;
    downloadAttemptsDenied: number;
    messagesCount: number;
    commentsAndAnnotationsCount: number;
    revisionsRequested: number;
    approvalsRequested: number;
    approvalsCompleted: number;
    lastClientActivityAt: string | null;
  };
  timeSeries: Array<{
    bucket: string;
    views: number;
    previewViews: number;
    downloads: number;
    collaboration: number;
  }>;
  filePerformance: Array<{
    file_id: string;
    filename: string;
    version_number: number;
    file_category: string;
    file_size_bytes: number;
    previewViews: number;
    originalDownloadsAllowed: number;
    downloadAttemptsDenied: number;
    commentsCount: number;
    lastActivityAt: string | null;
  }>;
  recentDownloadRecords: Array<{
    id: string;
    original_filename: string;
    requester_label: string | null;
    authorization_status: 'allowed' | 'denied';
    denial_reason: string | null;
    download_method: string;
    created_at: string;
  }>;
}

export interface ClientAnalyticsSummaryItem {
  id: string;
  full_name: string;
  company_name: string | null;
  email: string;
  invite_status: string;
  projectsCount: number;
  visitsCount: number;
  messagesCount: number;
  revisionsPending: number;
  approvalsPending: number;
  approvalsCompleted: number;
  originalDownloadsAllowed: number;
  previewViews: number;
  lastActiveAt: string | null;
  avgResponseHours: number | null;
  engagementScore: number;
}

export interface ClientAnalyticsListPayload {
  clients: ClientAnalyticsSummaryItem[];
  guestAccessSummary: {
    activeGuests: number;
    guestVisits: number;
    guestDownloads: number;
  };
}

export interface ClientAnalyticsDetailPayload {
  client: {
    id: string;
    full_name: string;
    company_name: string | null;
    email: string;
    phone: string | null;
    invite_status: string;
  };
  projects: Array<{
    id: string;
    title: string;
    status: ProjectStatus;
    template_category: TemplateCategory;
    deadline: string | null;
    created_at: string;
  }>;
  downloads: Array<{
    id: string;
    project_id: string;
    original_filename: string;
    authorization_status: 'allowed' | 'denied';
    download_method: string;
    created_at: string;
  }>;
  recentMessages: Array<{
    id: string;
    project_id: string;
    sender_name: string;
    sender_role: string;
    message_content: string;
    created_at: string;
  }>;
  revisions: Array<{
    id: string;
    project_id: string;
    round_number: number;
    status: string;
    description: string;
    created_at: string;
  }>;
  approvals: Array<{
    id: string;
    project_id: string;
    title: string;
    status: string;
    created_at: string;
    responded_at: string | null;
  }>;
}

export interface FileAnalyticsPayload {
  summary: {
    allowedOriginals: number;
    deniedAttempts: number;
    expiredAttempts: number;
    previewViews: number;
    totalStoredFiles: number;
  };
  topFiles: Array<{
    file_id: string;
    project_id: string;
    project_title: string;
    filename: string;
    file_category: string;
    file_size_bytes: number;
    version_number: number;
    allowedOriginals: number;
    deniedAttempts: number;
    previewViews: number;
    lastDownloadedAt: string | null;
    lastRequesterLabel: string | null;
  }>;
  recentRecords: Array<{
    id: string;
    project_id: string;
    project_title: string;
    original_filename: string;
    requester_label: string | null;
    authorization_status: 'allowed' | 'denied';
    denial_reason: string | null;
    download_method: string;
    created_at: string;
  }>;
  denialReasons: Array<{
    reason: string;
    count: number;
  }>;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: string;
  fromAddress?: string;
}

export interface WorkspaceInvitationItem {
  id: string;
  workspace_id: string;
  invited_email: string;
  invited_name: string | null;
  assigned_role: 'admin' | 'project_manager' | 'editor' | 'viewer';
  assigned_project_ids: string[];
  assigned_projects?: Array<{ id: string; title: string }>;
  invitation_message: string | null;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  invited_by: string | null;
  expires_at: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface EnrichedTeamPayload {
  members: WorkspaceMember[];
  invitations: WorkspaceInvitationItem[];
  projects: Array<{
    id: string;
    title: string;
    status: ProjectStatus;
    deadline: string | null;
  }>;
  viewerRole: string;
  canManageTeam: boolean;
  emailProvider: EmailProviderStatus;
}

export interface PublicTeamInvitePayload {
  invitation: {
    id: string;
    status: 'pending' | 'accepted' | 'expired' | 'revoked';
    assigned_role: string;
    assigned_role_label: string;
    invited_email: string;
    masked_email: string;
    invited_name: string | null;
    invitation_message: string | null;
    assigned_project_count: number;
    expires_at: string;
  };
  workspace: {
    id: string;
    studio_name: string;
    logo_url: string | null;
    accent_color: string | null;
  } | null;
}

export interface MemberWorkloadPayload {
  memberId: string;
  userId: string | null;
  assignedProjects: Array<{
    id: string;
    title: string;
    status: ProjectStatus;
    deadline: string | null;
    template_category: TemplateCategory;
    assignment_role: string;
  }>;
  recentActivity: Array<{
    id: string;
    project_id: string | null;
    action_type: string;
    summary: string;
    created_at: string;
  }>;
}

export interface ProjectTeamRosterItem {
  member_id: string;
  user_id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  workspace_role: string;
  is_assigned: boolean;
  explicitly_assigned: boolean;
  assignment_role: 'project_manager' | 'editor' | 'viewer';
}

export interface ProjectTeamPayload {
  assignments: Array<{
    id?: string;
    project_id: string;
    user_id: string;
    assignment_role: 'project_manager' | 'editor' | 'viewer';
  }>;
  workspaceRoster: ProjectTeamRosterItem[];
  canManageProject: boolean;
}

export type ActivityCategoryFilter =
  | 'all'
  | 'project'
  | 'file'
  | 'collaboration'
  | 'team'
  | 'client'
  | 'security'
  | 'settings';

export interface WorkspaceActivityItem {
  id: string;
  workspace_id: string;
  project_id: string | null;
  project_title?: string | null;
  actor_user_id: string | null;
  actor_name: string;
  action_type: string;
  event_category?: string;
  summary: string;
  resource_type?: string | null;
  resource_id?: string | null;
  created_at: string;
}

export interface WorkspaceActivityPayload {
  activities: WorkspaceActivityItem[];
  total: number;
  projects: Array<{ id: string; title: string }>;
  actors: Array<{ id: string; name: string }>;
  canAccessAllProjects: boolean;
}

export type NotificationCategory =
  | 'project'
  | 'file'
  | 'collaboration'
  | 'team'
  | 'client'
  | 'security';

export interface Phase8NotificationItem {
  id: string;
  user_id: string;
  workspace_id: string | null;
  project_id: string | null;
  notification_type: string;
  category: NotificationCategory;
  title: string;
  body: string;
  action_url: string | null;
  read_at: string | null;
  dismissed_at: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface Phase8NotificationsPayload {
  notifications: Phase8NotificationItem[];
  unreadCount: number;
  categoryCounts: Record<'all' | NotificationCategory, number>;
}

export interface NotificationPreferences {
  email_enabled: boolean;
  in_app_enabled: boolean;
  category_preferences: Record<
    NotificationCategory,
    {
      email: boolean;
      in_app: boolean;
    }
  >;
}

export interface EmailNotificationLogItem {
  id: string;
  recipient_email: string;
  notification_type: string;
  subject: string;
  delivery_status: 'sent' | 'failed' | 'skipped_unconfigured' | 'skipped_preference';
  provider_name: string;
  error_message: string | null;
  created_at: string;
}

export type { CreativeProfession };
