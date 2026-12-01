import type {
  ClientNotificationRecord,
  ClientPortalOverviewData,
  ClientProfileRecord,
  ClientProjectExperiencePayload,
  CreatorProjectClientAccessBundle,
  DeliverableVisibilityStatus,
  GuestAccessVerifyPayload,
  InvitationInspectionPayload,
  InviteEmailPreviewPayload,
  ProjectGuestAccessRecord,
  ProjectInvitationRecord,
} from '../types/clientPortal';

async function apiJson<T>(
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

    const res = await fetch(url, {
      ...options,
      headers,
    });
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

// -----------------------------------------------------------------------------
// Creator Workspace: Project Client Access, Invites, Guest Links & Deliverables
// -----------------------------------------------------------------------------
export async function fetchProjectClientAccess(accessToken: string, projectId: string) {
  return apiJson<CreatorProjectClientAccessBundle>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access`,
    accessToken
  );
}

export async function createProjectInvitation(
  accessToken: string,
  projectId: string,
  payload: {
    recipientName?: string;
    recipientEmail: string;
    invitationType: 'authenticated' | 'guest';
    expiresInDays: number;
    message?: string;
    clientRecordId?: string | null;
  }
) {
  return apiJson<{
    invitation: ProjectInvitationRecord;
    inviteUrl: string;
    emailPreview: InviteEmailPreviewPayload;
    emailDelivered: boolean;
    deliveryNote: string;
  }>(`/api/projects/${encodeURIComponent(projectId)}/client-access/invite`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resendProjectInvitation(
  accessToken: string,
  projectId: string,
  inviteId: string,
  expiresInDays = 14
) {
  return apiJson<{
    invitation: ProjectInvitationRecord;
    inviteUrl: string;
    emailPreview: InviteEmailPreviewPayload;
    emailDelivered: boolean;
    deliveryNote: string;
  }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/invitations/${encodeURIComponent(inviteId)}/resend`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ expiresInDays }),
    }
  );
}

export async function revokeProjectInvitation(
  accessToken: string,
  projectId: string,
  inviteId: string
) {
  return apiJson<{ invitation: ProjectInvitationRecord }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/invitations/${encodeURIComponent(inviteId)}/revoke`,
    accessToken,
    { method: 'POST' }
  );
}

export async function revokeProjectClientAccess(
  accessToken: string,
  projectId: string,
  accessId: string
) {
  return apiJson<{ revoked: boolean }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/members/${encodeURIComponent(accessId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function createProjectGuestLink(
  accessToken: string,
  projectId: string,
  payload: {
    label: string;
    password?: string;
    expiresInDays?: number | null;
    requireEmailVerification?: boolean;
    guestEmail?: string;
  }
) {
  return apiJson<{
    guestLink: ProjectGuestAccessRecord;
    guestUrl: string;
  }>(`/api/projects/${encodeURIComponent(projectId)}/client-access/guest-links`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeProjectGuestLink(
  accessToken: string,
  projectId: string,
  linkId: string
) {
  return apiJson<{ guestLink: ProjectGuestAccessRecord }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/guest-links/${encodeURIComponent(linkId)}/revoke`,
    accessToken,
    { method: 'POST' }
  );
}

export async function updateClientVisibleFiles(
  accessToken: string,
  projectId: string,
  items: Array<{ fileId: string; visibilityStatus: DeliverableVisibilityStatus }>
) {
  return apiJson<{ updated: boolean }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/visible-files`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }
  );
}

export async function updateProjectClientInfo(
  accessToken: string,
  projectId: string,
  payload: {
    clientScopeSummary: string;
    clientInstructions: string;
    clientVisibleNotes: string;
  }
) {
  return apiJson<{ ok: boolean }>(
    `/api/projects/${encodeURIComponent(projectId)}/client-access/client-info`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

// -----------------------------------------------------------------------------
// Authenticated Client Portal APIs
// -----------------------------------------------------------------------------
export async function fetchClientPortalOverview(accessToken: string) {
  return apiJson<ClientPortalOverviewData>('/api/client/portal', accessToken);
}

export async function fetchClientProjectDetail(accessToken: string, projectId: string) {
  return apiJson<ClientProjectExperiencePayload>(
    `/api/client/projects/${encodeURIComponent(projectId)}`,
    accessToken
  );
}

export async function getClientDeliverableDownloadUrl(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return apiJson<{
    url: string;
    expiresAt: string;
    originalFilename: string;
    fileSizeBytes: number;
    sha256Checksum: string;
  }>(
    `/api/client/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/download`,
    accessToken
  );
}

export async function getClientDeliverablePreviewUrl(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return apiJson<{
    previewable: boolean;
    url?: string;
    mimeType?: string;
    reason?: string;
  }>(
    `/api/client/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/preview`,
    accessToken
  );
}

export async function updateClientProfile(
  accessToken: string,
  payload: {
    fullName: string;
    companyName?: string | null;
    phone?: string | null;
    avatarUrl?: string | null;
    preferences?: { emailNotifications?: boolean; portalDensity?: 'editorial' | 'compact' };
  }
) {
  return apiJson<{ clientProfile: ClientProfileRecord }>('/api/client/profile', accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function acceptClientPortalInvitation(accessToken: string, invitationId: string) {
  return apiJson<{ accepted: boolean; projectId: string }>(
    `/api/client/invitations/${encodeURIComponent(invitationId)}/accept`,
    accessToken,
    { method: 'POST' }
  );
}

export async function declineClientPortalInvitation(accessToken: string, invitationId: string) {
  return apiJson<{ declined: boolean }>(
    `/api/client/invitations/${encodeURIComponent(invitationId)}/decline`,
    accessToken,
    { method: 'POST' }
  );
}

export async function markClientNotificationRead(accessToken: string, notificationId: string) {
  return apiJson<{ notification: ClientNotificationRecord }>(
    `/api/client/notifications/${encodeURIComponent(notificationId)}/read`,
    accessToken,
    { method: 'PATCH' }
  );
}

export async function markAllClientNotificationsRead(accessToken: string) {
  return apiJson<{ updated: boolean }>('/api/client/notifications/read-all', accessToken, {
    method: 'POST',
  });
}

// -----------------------------------------------------------------------------
// Tokenized Invitation Landing & Guest Access APIs
// -----------------------------------------------------------------------------
export async function inspectInvitationToken(token: string) {
  return apiJson<InvitationInspectionPayload>(
    `/api/invitations/${encodeURIComponent(token)}`,
    null
  );
}

export async function acceptInvitationToken(accessToken: string, token: string) {
  return apiJson<{ accepted: boolean; projectId: string; projectTitle: string }>(
    `/api/invitations/${encodeURIComponent(token)}/accept`,
    accessToken,
    { method: 'POST' }
  );
}

export async function declineInvitationToken(token: string) {
  return apiJson<{ declined: boolean }>(
    `/api/invitations/${encodeURIComponent(token)}/decline`,
    null,
    { method: 'POST' }
  );
}

export async function openInvitationAsGuest(token: string) {
  return apiJson<{ guestToken: string; projectId: string }>(
    `/api/invitations/${encodeURIComponent(token)}/open-guest`,
    null,
    { method: 'POST' }
  );
}

export async function verifyGuestAccessToken(
  token: string,
  factors?: { password?: string; email?: string; guestSessionToken?: string }
) {
  return apiJson<GuestAccessVerifyPayload>(
    `/api/guest-access/${encodeURIComponent(token)}/verify`,
    null,
    {
      method: 'POST',
      body: JSON.stringify(factors ?? {}),
    }
  );
}

export async function getGuestDeliverableDownloadUrl(
  token: string,
  fileId: string,
  guestSessionToken: string
) {
  return apiJson<{
    url: string;
    expiresAt: string;
    originalFilename: string;
    fileSizeBytes: number;
    sha256Checksum: string;
  }>(
    `/api/guest-access/${encodeURIComponent(token)}/files/${encodeURIComponent(fileId)}/download`,
    null,
    {
      headers: {
        'x-guest-session': guestSessionToken,
      },
    }
  );
}
