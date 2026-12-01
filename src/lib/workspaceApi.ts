import { supabase } from './supabase';
import type {
  ClientRecord,
  CreativeProfession,
  DashboardSnapshot,
  DefaultProjectSettings,
  ProjectRecord,
  ProjectStatus,
  ProjectTemplate,
  ProjectVisibility,
  TeamGovernanceSettings,
  TemplateCategory,
  Workspace,
  WorkspaceMember,
  WorkspaceStats,
} from '../types/database';
import { SYSTEM_TEMPLATE_FALLBACKS } from '../types/database';

export interface WorkspaceSettingsPayload {
  fullName: string;
  avatarUrl: string | null;
  studioName: string;
  slug: string;
  tagline: string;
  description: string;
  profession: CreativeProfession;
  contactEmail: string;
  contactPhone: string;
  websiteUrl: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  logoUrl: string | null;
  defaultProjectSettings?: DefaultProjectSettings;
  teamSettings?: TeamGovernanceSettings;
}

export interface ProjectMutationPayload {
  title: string;
  description?: string;
  brief?: string | null;
  terms?: string | null;
  template_category: TemplateCategory;
  template_id?: string | null;
  template_slug?: string | null;
  client_id?: string | null;
  cover_image_url?: string | null;
  status?: ProjectStatus;
  start_date?: string | null;
  deadline?: string | null;
  revision_limit?: number;
  visibility?: ProjectVisibility;
  assigned_member_ids?: string[];
}

export interface ClientMutationPayload {
  full_name: string;
  email: string;
  phone?: string | null;
  company_name?: string | null;
  notes?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function apiFetch<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<{ data?: T; fallbackToClient: boolean; error?: string; status?: number }> {
  try {
    const res = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(options.headers || {}),
      },
    });

    if (res.status === 503) {
      return { fallbackToClient: true, status: 503 };
    }

    const payload = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      return {
        fallbackToClient: false,
        status: res.status,
        error: payload.error || `Request failed (${res.status})`,
      };
    }

    return { data: payload, fallbackToClient: false, status: res.status };
  } catch {
    return { fallbackToClient: true };
  }
}

export async function fetchDashboardSnapshot(
  accessToken: string,
  workspaceId: string
): Promise<{ data?: DashboardSnapshot; error?: string }> {
  const apiRes = await apiFetch<DashboardSnapshot>('/api/workspace/dashboard', accessToken);
  if (apiRes.data) return { data: apiRes.data };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to load dashboard.' };

  if (!supabase) {
    return { error: 'Supabase is not configured.' };
  }

  const [
    { data: projects, error: pErr },
    { data: storage },
    { count: clientCount },
    { data: activity },
    { data: messages },
  ] = await Promise.all([
    supabase
      .from('projects')
      .select('*, client:clients(id, full_name, company_name, email)')
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false }),
    supabase.from('storage_usage').select('total_bytes').eq('workspace_id', workspaceId).maybeSingle(),
    supabase.from('clients').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
    supabase
      .from('project_activity')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('messages')
      .select('id, project_id, sender_name, sender_role, body, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  if (pErr) return { error: pErr.message };

  const allProjects = (projects ?? []) as ProjectRecord[];
  const projectIds = allProjects.map((p) => p.id);
  const titleMap = new Map(allProjects.map((p) => [p.id, p.title]));

  let pendingRevisions: DashboardSnapshot['pendingRevisions'] = [];
  if (projectIds.length > 0) {
    const { data: revRows } = await supabase
      .from('revision_requests')
      .select('id, project_id, requested_by_name, round_number, description, status, created_at')
      .in('project_id', projectIds)
      .in('status', ['requested', 'in_progress', 'ready_for_review'])
      .order('created_at', { ascending: false })
      .limit(8);
    pendingRevisions = (revRows ?? []).map((r) => ({
      ...r,
      project_title: titleMap.get(r.project_id) || 'Project',
    })) as DashboardSnapshot['pendingRevisions'];
  }

  const stats: WorkspaceStats = {
    totalProjects: allProjects.length,
    activeProjects: allProjects.filter((p) =>
      ['in_progress', 'in_review', 'revision_requested', 'revision_in_progress'].includes(p.status)
    ).length,
    awaitingClientReview: allProjects.filter((p) => p.status === 'in_review').length,
    awaitingApproval: allProjects.filter((p) =>
      ['in_review', 'revision_in_progress'].includes(p.status)
    ).length,
    completedProjects: allProjects.filter((p) => ['approved', 'completed'].includes(p.status)).length,
    pendingRevisionsCount:
      pendingRevisions.length + allProjects.filter((p) => p.status === 'revision_requested').length,
    storageUsedBytes: Number(storage?.total_bytes ?? 0),
    totalClients: clientCount ?? 0,
  };

  return {
    data: {
      stats,
      recentProjects: allProjects.filter((p) => p.status !== 'archived').slice(0, 6),
      recentActivity: (activity ?? []).map((a) => ({
        ...a,
        project_title: titleMap.get(a.project_id),
      })),
      recentMessages: (messages ?? []).map((m) => ({
        ...m,
        project_title: titleMap.get(m.project_id),
      })),
      pendingRevisions,
    },
  };
}

export async function updateWorkspaceSettings(
  accessToken: string,
  userId: string,
  workspaceId: string,
  payload: WorkspaceSettingsPayload
): Promise<{ workspace?: Workspace; error?: string }> {
  const apiRes = await apiFetch<{ workspace: Workspace }>('/api/workspace/settings', accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (apiRes.data) return { workspace: apiRes.data.workspace };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to update workspace.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const { error: pErr } = await supabase
    .from('profiles')
    .update({
      full_name: payload.fullName.trim(),
      avatar_url: payload.avatarUrl,
      creative_profession: payload.profession,
      phone: payload.contactPhone.trim() || null,
    })
    .eq('id', userId);

  if (pErr) return { error: pErr.message };

  const wsPayload: Record<string, unknown> = {
    studio_name: payload.studioName.trim(),
    slug: payload.slug.trim().toLowerCase(),
    tagline: payload.tagline.trim(),
    description: payload.description.trim(),
    profession: payload.profession,
    contact_email: payload.contactEmail.trim() || null,
    contact_phone: payload.contactPhone.trim() || null,
    website_url: payload.websiteUrl.trim() || null,
    primary_color: payload.primaryColor,
    accent_color: payload.accentColor,
    background_color: payload.backgroundColor,
    logo_url: payload.logoUrl,
  };
  if (payload.defaultProjectSettings) {
    wsPayload.default_project_settings = payload.defaultProjectSettings;
  }
  if (payload.teamSettings) {
    wsPayload.team_settings = payload.teamSettings;
  }

  const { data: ws, error: wErr } = await supabase
    .from('workspaces')
    .update(wsPayload)
    .eq('id', workspaceId)
    .select('*')
    .single();

  if (wErr) return { error: wErr.message };
  return { workspace: ws as Workspace };
}

export async function fetchTemplates(
  accessToken: string
): Promise<{ templates: ProjectTemplate[] }> {
  const apiRes = await apiFetch<{ templates: ProjectTemplate[] }>('/api/templates', accessToken);
  if (apiRes.data && apiRes.data.templates.length > 0) {
    return { templates: apiRes.data.templates };
  }

  if (supabase) {
    const { data } = await supabase
      .from('project_templates')
      .select('*')
      .order('created_at', { ascending: true });
    if (data && data.length > 0) {
      return { templates: data as ProjectTemplate[] };
    }
  }

  return { templates: SYSTEM_TEMPLATE_FALLBACKS };
}

export async function fetchProjects(
  accessToken: string,
  workspaceId: string
): Promise<{ projects: ProjectRecord[]; error?: string }> {
  const apiRes = await apiFetch<{ projects: ProjectRecord[] }>('/api/projects', accessToken);
  if (apiRes.data) return { projects: apiRes.data.projects };
  if (!apiRes.fallbackToClient) return { projects: [], error: apiRes.error };

  if (!supabase) return { projects: [], error: 'Supabase is not configured.' };

  const { data, error } = await supabase
    .from('projects')
    .select('*, client:clients(id, full_name, company_name, email)')
    .eq('workspace_id', workspaceId)
    .order('updated_at', { ascending: false });

  if (error) return { projects: [], error: error.message };
  return { projects: (data ?? []) as ProjectRecord[] };
}

export async function fetchProjectDetail(
  accessToken: string,
  projectId: string
): Promise<{
  project?: ProjectRecord;
  activity?: DashboardSnapshot['recentActivity'];
  revisions?: DashboardSnapshot['pendingRevisions'];
  error?: string;
}> {
  const apiRes = await apiFetch<{
    project: ProjectRecord;
    activity: DashboardSnapshot['recentActivity'];
    revisions: DashboardSnapshot['pendingRevisions'];
  }>(`/api/projects/${projectId}`, accessToken);
  if (apiRes.data) return apiRes.data;
  if (!apiRes.fallbackToClient) return { error: apiRes.error };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const [{ data: project, error }, { data: activity }, { data: revisions }] = await Promise.all([
    supabase
      .from('projects')
      .select('*, client:clients(id, full_name, company_name, email, phone)')
      .eq('id', projectId)
      .maybeSingle(),
    supabase
      .from('project_activity')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('revision_requests')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false }),
  ]);

  if (error) return { error: error.message };
  if (!project) return { error: 'Project not found.' };
  return {
    project: project as ProjectRecord,
    activity: (activity ?? []) as DashboardSnapshot['recentActivity'],
    revisions: (revisions ?? []) as DashboardSnapshot['pendingRevisions'],
  };
}

export async function createProject(
  accessToken: string,
  userId: string,
  actorName: string,
  workspaceId: string,
  payload: ProjectMutationPayload
): Promise<{ project?: ProjectRecord; error?: string }> {
  const apiRes = await apiFetch<{ project: ProjectRecord }>('/api/projects', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (apiRes.data) return { project: apiRes.data.project };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to create project.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  let resolvedTemplateId =
    payload.template_id && UUID_RE.test(payload.template_id) ? payload.template_id : null;
  if (!resolvedTemplateId && payload.template_slug) {
    const { data: tpl } = await supabase
      .from('project_templates')
      .select('id')
      .eq('slug', payload.template_slug)
      .maybeSingle();
    if (tpl?.id) resolvedTemplateId = tpl.id;
  }

  const { data: created, error } = await supabase
    .from('projects')
    .insert({
      workspace_id: workspaceId,
      created_by: userId,
      client_id: payload.client_id || null,
      template_id: resolvedTemplateId,
      template_category: payload.template_category,
      title: payload.title.trim(),
      description: (payload.description || '').trim(),
      brief: payload.brief?.trim() || null,
      terms: payload.terms?.trim() || null,
      cover_image_url: payload.cover_image_url || null,
      status: payload.status || 'draft',
      start_date: payload.start_date || null,
      deadline: payload.deadline || null,
      revision_limit: payload.revision_limit ?? 3,
      visibility: payload.visibility || 'private',
      assigned_member_ids: payload.assigned_member_ids ?? [],
    })
    .select('*, client:clients(id, full_name, company_name, email)')
    .single();

  if (error || !created) return { error: error?.message || 'Failed to create project.' };

  await supabase.from('download_policies').upsert(
    {
      project_id: created.id,
      policy_mode: 'after_approval',
      updated_by: userId,
    },
    { onConflict: 'project_id' }
  );

  await supabase.from('project_activity').insert({
    project_id: created.id,
    workspace_id: workspaceId,
    actor_user_id: userId,
    actor_name: actorName,
    action_type: 'project_created',
    summary: `Created project "${created.title}"`,
  });

  return { project: created as ProjectRecord };
}

export async function updateProject(
  accessToken: string,
  userId: string,
  actorName: string,
  workspaceId: string,
  projectId: string,
  payload: Partial<ProjectMutationPayload>
): Promise<{ project?: ProjectRecord; error?: string }> {
  const apiRes = await apiFetch<{ project: ProjectRecord }>(`/api/projects/${projectId}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (apiRes.data) return { project: apiRes.data.project };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to update project.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const cleanUpdates: Record<string, unknown> = { ...payload };
  delete cleanUpdates.template_slug;
  if (payload.status === 'archived') {
    cleanUpdates.archived_at = new Date().toISOString();
  } else if (payload.status) {
    cleanUpdates.archived_at = null;
  }

  const { data: updated, error } = await supabase
    .from('projects')
    .update(cleanUpdates)
    .eq('id', projectId)
    .eq('workspace_id', workspaceId)
    .select('*, client:clients(id, full_name, company_name, email)')
    .single();

  if (error || !updated) return { error: error?.message || 'Failed to update project.' };

  await supabase.from('project_activity').insert({
    project_id: updated.id,
    workspace_id: workspaceId,
    actor_user_id: userId,
    actor_name: actorName,
    action_type: payload.status ? 'status_changed' : 'project_updated',
    summary: payload.status
      ? `Updated status of "${updated.title}" to ${payload.status.replace(/_/g, ' ')}`
      : `Updated project details for "${updated.title}"`,
  });

  return { project: updated as ProjectRecord };
}

export async function duplicateProject(
  accessToken: string,
  userId: string,
  actorName: string,
  workspaceId: string,
  source: ProjectRecord
): Promise<{ project?: ProjectRecord; error?: string }> {
  const apiRes = await apiFetch<{ project: ProjectRecord }>(
    `/api/projects/${source.id}/duplicate`,
    accessToken,
    { method: 'POST' }
  );
  if (apiRes.data) return { project: apiRes.data.project };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to duplicate project.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const { data: duplicated, error } = await supabase
    .from('projects')
    .insert({
      workspace_id: workspaceId,
      created_by: userId,
      client_id: source.client_id,
      template_id: source.template_id,
      template_category: source.template_category,
      title: `Copy of ${source.title}`.slice(0, 140),
      description: source.description,
      brief: source.brief,
      terms: source.terms,
      cover_image_url: source.cover_image_url,
      status: 'draft',
      start_date: source.start_date,
      deadline: source.deadline,
      revision_limit: source.revision_limit,
      revisions_used: 0,
      visibility: source.visibility,
      assigned_member_ids: source.assigned_member_ids ?? [],
    })
    .select('*, client:clients(id, full_name, company_name, email)')
    .single();

  if (error || !duplicated) return { error: error?.message || 'Failed to duplicate project.' };

  await supabase.from('project_activity').insert({
    project_id: duplicated.id,
    workspace_id: workspaceId,
    actor_user_id: userId,
    actor_name: actorName,
    action_type: 'project_duplicated',
    summary: `Duplicated "${source.title}" as "${duplicated.title}"`,
  });

  return { project: duplicated as ProjectRecord };
}

export async function deleteProject(
  accessToken: string,
  workspaceId: string,
  projectId: string
): Promise<{ error?: string }> {
  const apiRes = await apiFetch<{ deleted: boolean }>(`/api/projects/${projectId}`, accessToken, {
    method: 'DELETE',
  });
  if (apiRes.data?.deleted) return {};
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to delete project.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', projectId)
    .eq('workspace_id', workspaceId);
  if (error) return { error: error.message };
  return {};
}

export async function fetchClients(
  accessToken: string,
  workspaceId: string
): Promise<{ clients: ClientRecord[]; error?: string }> {
  const apiRes = await apiFetch<{ clients: ClientRecord[] }>('/api/clients', accessToken);
  if (apiRes.data) return { clients: apiRes.data.clients };
  if (!apiRes.fallbackToClient) return { clients: [], error: apiRes.error };

  if (!supabase) return { clients: [], error: 'Supabase is not configured.' };

  const [{ data: clients, error }, { data: projects }] = await Promise.all([
    supabase
      .from('clients')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false }),
    supabase
      .from('projects')
      .select('id, title, status, template_category, deadline, client_id')
      .eq('workspace_id', workspaceId),
  ]);

  if (error) return { clients: [], error: error.message };

  const map = new Map<string, ClientRecord['projects']>();
  for (const proj of projects ?? []) {
    if (!proj.client_id) continue;
    const list = map.get(proj.client_id) ?? [];
    list.push({
      id: proj.id,
      title: proj.title,
      status: proj.status as ProjectStatus,
      template_category: proj.template_category as TemplateCategory,
      deadline: proj.deadline,
    });
    map.set(proj.client_id, list);
  }

  return {
    clients: ((clients ?? []) as ClientRecord[]).map((c) => ({
      ...c,
      projects: map.get(c.id) ?? [],
    })),
  };
}

export async function createClient(
  accessToken: string,
  workspaceId: string,
  payload: ClientMutationPayload
): Promise<{ client?: ClientRecord; error?: string }> {
  const apiRes = await apiFetch<{ client: ClientRecord }>('/api/clients', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (apiRes.data) return { client: apiRes.data.client };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to add client.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const normalizedEmail = payload.email.trim().toLowerCase();
  const { data: existing } = await supabase
    .from('clients')
    .select('id, full_name, email')
    .eq('workspace_id', workspaceId)
    .ilike('email', normalizedEmail)
    .maybeSingle();

  if (existing) {
    return {
      error: `A client with email "${existing.email}" (${existing.full_name}) already exists in this workspace.`,
    };
  }

  const { data: created, error } = await supabase
    .from('clients')
    .insert({
      workspace_id: workspaceId,
      full_name: payload.full_name.trim(),
      email: normalizedEmail,
      phone: payload.phone?.trim() || null,
      company_name: payload.company_name?.trim() || null,
      notes: payload.notes?.trim() || null,
    })
    .select('*')
    .single();

  if (error || !created) return { error: error?.message || 'Failed to add client.' };
  return { client: { ...(created as ClientRecord), projects: [] } };
}

export async function updateClient(
  accessToken: string,
  workspaceId: string,
  clientId: string,
  payload: Partial<ClientMutationPayload> & { assignProjectId?: string }
): Promise<{ client?: ClientRecord; error?: string }> {
  const apiRes = await apiFetch<{ client: ClientRecord }>(`/api/clients/${clientId}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (apiRes.data) return { client: apiRes.data.client };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to update client.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const updates: Record<string, unknown> = {};
  if (payload.full_name !== undefined) updates.full_name = payload.full_name.trim();
  if (payload.email !== undefined) updates.email = payload.email.trim().toLowerCase();
  if (payload.phone !== undefined) updates.phone = payload.phone?.trim() || null;
  if (payload.company_name !== undefined) updates.company_name = payload.company_name?.trim() || null;
  if (payload.notes !== undefined) updates.notes = payload.notes?.trim() || null;

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase
      .from('clients')
      .update(updates)
      .eq('id', clientId)
      .eq('workspace_id', workspaceId);
    if (error) return { error: error.message };
  }

  if (payload.assignProjectId) {
    await supabase
      .from('projects')
      .update({ client_id: clientId })
      .eq('id', payload.assignProjectId)
      .eq('workspace_id', workspaceId);
  }

  const { clients, error } = await fetchClients(accessToken, workspaceId);
  if (error) return { error };
  const updated = clients.find((c) => c.id === clientId);
  return { client: updated };
}

export async function deleteClient(
  accessToken: string,
  workspaceId: string,
  clientId: string
): Promise<{ error?: string }> {
  const apiRes = await apiFetch<{ deleted: boolean }>(`/api/clients/${clientId}`, accessToken, {
    method: 'DELETE',
  });
  if (apiRes.data?.deleted) return {};
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to delete client.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const { error } = await supabase
    .from('clients')
    .delete()
    .eq('id', clientId)
    .eq('workspace_id', workspaceId);
  if (error) return { error: error.message };
  return {};
}

export async function inviteClientByEmail(
  accessToken: string,
  workspaceId: string,
  clientId: string
): Promise<{ invited: boolean; note: string; client?: ClientRecord; error?: string }> {
  const apiRes = await apiFetch<{
    invited: boolean;
    note: string;
    client: ClientRecord;
  }>(`/api/clients/${clientId}/invite`, accessToken, { method: 'POST' });

  if (apiRes.data) {
    return { invited: true, note: apiRes.data.note, client: apiRes.data.client };
  }
  if (!apiRes.fallbackToClient) {
    return { invited: false, note: '', error: apiRes.error || 'Failed to invite client.' };
  }

  if (!supabase) {
    return { invited: false, note: '', error: 'Supabase is not configured.' };
  }

  const { data: updated, error } = await supabase
    .from('clients')
    .update({
      invite_status: 'invited',
      invited_at: new Date().toISOString(),
    })
    .eq('id', clientId)
    .eq('workspace_id', workspaceId)
    .select('*')
    .single();

  if (error) return { invited: false, note: '', error: error.message };
  return {
    invited: true,
    note: 'Invitation status recorded. Connect SUPABASE_SERVICE_ROLE_KEY on the server to dispatch automated Auth email invites.',
    client: updated as ClientRecord,
  };
}

export async function fetchTeamMembers(
  accessToken: string,
  workspaceId: string
): Promise<{ members: WorkspaceMember[]; error?: string }> {
  const apiRes = await apiFetch<{ members: WorkspaceMember[] }>('/api/workspace/team', accessToken);
  if (apiRes.data) return { members: apiRes.data.members };
  if (!apiRes.fallbackToClient) return { members: [], error: apiRes.error };

  if (!supabase) return { members: [], error: 'Supabase is not configured.' };
  const { data, error } = await supabase
    .from('workspace_members')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true });
  if (error) return { members: [], error: error.message };
  return { members: (data ?? []) as WorkspaceMember[] };
}

export async function addTeamMember(
  accessToken: string,
  workspaceId: string,
  userId: string,
  email: string,
  role: 'admin' | 'editor' | 'viewer'
): Promise<{ member?: WorkspaceMember; error?: string }> {
  const apiRes = await apiFetch<{ member: WorkspaceMember }>('/api/workspace/team', accessToken, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  });
  if (apiRes.data) return { member: apiRes.data.member };
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to invite team member.' };

  if (!supabase) return { error: 'Supabase is not configured.' };

  const { data: member, error } = await supabase
    .from('workspace_members')
    .upsert(
      {
        workspace_id: workspaceId,
        invited_email: email.trim().toLowerCase(),
        role,
        status: 'pending',
        invited_by: userId,
      },
      { onConflict: 'workspace_id,invited_email' }
    )
    .select('*')
    .single();

  if (error) return { error: error.message };
  return { member: member as WorkspaceMember };
}

export async function removeTeamMember(
  accessToken: string,
  workspaceId: string,
  memberId: string
): Promise<{ error?: string }> {
  const apiRes = await apiFetch<{ deleted: boolean }>(
    `/api/workspace/team/${memberId}`,
    accessToken,
    { method: 'DELETE' }
  );
  if (apiRes.data?.deleted) return {};
  if (!apiRes.fallbackToClient) return { error: apiRes.error || 'Failed to remove team member.' };

  if (!supabase) return { error: 'Supabase is not configured.' };
  const { error } = await supabase
    .from('workspace_members')
    .delete()
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
    .neq('role', 'owner');
  if (error) return { error: error.message };
  return {};
}
