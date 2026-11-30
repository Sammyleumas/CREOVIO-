import type { SupabaseClient } from '@supabase/supabase-js';

export type WorkspaceMemberRole = 'owner' | 'admin' | 'project_manager' | 'editor' | 'viewer';
export type EffectiveWorkspaceRole = WorkspaceMemberRole | 'super_admin';
export type AssignmentRole = 'project_manager' | 'editor' | 'viewer';
export type ActivityCategory =
  | 'project'
  | 'file'
  | 'collaboration'
  | 'team'
  | 'client'
  | 'security'
  | 'settings';

export interface WorkspaceMemberContext {
  workspace: Record<string, unknown>;
  workspaceId: string;
  role: EffectiveWorkspaceRole;
  isOwner: boolean;
  isSuperAdmin: boolean;
  canAccessAllProjects: boolean;
  canManageTeam: boolean;
  canManageWorkspaceSettings: boolean;
  canManageClients: boolean;
  assignedProjectIds: string[];
  memberRecord: Record<string, unknown> | null;
}

export interface ProjectTeamAccessContext {
  project: Record<string, unknown>;
  workspace: Record<string, unknown>;
  workspaceId: string;
  workspaceRole: EffectiveWorkspaceRole;
  assignmentRole: AssignmentRole | null;
  effectiveRole: EffectiveWorkspaceRole;
  canView: boolean;
  canEdit: boolean;
  canManageProject: boolean;
  canManageFiles: boolean;
  canManageDelivery: boolean;
  canManageTeam: boolean;
  canViewAnalytics: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeAppOrigin(rawHeaderOrigin?: string): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (rawHeaderOrigin && /^https?:\/\//i.test(rawHeaderOrigin)) {
    return rawHeaderOrigin.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export async function resolveActorDisplayName(
  client: SupabaseClient,
  userId: string,
  fallbackEmail = ''
): Promise<string> {
  const [{ data: profile }, { data: clientProfile }] = await Promise.all([
    client.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    client.from('client_profiles').select('full_name').eq('user_id', userId).maybeSingle(),
  ]);
  const name =
    (typeof profile?.full_name === 'string' && profile.full_name.trim()) ||
    (typeof clientProfile?.full_name === 'string' && clientProfile.full_name.trim()) ||
    fallbackEmail.split('@')[0] ||
    'Team Member';
  return name.slice(0, 100);
}

/**
 * Resolves the user's primary workspace (owner or active team member) along with
 * exact RBAC permissions and assigned project IDs.
 */
export async function resolveWorkspaceMemberContext(
  client: SupabaseClient,
  userId: string
): Promise<WorkspaceMemberContext | null> {
  const [{ data: profile }, { data: ownedWs }] = await Promise.all([
    client.from('profiles').select('id, role, full_name, email').eq('id', userId).maybeSingle(),
    client
      .from('workspaces')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  const isSuperAdmin = profile?.role === 'super_admin';

  let workspace = ownedWs as Record<string, unknown> | null;
  let memberRecord: Record<string, unknown> | null = null;
  let role: EffectiveWorkspaceRole | null = null;

  if (workspace) {
    role = 'owner';
    const { data: ownerMember } = await client
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', String(workspace.id))
      .eq('user_id', userId)
      .maybeSingle();
    memberRecord = (ownerMember as Record<string, unknown> | null) ?? null;
  } else {
    const { data: activeMembership } = await client
      .from('workspace_members')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (activeMembership?.workspace_id) {
      const { data: memberWs } = await client
        .from('workspaces')
        .select('*')
        .eq('id', activeMembership.workspace_id)
        .maybeSingle();
      if (memberWs) {
        workspace = memberWs as Record<string, unknown>;
        memberRecord = activeMembership as Record<string, unknown>;
        const rawRole = String(activeMembership.role || 'editor');
        role = (['owner', 'admin', 'project_manager', 'editor', 'viewer'].includes(rawRole)
          ? rawRole
          : 'editor') as EffectiveWorkspaceRole;
      }
    }
  }

  if (!workspace || !role) {
    return null;
  }

  const workspaceId = String(workspace.id);
  const isOwner = workspace.owner_id === userId || role === 'owner';
  if (isSuperAdmin && !isOwner) {
    role = 'super_admin';
  }

  // Non-blocking activity timestamp ping for team roster presence
  if (memberRecord?.id) {
    const lastActive = memberRecord.last_active_at
      ? new Date(String(memberRecord.last_active_at)).getTime()
      : 0;
    if (Date.now() - lastActive > 5 * 60 * 1000) {
      void client
        .from('workspace_members')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', String(memberRecord.id));
    }
  }

  const canAccessAllProjects = isOwner || role === 'admin' || role === 'super_admin';
  const assignedSet = new Set<string>();

  if (!canAccessAllProjects) {
    const [{ data: ptaRows }, { data: wsProjects }] = await Promise.all([
      client
        .from('project_team_assignments')
        .select('project_id')
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId),
      client
        .from('projects')
        .select('id, assigned_member_ids')
        .eq('workspace_id', workspaceId),
    ]);

    for (const row of ptaRows ?? []) {
      if (row.project_id) assignedSet.add(String(row.project_id));
    }
    const memberRowId = memberRecord?.id ? String(memberRecord.id) : null;
    for (const proj of wsProjects ?? []) {
      const list = Array.isArray(proj.assigned_member_ids)
        ? proj.assigned_member_ids.map(String)
        : [];
      if (list.includes(userId) || (memberRowId && list.includes(memberRowId))) {
        assignedSet.add(String(proj.id));
      }
    }
  }

  return {
    workspace,
    workspaceId,
    role,
    isOwner,
    isSuperAdmin,
    canAccessAllProjects,
    canManageTeam: isOwner || role === 'admin' || isSuperAdmin,
    canManageWorkspaceSettings: isOwner || role === 'admin' || isSuperAdmin,
    canManageClients:
      isOwner || role === 'admin' || role === 'project_manager' || isSuperAdmin,
    assignedProjectIds: Array.from(assignedSet),
    memberRecord,
  };
}

/**
 * Resolves a creator/team user's exact permissions for a specific project.
 * Enforces strict project assignment isolation for project_manager, editor, and viewer,
 * and strictly prevents viewers from performing any write/manage action.
 */
export async function resolveProjectTeamAccess(
  client: SupabaseClient,
  projectId: string,
  userId: string
): Promise<ProjectTeamAccessContext | null> {
  if (!UUID_RE.test(projectId)) return null;

  const { data: project } = await client
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle();

  if (!project) return null;

  const workspaceId = String(project.workspace_id);
  const [{ data: workspace }, { data: profile }, { data: membership }, { data: pta }] =
    await Promise.all([
      client.from('workspaces').select('*').eq('id', workspaceId).maybeSingle(),
      client.from('profiles').select('role').eq('id', userId).maybeSingle(),
      client
        .from('workspace_members')
        .select('id, role, status')
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle(),
      client
        .from('project_team_assignments')
        .select('assignment_role')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

  if (!workspace) return null;

  const isOwner = workspace.owner_id === userId;
  const isSuperAdmin = profile?.role === 'super_admin';

  let workspaceRole: EffectiveWorkspaceRole | null = null;
  if (isOwner) workspaceRole = 'owner';
  else if (isSuperAdmin) workspaceRole = 'super_admin';
  else if (
    membership?.status === 'active' &&
    ['owner', 'admin', 'project_manager', 'editor', 'viewer'].includes(String(membership.role))
  ) {
    workspaceRole = membership.role as EffectiveWorkspaceRole;
  }

  if (!workspaceRole) return null;

  const isWorkspaceWide =
    workspaceRole === 'owner' || workspaceRole === 'admin' || workspaceRole === 'super_admin';

  const assignmentRole: AssignmentRole | null = pta?.assignment_role
    ? (String(pta.assignment_role) as AssignmentRole)
    : null;

  const assignedArray = Array.isArray(project.assigned_member_ids)
    ? project.assigned_member_ids.map(String)
    : [];
  const memberRowId = membership?.id ? String(membership.id) : null;
  const isAssignedInArray =
    assignedArray.includes(userId) || (memberRowId ? assignedArray.includes(memberRowId) : false);

  const isAssigned = Boolean(assignmentRole) || isAssignedInArray;

  if (!isWorkspaceWide && !isAssigned) {
    return null;
  }

  let effectiveRole: EffectiveWorkspaceRole = workspaceRole;
  if (!isWorkspaceWide && assignmentRole) {
    // Project-level assignment role governs permissions on this project (never escalating past viewer if workspace role is viewer)
    effectiveRole = workspaceRole === 'viewer' ? 'viewer' : assignmentRole;
  }

  const isReadOnly = effectiveRole === 'viewer';
  const canEdit = !isReadOnly;
  const canManageProject =
    isWorkspaceWide || effectiveRole === 'project_manager';

  return {
    project: project as Record<string, unknown>,
    workspace: workspace as Record<string, unknown>,
    workspaceId,
    workspaceRole,
    assignmentRole,
    effectiveRole,
    canView: true,
    canEdit,
    canManageProject,
    canManageFiles: canEdit,
    canManageDelivery: canManageProject || effectiveRole === 'editor',
    canManageTeam: isWorkspaceWide,
    canViewAnalytics: true,
  };
}

/**
 * Normalizes and replaces project team assignments while synchronizing projects.assigned_member_ids.
 */
export async function syncProjectTeamAssignments(
  client: SupabaseClient,
  params: {
    projectId: string;
    workspaceId: string;
    actorUserId: string;
    assignments: Array<{ userId: string; assignmentRole?: AssignmentRole }>;
  }
): Promise<Array<{ userId: string; assignmentRole: AssignmentRole }>> {
  const uniqueMap = new Map<string, AssignmentRole>();
  for (const item of params.assignments) {
    if (!item.userId || !UUID_RE.test(item.userId)) continue;
    const role: AssignmentRole =
      item.assignmentRole && ['project_manager', 'editor', 'viewer'].includes(item.assignmentRole)
        ? item.assignmentRole
        : 'editor';
    uniqueMap.set(item.userId, role);
  }

  const candidateUserIds = Array.from(uniqueMap.keys());
  if (candidateUserIds.length > 0) {
    // Only allow active workspace members or owner to be assigned
    const [{ data: ws }, { data: validMembers }] = await Promise.all([
      client.from('workspaces').select('owner_id').eq('id', params.workspaceId).maybeSingle(),
      client
        .from('workspace_members')
        .select('user_id, role')
        .eq('workspace_id', params.workspaceId)
        .eq('status', 'active')
        .in('user_id', candidateUserIds),
    ]);

    const allowedIds = new Set<string>();
    const defaultRoleMap = new Map<string, AssignmentRole>();
    if (ws?.owner_id) allowedIds.add(String(ws.owner_id));
    for (const m of validMembers ?? []) {
      if (!m.user_id) continue;
      const uid = String(m.user_id);
      allowedIds.add(uid);
      if (m.role === 'project_manager' || m.role === 'viewer' || m.role === 'editor') {
        defaultRoleMap.set(uid, m.role as AssignmentRole);
      }
    }

    for (const uid of candidateUserIds) {
      if (!allowedIds.has(uid)) {
        uniqueMap.delete(uid);
      } else if (!uniqueMap.get(uid) && defaultRoleMap.has(uid)) {
        uniqueMap.set(uid, defaultRoleMap.get(uid)!);
      }
    }
  }

  const finalUserIds = Array.from(uniqueMap.keys());

  await client
    .from('project_team_assignments')
    .delete()
    .eq('project_id', params.projectId);

  if (finalUserIds.length > 0) {
    const rows = finalUserIds.map((userId) => ({
      project_id: params.projectId,
      workspace_id: params.workspaceId,
      user_id: userId,
      assigned_by: params.actorUserId,
      assignment_role: uniqueMap.get(userId) ?? 'editor',
    }));
    await client.from('project_team_assignments').insert(rows);
  }

  await client
    .from('projects')
    .update({ assigned_member_ids: finalUserIds })
    .eq('id', params.projectId)
    .eq('workspace_id', params.workspaceId);

  return finalUserIds.map((userId) => ({
    userId,
    assignmentRole: uniqueMap.get(userId) ?? 'editor',
  }));
}

export async function logWorkspaceActivity(
  client: SupabaseClient,
  params: {
    workspaceId: string;
    projectId?: string | null;
    actorUserId: string;
    actorName: string;
    actionType: string;
    summary: string;
    eventCategory?: ActivityCategory;
    resourceType?: string | null;
    resourceId?: string | null;
    relatedFileId?: string | null;
    isClientVisible?: boolean;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await client.from('project_activity').insert({
      workspace_id: params.workspaceId,
      project_id: params.projectId ?? null,
      actor_user_id: params.actorUserId,
      actor_name: params.actorName.slice(0, 100),
      action_type: params.actionType,
      summary: params.summary.slice(0, 500),
      event_category: params.eventCategory ?? (params.projectId ? 'project' : 'team'),
      resource_type: params.resourceType ?? null,
      resource_id: params.resourceId ?? null,
      related_file_id: params.relatedFileId ?? null,
      is_client_visible: params.isClientVisible ?? Boolean(params.projectId),
      metadata: params.metadata ?? {},
    });
  } catch {
    // Activity logging must never block primary mutations
  }
}

export async function trackAnalyticsEvent(
  client: SupabaseClient,
  params: {
    workspaceId: string;
    projectId?: string | null;
    eventType: string;
    visitorHash?: string | null;
    actorUserId?: string | null;
    actorRole?: string | null;
    isInternalPreview?: boolean;
    resourceType?: string | null;
    resourceId?: string | null;
    clientId?: string | null;
    guestAccessId?: string | null;
    dedupeKey?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await client.from('analytics_events').insert({
      workspace_id: params.workspaceId,
      project_id: params.projectId ?? null,
      event_type: params.eventType,
      visitor_hash: params.visitorHash ?? null,
      actor_user_id: params.actorUserId ?? null,
      actor_role: params.actorRole ?? null,
      is_internal_preview: Boolean(params.isInternalPreview),
      resource_type: params.resourceType ?? null,
      resource_id: params.resourceId ?? null,
      client_id: params.clientId ?? null,
      guest_access_id: params.guestAccessId ?? null,
      dedupe_key: params.dedupeKey ?? null,
      metadata: params.metadata ?? {},
    });
  } catch {
    // Swallow deduplication conflicts or transient telemetry errors cleanly
  }
}
