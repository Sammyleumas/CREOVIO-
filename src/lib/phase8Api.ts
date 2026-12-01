import type {
  ActivityCategoryFilter,
  AnalyticsOverviewPayload,
  AnalyticsRangePreset,
  ClientAnalyticsDetailPayload,
  ClientAnalyticsListPayload,
  EmailNotificationLogItem,
  EmailProviderStatus,
  EnrichedTeamPayload,
  FileAnalyticsPayload,
  MemberWorkloadPayload,
  NotificationCategory,
  NotificationPreferences,
  Phase8NotificationsPayload,
  ProjectAnalyticsPayload,
  ProjectTeamPayload,
  PublicTeamInvitePayload,
  WorkspaceActivityPayload,
  WorkspaceInvitationItem,
} from '../types/phase8';

async function phase8Json<T>(
  url: string,
  accessToken: string | null,
  options?: RequestInit
): Promise<{ data?: T; error?: string; status: number }> {
  try {
    const headers: Record<string, string> = {
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers as Record<string, string> | undefined),
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    const parsed = (text ? JSON.parse(text) : {}) as T & { error?: string };
    if (!res.ok) {
      return {
        status: res.status,
        data: parsed,
        error: parsed.error || `Request failed (${res.status})`,
      };
    }
    return { status: res.status, data: parsed };
  } catch (err) {
    return {
      status: 0,
      error: err instanceof Error ? err.message : 'Network error.',
    };
  }
}

function buildRangeQuery(range: AnalyticsRangePreset, from?: string, to?: string): string {
  const qs = new URLSearchParams();
  qs.set('range', range);
  if (range === 'custom' && from) qs.set('from', from);
  if (range === 'custom' && to) qs.set('to', to);
  return qs.toString();
}

// -----------------------------------------------------------------------------
// Analytics Tracking & Reporting
// -----------------------------------------------------------------------------
export async function trackAnalyticsEvent(
  payload: {
    projectId?: string;
    slug?: string;
    eventType:
      | 'project_website_view'
      | 'file_preview_view'
      | 'client_portal_view'
      | 'guest_portal_view';
    resourceType?: string;
    resourceId?: string;
  },
  accessToken?: string | null
) {
  try {
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchAnalyticsOverview(
  accessToken: string,
  range: AnalyticsRangePreset = '30d',
  from?: string,
  to?: string
) {
  return phase8Json<AnalyticsOverviewPayload>(
    `/api/analytics/overview?${buildRangeQuery(range, from, to)}`,
    accessToken
  );
}

export async function fetchProjectAnalytics(
  accessToken: string,
  projectId: string,
  range: AnalyticsRangePreset = '30d',
  from?: string,
  to?: string
) {
  return phase8Json<ProjectAnalyticsPayload>(
    `/api/analytics/projects/${encodeURIComponent(projectId)}?${buildRangeQuery(range, from, to)}`,
    accessToken
  );
}

export async function fetchClientAnalytics(
  accessToken: string,
  range: AnalyticsRangePreset = '30d',
  from?: string,
  to?: string
) {
  return phase8Json<ClientAnalyticsListPayload>(
    `/api/analytics/clients?${buildRangeQuery(range, from, to)}`,
    accessToken
  );
}

export async function fetchClientAnalyticsDetail(accessToken: string, clientId: string) {
  return phase8Json<ClientAnalyticsDetailPayload>(
    `/api/analytics/clients/${encodeURIComponent(clientId)}`,
    accessToken
  );
}

export async function fetchFileAnalytics(
  accessToken: string,
  range: AnalyticsRangePreset = '30d',
  from?: string,
  to?: string
) {
  return phase8Json<FileAnalyticsPayload>(
    `/api/analytics/files?${buildRangeQuery(range, from, to)}`,
    accessToken
  );
}

// -----------------------------------------------------------------------------
// Team RBAC, Invitations, Project Assignments & Workspace Activity
// -----------------------------------------------------------------------------
export async function fetchEnrichedTeamMembers(accessToken: string) {
  return phase8Json<EnrichedTeamPayload>('/api/team/members', accessToken);
}

export async function sendTeamInvitation(
  accessToken: string,
  payload: {
    email: string;
    name?: string;
    role: 'admin' | 'project_manager' | 'editor' | 'viewer';
    projectIds?: string[];
    message?: string;
  }
) {
  return phase8Json<{
    invitation: WorkspaceInvitationItem;
    inviteUrl: string;
    emailStatus: { delivered: boolean; status: string; provider: string; error?: string };
  }>('/api/team/invitations', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resendTeamInvitation(accessToken: string, inviteId: string) {
  return phase8Json<{
    invitation: WorkspaceInvitationItem;
    inviteUrl: string;
    emailStatus: { delivered: boolean; status: string; provider: string; error?: string };
  }>(`/api/team/invitations/${encodeURIComponent(inviteId)}/resend`, accessToken, {
    method: 'POST',
  });
}

export async function revokeTeamInvitation(accessToken: string, inviteId: string) {
  return phase8Json<{ revoked: boolean; id: string }>(
    `/api/team/invitations/${encodeURIComponent(inviteId)}/revoke`,
    accessToken,
    { method: 'POST' }
  );
}

export async function fetchPublicTeamInvite(token: string) {
  return phase8Json<PublicTeamInvitePayload>(
    `/api/team-invitations/${encodeURIComponent(token)}`,
    null
  );
}

export async function acceptTeamInvite(accessToken: string, token: string) {
  return phase8Json<{ accepted: boolean; workspaceId: string; role: string }>(
    `/api/team-invitations/${encodeURIComponent(token)}/accept`,
    accessToken,
    { method: 'POST' }
  );
}

export async function updateTeamMemberRole(
  accessToken: string,
  memberId: string,
  role: 'admin' | 'project_manager' | 'editor' | 'viewer'
) {
  return phase8Json<{ member: Record<string, unknown> }>(
    `/api/team/members/${encodeURIComponent(memberId)}/role`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }
  );
}

export async function removeEnrichedTeamMember(accessToken: string, memberId: string) {
  return phase8Json<{ deleted: boolean; id: string }>(
    `/api/team/members/${encodeURIComponent(memberId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function fetchMemberWorkload(accessToken: string, memberId: string) {
  return phase8Json<MemberWorkloadPayload>(
    `/api/team/members/${encodeURIComponent(memberId)}/workload`,
    accessToken
  );
}

export async function fetchProjectTeam(accessToken: string, projectId: string) {
  return phase8Json<ProjectTeamPayload>(
    `/api/projects/${encodeURIComponent(projectId)}/team`,
    accessToken
  );
}

export async function saveProjectTeam(
  accessToken: string,
  projectId: string,
  assignments: Array<{ userId: string; assignmentRole: 'project_manager' | 'editor' | 'viewer' }>
) {
  return phase8Json<{
    assignments: Array<{ userId: string; assignmentRole: 'project_manager' | 'editor' | 'viewer' }>;
    assigned_member_ids: string[];
  }>(`/api/projects/${encodeURIComponent(projectId)}/team`, accessToken, {
    method: 'PUT',
    body: JSON.stringify({ assignments }),
  });
}

export async function fetchWorkspaceActivity(
  accessToken: string,
  filters: {
    category?: ActivityCategoryFilter;
    projectId?: string;
    actorUserId?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  } = {}
) {
  const qs = new URLSearchParams();
  if (filters.category && filters.category !== 'all') qs.set('category', filters.category);
  if (filters.projectId) qs.set('projectId', filters.projectId);
  if (filters.actorUserId) qs.set('actorUserId', filters.actorUserId);
  if (filters.from) qs.set('from', filters.from);
  if (filters.to) qs.set('to', filters.to);
  if (filters.limit) qs.set('limit', String(filters.limit));
  if (filters.offset) qs.set('offset', String(filters.offset));
  const query = qs.toString();
  return phase8Json<WorkspaceActivityPayload>(
    `/api/workspace/activity${query ? `?${query}` : ''}`,
    accessToken
  );
}

// -----------------------------------------------------------------------------
// Unified Notifications, Preferences & Email Delivery Logs
// -----------------------------------------------------------------------------
export async function fetchPhase8Notifications(
  accessToken: string,
  opts: {
    category?: 'all' | NotificationCategory;
    unreadOnly?: boolean;
    limit?: number;
    offset?: number;
  } = {}
) {
  const qs = new URLSearchParams();
  if (opts.category && opts.category !== 'all') qs.set('category', opts.category);
  if (opts.unreadOnly) qs.set('unreadOnly', 'true');
  if (opts.limit) qs.set('limit', String(opts.limit));
  if (opts.offset) qs.set('offset', String(opts.offset));
  const query = qs.toString();
  return phase8Json<Phase8NotificationsPayload>(
    `/api/notifications${query ? `?${query}` : ''}`,
    accessToken
  );
}

export async function markPhase8NotificationRead(accessToken: string, notificationId: string) {
  return phase8Json<{ ok: boolean }>(
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    accessToken,
    { method: 'POST' }
  );
}

export async function markAllPhase8NotificationsRead(
  accessToken: string,
  category: 'all' | NotificationCategory = 'all'
) {
  return phase8Json<{ ok: boolean }>('/api/notifications/read-all', accessToken, {
    method: 'POST',
    body: JSON.stringify({ category }),
  });
}

export async function dismissPhase8Notification(accessToken: string, notificationId: string) {
  return phase8Json<{ ok: boolean; dismissed: boolean }>(
    `/api/notifications/${encodeURIComponent(notificationId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function dismissClientNotification(accessToken: string, notificationId: string) {
  return phase8Json<{ ok: boolean; dismissed: boolean }>(
    `/api/client/notifications/${encodeURIComponent(notificationId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function fetchNotificationPreferences(accessToken: string) {
  return phase8Json<{
    preferences: NotificationPreferences;
    emailProvider: EmailProviderStatus;
  }>('/api/notification-preferences', accessToken);
}

export async function saveNotificationPreferences(
  accessToken: string,
  preferences: NotificationPreferences
) {
  return phase8Json<{ preferences: NotificationPreferences }>(
    '/api/notification-preferences',
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify(preferences),
    }
  );
}

export async function fetchEmailLogs(accessToken: string) {
  return phase8Json<{
    logs: EmailNotificationLogItem[];
    emailProvider: EmailProviderStatus;
  }>('/api/email-logs', accessToken);
}
