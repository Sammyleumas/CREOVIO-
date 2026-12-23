import type {
  ClientSelectionState,
  CreatorProofingSummary,
  ProjectSelectionSettings,
} from '../types/proofing';

export interface ProofingApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  status?: number;
  migrationRequired?: boolean;
}

async function parseJsonResponse<T>(res: Response): Promise<ProofingApiResult<T>> {
  const payload = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    migrationRequired?: boolean;
  };
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: payload?.error || `Request failed (${res.status})`,
      migrationRequired: Boolean(payload?.migrationRequired),
    };
  }
  return {
    ok: true,
    status: res.status,
    data: payload,
    migrationRequired: Boolean(payload?.migrationRequired),
  };
}

// =============================================================================
// Public Guest Token Proofing API
// =============================================================================
export async function fetchGuestProofingState(
  token: string,
  guestSessionToken?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = {};
  if (guestSessionToken) headers['x-guest-session'] = guestSessionToken;
  const res = await fetch(`/api/proofing/guest/${encodeURIComponent(token)}`, { headers });
  return parseJsonResponse<ClientSelectionState>(res);
}

export async function updateGuestProofingItem(
  token: string,
  fileId: string,
  body: { selected: boolean; note?: string | null },
  guestSessionToken?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (guestSessionToken) headers['x-guest-session'] = guestSessionToken;
  const res = await fetch(
    `/api/proofing/guest/${encodeURIComponent(token)}/items/${encodeURIComponent(fileId)}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify(body),
    }
  );
  return parseJsonResponse<ClientSelectionState>(res);
}

export async function submitGuestProofingSelection(
  token: string,
  clientLabel: string,
  guestSessionToken?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (guestSessionToken) headers['x-guest-session'] = guestSessionToken;
  const res = await fetch(`/api/proofing/guest/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ clientLabel }),
  });
  return parseJsonResponse<ClientSelectionState>(res);
}

// =============================================================================
// Public Slug Proofing API (/p/:slug & project_shares)
// =============================================================================
export async function fetchPublicSlugProofingState(
  slug: string,
  passcode?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = {};
  if (passcode) headers['x-share-passcode'] = passcode;
  const res = await fetch(`/api/proofing/public/${encodeURIComponent(slug)}`, { headers });
  return parseJsonResponse<ClientSelectionState>(res);
}

export async function updatePublicSlugProofingItem(
  slug: string,
  fileId: string,
  body: { selected: boolean; note?: string | null },
  passcode?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (passcode) headers['x-share-passcode'] = passcode;
  const res = await fetch(
    `/api/proofing/public/${encodeURIComponent(slug)}/items/${encodeURIComponent(fileId)}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify(body),
    }
  );
  return parseJsonResponse<ClientSelectionState>(res);
}

export async function submitPublicSlugProofingSelection(
  slug: string,
  clientLabel: string,
  passcode?: string | null
): Promise<ProofingApiResult<ClientSelectionState>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (passcode) headers['x-share-passcode'] = passcode;
  const res = await fetch(`/api/proofing/public/${encodeURIComponent(slug)}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ clientLabel }),
  });
  return parseJsonResponse<ClientSelectionState>(res);
}

// =============================================================================
// Creator Workspace Proofing API
// =============================================================================
export async function fetchCreatorProofingSummary(
  accessToken: string,
  projectId: string
): Promise<ProofingApiResult<CreatorProofingSummary>> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/proofing`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonResponse<CreatorProofingSummary>(res);
}

export async function updateCreatorProofingSettings(
  accessToken: string,
  projectId: string,
  settings: {
    selectionEnabled: boolean;
    maxSelects: number | null;
    allowNotes: boolean;
  }
): Promise<ProofingApiResult<ProjectSelectionSettings>> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/proofing/settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(settings),
  });
  return parseJsonResponse<ProjectSelectionSettings>(res);
}

export async function reopenClientSelectionSession(
  accessToken: string,
  projectId: string,
  sessionId: string
): Promise<ProofingApiResult<{ id: string; status: 'in_progress' }>> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/proofing/sessions/${encodeURIComponent(sessionId)}/reopen`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return parseJsonResponse<{ id: string; status: 'in_progress' }>(res);
}

export async function downloadCreatorProofingZip(
  accessToken: string,
  projectId: string,
  options?: { fileIds?: string[]; sessionId?: string }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/proofing/zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(options ?? {}),
    });

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: json.error || `ZIP download failed (${res.status})` };
    }

    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const filename = match?.[1] || 'client-selects.zip';
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ZIP download failed.' };
  }
}

// =============================================================================
// Safe CSV Export (Neutralizes spreadsheet formula injection)
// =============================================================================
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadProofingCsv(
  projectTitle: string,
  rows: Array<{
    filename: string;
    clientLabel: string;
    status: string;
    shareSource: string;
    note: string;
    selectedAt: string;
  }>
) {
  const header = ['Filename', 'Client', 'Status', 'Link Type', 'Note', 'Selected At'];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [r.filename, r.clientLabel, r.status, r.shareSource, r.note, r.selectedAt]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName =
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'project';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName}-client-selects.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
