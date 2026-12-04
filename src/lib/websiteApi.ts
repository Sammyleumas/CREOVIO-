import type {
  ProjectWebsiteBundle,
  ProjectWebsiteRecord,
  PublicWebsitePayload,
  WebsiteBrandProfile,
  WebsiteLayoutSettings,
  WebsiteMediaRecord,
  WebsiteMediaRole,
  WebsitePublicationLogRecord,
  WebsiteSectionRecord,
  WebsiteSeoSettings,
  WebsiteTemplateType,
  WebsiteThemeSettings,
} from '../types/websiteBuilder';

export async function fetchProjectWebsiteBundle(
  accessToken: string,
  projectId: string
): Promise<{ data?: ProjectWebsiteBundle; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await res.json().catch(() => ({}))) as ProjectWebsiteBundle & { error?: string };
  if (!res.ok) {
    return { error: json.error || 'Failed to load project website.' };
  }
  return { data: json };
}

export async function initializeProjectWebsite(
  accessToken: string,
  projectId: string,
  payload: {
    templateType: WebsiteTemplateType;
    websiteTitle: string;
    websiteDescription: string;
    slug?: string;
    themeSettings: WebsiteThemeSettings;
    layoutSettings: WebsiteLayoutSettings;
    seoSettings: WebsiteSeoSettings;
    brandProfile: WebsiteBrandProfile;
    sections: WebsiteSectionRecord[];
  }
): Promise<{ data?: ProjectWebsiteBundle; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as ProjectWebsiteBundle & { error?: string };
  if (!res.ok) {
    return { error: json.error || 'Failed to create project website.' };
  }
  return { data: json };
}

export async function saveProjectWebsiteDraft(
  accessToken: string,
  projectId: string,
  payload: {
    websiteTitle?: string;
    websiteDescription?: string;
    slug?: string;
    websiteStatus?: 'draft' | 'ready_to_publish';
    themeSettings?: WebsiteThemeSettings;
    layoutSettings?: WebsiteLayoutSettings;
    seoSettings?: WebsiteSeoSettings;
    brandProfile?: WebsiteBrandProfile;
  }
): Promise<{ website?: ProjectWebsiteRecord; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    website?: ProjectWebsiteRecord;
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to save website draft.' };
  }
  return { website: json.website };
}

export async function saveProjectWebsiteSections(
  accessToken: string,
  projectId: string,
  sections: WebsiteSectionRecord[]
): Promise<{ sections?: WebsiteSectionRecord[]; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website/sections`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ sections }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    sections?: WebsiteSectionRecord[];
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to save website sections.' };
  }
  return { sections: json.sections };
}

export async function switchProjectWebsiteTemplate(
  accessToken: string,
  projectId: string,
  payload: {
    templateType: WebsiteTemplateType;
    themeSettings: WebsiteThemeSettings;
    layoutSettings: WebsiteLayoutSettings;
    sections: WebsiteSectionRecord[];
  }
): Promise<{
  website?: ProjectWebsiteRecord;
  sections?: WebsiteSectionRecord[];
  error?: string;
}> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website/switch-template`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    website?: ProjectWebsiteRecord;
    sections?: WebsiteSectionRecord[];
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to switch template.' };
  }
  return { website: json.website, sections: json.sections };
}

export async function attachWebsiteMedia(
  accessToken: string,
  projectId: string,
  payload: {
    fileId: string;
    sectionId?: string | null;
    mediaRole: WebsiteMediaRole;
    caption?: string;
  }
): Promise<{ mediaItem?: WebsiteMediaRecord; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website/media`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    mediaItem?: WebsiteMediaRecord;
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to attach media file.' };
  }
  return { mediaItem: json.mediaItem };
}

export async function removeWebsiteMedia(
  accessToken: string,
  projectId: string,
  mediaId: string
): Promise<{ removed?: boolean; error?: string }> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/website/media/${encodeURIComponent(mediaId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const json = (await res.json().catch(() => ({}))) as { removed?: boolean; error?: string };
  if (!res.ok) {
    return { error: json.error || 'Failed to remove media attachment.' };
  }
  return { removed: true };
}

export async function checkWebsiteSlugAvailability(
  accessToken: string,
  projectId: string,
  slug: string
): Promise<{ available: boolean; slug?: string; reason?: string | null }> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/website/check-slug?slug=${encodeURIComponent(slug)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    return { available: false, reason: 'Unable to validate slug right now.' };
  }
  return (await res.json()) as { available: boolean; slug?: string; reason?: string | null };
}

export async function publishProjectWebsite(
  accessToken: string,
  projectId: string,
  notes?: string
): Promise<{
  website?: ProjectWebsiteRecord;
  publicationLogs?: WebsitePublicationLogRecord[];
  publicPath?: string;
  error?: string;
}> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website/publish`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ notes }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    website?: ProjectWebsiteRecord;
    publicationLogs?: WebsitePublicationLogRecord[];
    publicPath?: string;
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to publish website.' };
  }
  return json;
}

export async function unpublishProjectWebsite(
  accessToken: string,
  projectId: string
): Promise<{
  website?: ProjectWebsiteRecord;
  publicationLogs?: WebsitePublicationLogRecord[];
  error?: string;
}> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/website/unpublish`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await res.json().catch(() => ({}))) as {
    website?: ProjectWebsiteRecord;
    publicationLogs?: WebsitePublicationLogRecord[];
    error?: string;
  };
  if (!res.ok) {
    return { error: json.error || 'Failed to unpublish website.' };
  }
  return json;
}

export async function fetchPublicPublishedWebsite(
  slug: string
): Promise<{ data?: PublicWebsitePayload; status: number; error?: string }> {
  const res = await fetch(`/api/public/websites/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return { status: res.status, error: json.error || 'Published website not found.' };
  }
  const data = (await res.json()) as PublicWebsitePayload;
  return { status: 200, data };
}

export async function downloadPublicProjectZip(
  slug: string,
  fileIds?: string[],
  passcode?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/public/projects/${encodeURIComponent(slug)}/download-zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(passcode ? { 'x-share-passcode': passcode } : {}),
      },
      body: JSON.stringify({ fileIds: fileIds && fileIds.length > 0 ? fileIds : undefined }),
    });

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: json.error || `ZIP download failed (${res.status})` };
    }

    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const filename = match?.[1] || `${slug}-deliverables.zip`;

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ZIP download failed.' };
  }
}

