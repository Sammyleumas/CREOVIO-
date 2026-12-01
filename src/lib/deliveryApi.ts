import type {
  ClientDeliveryStatusPayload,
  CreatorDeliverySettingsBundle,
  DownloadPermissionMode,
  DownloadRecordItem,
  FileDownloadSettingsRecord,
  ProjectDownloadSettingsRecord,
} from '../types/delivery';

async function deliveryJson<T>(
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

export async function fetchProjectDeliverySettings(accessToken: string, projectId: string) {
  return deliveryJson<CreatorDeliverySettingsBundle>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/settings`,
    accessToken
  );
}

export async function updateProjectDeliverySettings(
  accessToken: string,
  projectId: string,
  payload: {
    downloadsEnabled: boolean;
    defaultPermissionMode: DownloadPermissionMode;
    approvalRequired: boolean;
    paymentRequired: boolean;
    zipDownloadEnabled: boolean;
    defaultExpiration: string | null;
    deliveryInstructions: string | null;
    paymentAmountKobo?: number;
    paymentCurrency?: string;
    paymentDescription?: string | null;
    syncVisibleFiles?: boolean;
  }
) {
  return deliveryJson<{ projectSettings: ProjectDownloadSettingsRecord }>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/settings`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateFileDeliverySettings(
  accessToken: string,
  projectId: string,
  fileId: string,
  payload: {
    overrideProjectDefault: boolean;
    downloadsEnabled: boolean;
    permissionMode: DownloadPermissionMode;
    approvalRequired: boolean;
    paymentRequired: boolean;
    expiresAt: string | null;
    makeVisibleToClient?: boolean;
  }
) {
  return deliveryJson<{ fileSettings: FileDownloadSettingsRecord }>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/settings`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export async function renewProjectDownloadAccess(
  accessToken: string,
  projectId: string,
  payload: {
    fileId?: string | null;
    extendDays?: number;
    newExpiresAt?: string | null;
    clearExpiration?: boolean;
    reenableDownloads?: boolean;
  }
) {
  return deliveryJson<{ renewed: boolean; expiresAt: string | null }>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/renew-access`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchProjectDownloadHistory(
  accessToken: string,
  projectId: string,
  filters?: {
    fileId?: string;
    status?: 'allowed' | 'denied' | '';
    method?: 'individual' | 'zip' | '';
  }
) {
  const params = new URLSearchParams();
  if (filters?.fileId) params.set('fileId', filters.fileId);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.method) params.set('method', filters.method);
  const qs = params.toString() ? `?${params.toString()}` : '';

  return deliveryJson<{ records: DownloadRecordItem[] }>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/history${qs}`,
    accessToken
  );
}

export async function verifyDeliverableIntegrity(
  accessToken: string,
  projectId: string,
  fileId: string
) {
  return deliveryJson<{
    verified: boolean;
    expectedSha256: string;
    actualSha256: string;
    expectedBytes: number;
    actualBytes: number;
    verifiedAt: string;
  }>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/integrity`,
    accessToken
  );
}

export async function fetchClientDeliveryStatus(accessToken: string, projectId: string) {
  return deliveryJson<ClientDeliveryStatusPayload>(
    `/api/delivery/projects/${encodeURIComponent(projectId)}/client-status`,
    accessToken
  );
}

async function triggerBlobDownload(response: Response, fallbackName: string): Promise<void> {
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}

export async function downloadClientSelectedZip(
  accessToken: string,
  projectId: string,
  fileIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/delivery/projects/${encodeURIComponent(projectId)}/zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ fileIds }),
    });

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: json.error || `ZIP download failed (${res.status})` };
    }

    await triggerBlobDownload(res, 'creovio-deliverables.zip');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ZIP download failed.' };
  }
}

export async function downloadGuestSelectedZip(
  token: string,
  guestSessionToken: string,
  fileIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/delivery/guest/${encodeURIComponent(token)}/zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(guestSessionToken ? { 'x-guest-session': guestSessionToken } : {}),
      },
      body: JSON.stringify({ fileIds }),
    });

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: json.error || `Guest ZIP download failed (${res.status})` };
    }

    await triggerBlobDownload(res, 'creovio-deliverables.zip');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Guest ZIP download failed.' };
  }
}
