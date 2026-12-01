import { createHash, randomBytes } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getEmailProviderStatus, sendTransactionalEmail } from './emailService.ts';
import { dispatchNotification } from './notificationService.ts';
import { checkWorkspaceTeamQuota } from './billingService.ts';
import {
  logWorkspaceActivity,
  normalizeAppOrigin,
  resolveActorDisplayName,
  resolveProjectTeamAccess,
  resolveWorkspaceMemberContext,
  syncProjectTeamAssignments,
  type AssignmentRole,
  type WorkspaceMemberRole,
} from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_HEX_RE = /^[0-9a-f]{32,128}$/i;
const ASSIGNABLE_ROLES = new Set<WorkspaceMemberRole>([
  'admin',
  'project_manager',
  'editor',
  'viewer',
]);
const PROJECT_ROLES = new Set<AssignmentRole>(['project_manager', 'editor', 'viewer']);

export interface TeamAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface TeamRouterDeps {
  getSupabaseForRequest: (req: TeamAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  getSupabasePublicClient: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: TeamAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function hashInviteToken(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

function formatRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    owner: 'Owner',
    admin: 'Admin',
    project_manager: 'Project Manager',
    editor: 'Editor',
    viewer: 'Viewer',
  };
  return labels[role] || role;
}

export function createTeamRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  getSupabasePublicClient,
  requireSupabaseUser,
}: TeamRouterDeps) {
  const router = Router();

  function getServerClient(req?: TeamAuthRequest): SupabaseClient | null {
    return getSupabaseAdmin() ?? (req ? getSupabaseForRequest(req) : null) ?? getSupabasePublicClient();
  }

  // ---------------------------------------------------------------------------
  // GET /api/team/members — Enriched team roster, assignments & invitations
  // ---------------------------------------------------------------------------
  router.get(
    '/team/members',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const [{ data: members, error: memErr }, { data: projects }, { data: ptaRows }, { data: invitations }] =
        await Promise.all([
          client
            .from('workspace_members')
            .select('*')
            .eq('workspace_id', memberCtx.workspaceId)
            .order('created_at', { ascending: true }),
          client
            .from('projects')
            .select('id, title, status, deadline, assigned_member_ids')
            .eq('workspace_id', memberCtx.workspaceId),
          client
            .from('project_team_assignments')
            .select('project_id, user_id, assignment_role')
            .eq('workspace_id', memberCtx.workspaceId),
          memberCtx.canManageTeam
            ? client
                .from('workspace_invitations')
                .select(
                  'id, workspace_id, invited_email, invited_name, assigned_role, assigned_project_ids, invitation_message, status, invited_by, expires_at, accepted_at, revoked_at, created_at, updated_at'
                )
                .eq('workspace_id', memberCtx.workspaceId)
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [] }),
        ]);

      if (memErr) {
        res.status(500).json({ error: memErr.message });
        return;
      }

      const userIds = Array.from(
        new Set([
          String(memberCtx.workspace.owner_id),
          ...(members ?? [])
            .map((m) => (m.user_id ? String(m.user_id) : ''))
            .filter(Boolean),
        ])
      );

      const { data: profiles } =
        userIds.length > 0
          ? await client
              .from('profiles')
              .select('id, full_name, email, avatar_url, creative_profession')
              .in('id', userIds)
          : { data: [] };

      const profileMap = new Map<string, Record<string, unknown>>();
      for (const p of profiles ?? []) {
        profileMap.set(String(p.id), p as Record<string, unknown>);
      }

      const projectMap = new Map<string, Record<string, unknown>>();
      for (const proj of projects ?? []) {
        projectMap.set(String(proj.id), proj as Record<string, unknown>);
      }

      // Build assignment lookup by userId
      const assignmentsByUser = new Map<
        string,
        Array<{ project_id: string; title: string; status: string; assignment_role: string }>
      >();
      const seenUserProj = new Set<string>();

      for (const row of ptaRows ?? []) {
        const uid = String(row.user_id);
        const pid = String(row.project_id);
        const proj = projectMap.get(pid);
        if (!proj) continue;
        seenUserProj.add(`${uid}:${pid}`);
        const list = assignmentsByUser.get(uid) ?? [];
        list.push({
          project_id: pid,
          title: String(proj.title || 'Project'),
          status: String(proj.status || 'draft'),
          assignment_role: String(row.assignment_role || 'editor'),
        });
        assignmentsByUser.set(uid, list);
      }

      for (const proj of projects ?? []) {
        const pid = String(proj.id);
        const ids = Array.isArray(proj.assigned_member_ids)
          ? proj.assigned_member_ids.map(String)
          : [];
        for (const uid of ids) {
          if (seenUserProj.has(`${uid}:${pid}`)) continue;
          seenUserProj.add(`${uid}:${pid}`);
          const list = assignmentsByUser.get(uid) ?? [];
          list.push({
            project_id: pid,
            title: String(proj.title || 'Project'),
            status: String(proj.status || 'draft'),
            assignment_role: 'editor',
          });
          assignmentsByUser.set(uid, list);
        }
      }

      const rawMembers = members ?? [];
      const ownerId = String(memberCtx.workspace.owner_id);
      const hasOwnerRow = rawMembers.some(
        (m) => String(m.user_id || '') === ownerId || m.role === 'owner'
      );

      const enrichedMembers = rawMembers.map((m) => {
        const uid = m.user_id ? String(m.user_id) : '';
        const prof = uid ? profileMap.get(uid) : undefined;
        const assignedProjects = uid ? assignmentsByUser.get(uid) ?? [] : [];
        return {
          ...m,
          full_name:
            (prof?.full_name ? String(prof.full_name) : '') ||
            String(m.invited_email || '').split('@')[0] ||
            'Team Member',
          avatar_url: prof?.avatar_url ? String(prof.avatar_url) : null,
          creative_profession: prof?.creative_profession ? String(prof.creative_profession) : null,
          assigned_projects: assignedProjects,
          assigned_project_count: assignedProjects.length,
        };
      });

      if (!hasOwnerRow) {
        const ownerProf = profileMap.get(ownerId);
        enrichedMembers.unshift({
          id: ownerId,
          workspace_id: memberCtx.workspaceId,
          user_id: ownerId,
          invited_email: String(ownerProf?.email || ''),
          role: 'owner',
          assigned_project_ids: [],
          status: 'active',
          invited_by: null,
          joined_at: String(memberCtx.workspace.created_at || new Date().toISOString()),
          last_active_at: new Date().toISOString(),
          created_at: String(memberCtx.workspace.created_at || new Date().toISOString()),
          updated_at: String(memberCtx.workspace.updated_at || new Date().toISOString()),
          full_name: String(ownerProf?.full_name || memberCtx.workspace.studio_name || 'Workspace Owner'),
          avatar_url: ownerProf?.avatar_url ? String(ownerProf.avatar_url) : null,
          creative_profession: ownerProf?.creative_profession
            ? String(ownerProf.creative_profession)
            : null,
          assigned_projects: [],
          assigned_project_count: (projects ?? []).length,
        });
      }

      const nowMs = Date.now();
      const normalizedInvitations = (invitations ?? []).map((inv) => {
        const isExpired =
          inv.status === 'pending' &&
          inv.expires_at &&
          new Date(String(inv.expires_at)).getTime() < nowMs;
        return {
          ...inv,
          status: isExpired ? 'expired' : inv.status,
          assigned_projects: (Array.isArray(inv.assigned_project_ids)
            ? inv.assigned_project_ids
            : []
          )
            .map((pid: string) => projectMap.get(String(pid)))
            .filter((p): p is Record<string, unknown> => Boolean(p))
            .map((p) => ({ id: p.id, title: p.title })),
        };
      });

      res.json({
        members: enrichedMembers,
        invitations: normalizedInvitations,
        projects: (projects ?? []).map((p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          deadline: p.deadline,
        })),
        viewerRole: memberCtx.role,
        canManageTeam: memberCtx.canManageTeam,
        emailProvider: getEmailProviderStatus(),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/team/invitations — Secure token-hashed invitation with expiry
  // ---------------------------------------------------------------------------
  router.post(
    '/team/invitations',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({ error: 'Only workspace owners and admins can invite team members.' });
        return;
      }
      if (memberCtx.workspace.is_suspended) {
        res.status(403).json({ error: 'This workspace is currently suspended.' });
        return;
      }

      const seatQuota = await checkWorkspaceTeamQuota(client, memberCtx.workspaceId);
      if (!seatQuota.allowed) {
        res.status(402).json({
          error: `Team seat limit reached (${seatQuota.usedSeats}/${seatQuota.limit} on ${seatQuota.planName} plan). Upgrade in Plan & Billing to invite more collaborators.`,
          code: 'PLAN_QUOTA_EXCEEDED',
        });
        return;
      }

      const { email, name, role, projectIds, message } = req.body ?? {};
      if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        res.status(400).json({ error: 'Please provide a valid team member email address.' });
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail === req.authUser.email.toLowerCase()) {
        res.status(400).json({ error: 'You cannot invite your own workspace account.' });
        return;
      }

      const requestedRole = typeof role === 'string' ? role.trim() : 'editor';
      if (requestedRole === 'owner' || !ASSIGNABLE_ROLES.has(requestedRole as WorkspaceMemberRole)) {
        res.status(400).json({
          error: 'Role must be one of admin, project_manager, editor, or viewer.',
        });
        return;
      }

      // Check existing active member
      const { data: existingMember } = await client
        .from('workspace_members')
        .select('id, status')
        .eq('workspace_id', memberCtx.workspaceId)
        .ilike('invited_email', cleanEmail)
        .maybeSingle();

      if (existingMember?.status === 'active') {
        res.status(409).json({ error: 'That person is already an active member of this workspace.' });
        return;
      }

      // Expire any stale pending invitation for same email, or block active unexpired pending
      const { data: existingInvite } = await client
        .from('workspace_invitations')
        .select('id, status, expires_at')
        .eq('workspace_id', memberCtx.workspaceId)
        .ilike('invited_email', cleanEmail)
        .eq('status', 'pending')
        .maybeSingle();

      if (existingInvite) {
        if (new Date(String(existingInvite.expires_at)).getTime() > Date.now()) {
          res.status(409).json({
            error: 'An active pending invitation already exists for this email. Use Resend or Revoke instead.',
          });
          return;
        }
        await client
          .from('workspace_invitations')
          .update({ status: 'expired' })
          .eq('id', existingInvite.id);
      }

      // Validate assigned_project_ids belong to this workspace
      const requestedProjectIds = Array.isArray(projectIds)
        ? projectIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id))
        : [];
      let validProjectIds: string[] = [];
      if (requestedProjectIds.length > 0) {
        const { data: wsProjs } = await client
          .from('projects')
          .select('id')
          .eq('workspace_id', memberCtx.workspaceId)
          .in('id', requestedProjectIds);
        validProjectIds = (wsProjs ?? []).map((p) => String(p.id));
      }

      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = hashInviteToken(rawToken);
      const expiryDays =
        Number(
          (memberCtx.workspace.team_settings as Record<string, unknown> | undefined)
            ?.invitation_expiry_days ?? 7
        ) || 7;
      const expiresAt = new Date(
        Date.now() + Math.min(30, Math.max(1, expiryDays)) * 24 * 60 * 60 * 1000
      ).toISOString();

      const { data: createdInvite, error: invErr } = await client
        .from('workspace_invitations')
        .insert({
          workspace_id: memberCtx.workspaceId,
          invited_email: cleanEmail,
          invited_name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null,
          assigned_role: requestedRole,
          assigned_project_ids: validProjectIds,
          invitation_token_hash: tokenHash,
          invitation_message:
            typeof message === 'string' && message.trim() ? message.trim().slice(0, 600) : null,
          status: 'pending',
          invited_by: req.authUser.id,
          expires_at: expiresAt,
        })
        .select(
          'id, workspace_id, invited_email, invited_name, assigned_role, assigned_project_ids, invitation_message, status, invited_by, expires_at, created_at'
        )
        .single();

      if (invErr || !createdInvite) {
        res.status(500).json({ error: invErr?.message || 'Failed to create team invitation.' });
        return;
      }

      // Sync pending member row for roster visibility
      await client.from('workspace_members').upsert(
        {
          workspace_id: memberCtx.workspaceId,
          invited_email: cleanEmail,
          role: requestedRole,
          assigned_project_ids: validProjectIds,
          status: 'pending',
          invited_by: req.authUser.id,
        },
        { onConflict: 'workspace_id,invited_email' }
      );

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      const origin = normalizeAppOrigin(req.headers.origin);
      const inviteUrl = `${origin}/team-invite/${rawToken}`;

      const emailStatus = await sendTransactionalEmail(client, {
        workspaceId: memberCtx.workspaceId,
        recipientEmail: cleanEmail,
        template: 'team_invitation',
        templateData: {
          studioName: String(memberCtx.workspace.studio_name || 'CREOVIO Studio'),
          recipientName: typeof name === 'string' ? name.trim() : undefined,
          actorName,
          roleLabel: formatRoleLabel(requestedRole),
          messageSnippet: typeof message === 'string' ? message.trim() : undefined,
          inviteUrl,
        },
      });

      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        projectId: null,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'team_invitation_sent',
        eventCategory: 'team',
        resourceType: 'workspace_invitation',
        resourceId: String(createdInvite.id),
        isClientVisible: false,
        summary: `Invited ${cleanEmail} as ${formatRoleLabel(requestedRole)}`,
        metadata: {
          invitedEmail: cleanEmail,
          assignedRole: requestedRole,
          assignedProjectCount: validProjectIds.length,
        },
      });

      res.status(201).json({
        invitation: createdInvite,
        inviteUrl,
        emailStatus,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/team/invitations/:inviteId/resend
  // ---------------------------------------------------------------------------
  router.post(
    '/team/invitations/:inviteId/resend',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const inviteId = String(req.params.inviteId || '').trim();
      if (!UUID_RE.test(inviteId)) {
        res.status(400).json({ error: 'Invalid invitation ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: invite } = await client
        .from('workspace_invitations')
        .select('*')
        .eq('id', inviteId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!invite) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (invite.status === 'accepted') {
        res.status(409).json({ error: 'Accepted invitations cannot be resent.' });
        return;
      }
      if (invite.status === 'revoked') {
        res.status(409).json({ error: 'Revoked invitations cannot be resent. Create a new invitation.' });
        return;
      }

      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = hashInviteToken(rawToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const { data: updated, error: upErr } = await client
        .from('workspace_invitations')
        .update({
          invitation_token_hash: tokenHash,
          status: 'pending',
          expires_at: expiresAt,
        })
        .eq('id', inviteId)
        .select(
          'id, workspace_id, invited_email, invited_name, assigned_role, assigned_project_ids, invitation_message, status, invited_by, expires_at, created_at'
        )
        .single();

      if (upErr || !updated) {
        res.status(500).json({ error: upErr?.message || 'Failed to refresh invitation.' });
        return;
      }

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      const origin = normalizeAppOrigin(req.headers.origin);
      const inviteUrl = `${origin}/team-invite/${rawToken}`;

      const emailStatus = await sendTransactionalEmail(client, {
        workspaceId: memberCtx.workspaceId,
        recipientEmail: String(invite.invited_email),
        template: 'team_invitation',
        templateData: {
          studioName: String(memberCtx.workspace.studio_name || 'CREOVIO Studio'),
          recipientName: invite.invited_name ? String(invite.invited_name) : undefined,
          actorName,
          roleLabel: formatRoleLabel(String(invite.assigned_role)),
          messageSnippet: invite.invitation_message ? String(invite.invitation_message) : undefined,
          inviteUrl,
        },
      });

      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'team_invitation_resent',
        eventCategory: 'team',
        resourceType: 'workspace_invitation',
        resourceId: inviteId,
        isClientVisible: false,
        summary: `Resent team invitation to ${invite.invited_email}`,
      });

      res.json({ invitation: updated, inviteUrl, emailStatus });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/team/invitations/:inviteId/revoke
  // ---------------------------------------------------------------------------
  router.post(
    '/team/invitations/:inviteId/revoke',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const inviteId = String(req.params.inviteId || '').trim();
      if (!UUID_RE.test(inviteId)) {
        res.status(400).json({ error: 'Invalid invitation ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: invite } = await client
        .from('workspace_invitations')
        .select('id, invited_email, status')
        .eq('id', inviteId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!invite) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }
      if (invite.status === 'accepted') {
        res.status(409).json({ error: 'Accepted invitations cannot be revoked. Remove the team member instead.' });
        return;
      }

      await Promise.all([
        client
          .from('workspace_invitations')
          .update({
            status: 'revoked',
            revoked_at: new Date().toISOString(),
            revoked_by: req.authUser.id,
          })
          .eq('id', inviteId),
        client
          .from('workspace_members')
          .delete()
          .eq('workspace_id', memberCtx.workspaceId)
          .ilike('invited_email', String(invite.invited_email))
          .eq('status', 'pending'),
      ]);

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'team_invitation_revoked',
        eventCategory: 'security',
        resourceType: 'workspace_invitation',
        resourceId: inviteId,
        isClientVisible: false,
        summary: `Revoked pending team invitation for ${invite.invited_email}`,
      });

      res.json({ revoked: true, id: inviteId });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/team-invitations/:token — Public invitation preview metadata
  // ---------------------------------------------------------------------------
  router.get('/team-invitations/:token', async (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!TOKEN_HEX_RE.test(rawToken)) {
      res.status(400).json({ error: 'Invalid invitation link format.' });
      return;
    }

    const admin = getServerClient();
    if (!admin) {
      res.status(503).json({ error: 'Supabase configuration unavailable.' });
      return;
    }

    const tokenHash = hashInviteToken(rawToken);
    const { data: invite } = await admin
      .from('workspace_invitations')
      .select(
        'id, workspace_id, invited_email, invited_name, assigned_role, assigned_project_ids, invitation_message, status, expires_at, created_at'
      )
      .eq('invitation_token_hash', tokenHash)
      .maybeSingle();

    if (!invite) {
      res.status(404).json({ error: 'Team invitation not found or invalid.' });
      return;
    }

    const { data: workspace } = await admin
      .from('workspaces')
      .select('id, studio_name, logo_url, accent_color, primary_color')
      .eq('id', invite.workspace_id)
      .maybeSingle();

    const isExpired =
      invite.status === 'pending' &&
      invite.expires_at &&
      new Date(String(invite.expires_at)).getTime() < Date.now();

    const emailParts = String(invite.invited_email || '').split('@');
    const maskedEmail =
      emailParts.length === 2
        ? `${emailParts[0].slice(0, 2)}***@${emailParts[1]}`
        : String(invite.invited_email || '');

    res.json({
      invitation: {
        id: invite.id,
        status: isExpired ? 'expired' : invite.status,
        assigned_role: invite.assigned_role,
        assigned_role_label: formatRoleLabel(String(invite.assigned_role)),
        invited_email: invite.invited_email,
        masked_email: maskedEmail,
        invited_name: invite.invited_name,
        invitation_message: invite.invitation_message,
        assigned_project_count: Array.isArray(invite.assigned_project_ids)
          ? invite.assigned_project_ids.length
          : 0,
        expires_at: invite.expires_at,
      },
      workspace: workspace
        ? {
            id: workspace.id,
            studio_name: workspace.studio_name,
            logo_url: workspace.logo_url,
            accent_color: workspace.accent_color,
          }
        : null,
    });
  });

  // ---------------------------------------------------------------------------
  // POST /api/team-invitations/:token/accept
  // ---------------------------------------------------------------------------
  router.post(
    '/team-invitations/:token/accept',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseAdmin() ?? getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const rawToken = String(req.params.token || '').trim();
      if (!TOKEN_HEX_RE.test(rawToken)) {
        res.status(400).json({ error: 'Invalid invitation token.' });
        return;
      }

      const tokenHash = hashInviteToken(rawToken);
      const { data: invite } = await client
        .from('workspace_invitations')
        .select('*')
        .eq('invitation_token_hash', tokenHash)
        .maybeSingle();

      if (!invite) {
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }

      if (invite.status === 'revoked') {
        res.status(410).json({ error: 'This workspace invitation was revoked.' });
        return;
      }
      if (invite.status === 'accepted') {
        res.json({ accepted: true, alreadyAccepted: true, workspaceId: invite.workspace_id });
        return;
      }
      if (
        invite.status === 'expired' ||
        (invite.expires_at && new Date(String(invite.expires_at)).getTime() < Date.now())
      ) {
        await client
          .from('workspace_invitations')
          .update({ status: 'expired' })
          .eq('id', invite.id);
        res.status(410).json({ error: 'This invitation has expired. Ask a workspace admin to resend it.' });
        return;
      }

      if (req.authUser.email.toLowerCase() !== String(invite.invited_email).toLowerCase()) {
        res.status(403).json({
          error: `This invitation was issued for ${invite.invited_email}. Please sign in with that email address to accept.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const workspaceId = String(invite.workspace_id);
      const assignedRole = String(invite.assigned_role || 'editor');

      // Activate workspace membership
      const { error: memErr } = await client.from('workspace_members').upsert(
        {
          workspace_id: workspaceId,
          user_id: req.authUser.id,
          invited_email: req.authUser.email.toLowerCase(),
          role: assignedRole,
          assigned_project_ids: Array.isArray(invite.assigned_project_ids)
            ? invite.assigned_project_ids
            : [],
          status: 'active',
          joined_at: nowIso,
          last_active_at: nowIso,
          invited_by: invite.invited_by ?? null,
        },
        { onConflict: 'workspace_id,invited_email' }
      );

      if (memErr) {
        res.status(500).json({ error: memErr.message });
        return;
      }

      // Ensure user's profile works smoothly inside creator/team workspace shell
      const { data: existingProfile } = await client
        .from('profiles')
        .select('id, role, full_name, onboarding_completed')
        .eq('id', req.authUser.id)
        .maybeSingle();

      const resolvedName =
        (existingProfile?.full_name && String(existingProfile.full_name).trim()) ||
        (invite.invited_name && String(invite.invited_name).trim()) ||
        req.authUser.email.split('@')[0];

      await client.from('profiles').upsert(
        {
          id: req.authUser.id,
          email: req.authUser.email.toLowerCase(),
          full_name: resolvedName,
          role: existingProfile?.role === 'super_admin' ? 'super_admin' : 'team_member',
          onboarding_completed: true,
        },
        { onConflict: 'id' }
      );

      // Materialize relational project assignments
      const preAssignedIds: string[] = Array.isArray(invite.assigned_project_ids)
        ? invite.assigned_project_ids.map(String)
        : [];
      const projRole: AssignmentRole =
        assignedRole === 'project_manager' || assignedRole === 'viewer'
          ? assignedRole
          : 'editor';

      for (const projectId of preAssignedIds) {
        if (!UUID_RE.test(projectId)) continue;
        await client.from('project_team_assignments').upsert(
          {
            project_id: projectId,
            workspace_id: workspaceId,
            user_id: req.authUser.id,
            assigned_by: invite.invited_by ?? null,
            assignment_role: projRole,
          },
          { onConflict: 'project_id,user_id' }
        );

        const { data: proj } = await client
          .from('projects')
          .select('assigned_member_ids')
          .eq('id', projectId)
          .maybeSingle();
        const currIds = Array.isArray(proj?.assigned_member_ids)
          ? proj.assigned_member_ids.map(String)
          : [];
        if (!currIds.includes(req.authUser.id)) {
          await client
            .from('projects')
            .update({ assigned_member_ids: [...currIds, req.authUser.id] })
            .eq('id', projectId);
        }
      }

      await client
        .from('workspace_invitations')
        .update({
          status: 'accepted',
          accepted_at: nowIso,
          accepted_by: req.authUser.id,
        })
        .eq('id', invite.id);

      const { data: ws } = await client
        .from('workspaces')
        .select('id, owner_id, studio_name')
        .eq('id', workspaceId)
        .maybeSingle();

      const ownerId = ws?.owner_id ? String(ws.owner_id) : null;
      const notifyTargetId = invite.invited_by ? String(invite.invited_by) : ownerId;

      if (notifyTargetId) {
        const { data: targetProf } = await client
          .from('profiles')
          .select('email, full_name')
          .eq('id', notifyTargetId)
          .maybeSingle();

        await dispatchNotification(client, {
          target: 'creator',
          userId: notifyTargetId,
          recipientEmail: targetProf?.email ? String(targetProf.email) : undefined,
          workspaceId,
          type: 'team_invitation_accepted',
          category: 'team',
          title: `${resolvedName} joined ${ws?.studio_name || 'your studio'}`,
          body: `${resolvedName} (${req.authUser.email}) accepted their invitation as ${formatRoleLabel(assignedRole)}.`,
          actionUrl: '/workspace?tab=team',
          dedupeKey: `team_invite_accepted:${invite.id}`,
          email: targetProf?.email
            ? {
                template: 'team_invitation_accepted',
                templateData: {
                  studioName: String(ws?.studio_name || 'CREOVIO Studio'),
                  recipientName: targetProf.full_name ? String(targetProf.full_name) : undefined,
                  actorName: resolvedName,
                  roleLabel: formatRoleLabel(assignedRole),
                  actionUrl: `${normalizeAppOrigin(req.headers.origin)}/workspace?tab=team`,
                },
              }
            : null,
        });
      }

      await logWorkspaceActivity(client, {
        workspaceId,
        actorUserId: req.authUser.id,
        actorName: resolvedName,
        actionType: 'team_member_joined',
        eventCategory: 'team',
        resourceType: 'workspace_member',
        resourceId: req.authUser.id,
        isClientVisible: false,
        summary: `${resolvedName} joined the workspace as ${formatRoleLabel(assignedRole)}`,
      });

      res.json({
        accepted: true,
        workspaceId,
        role: assignedRole,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // PATCH /api/team/members/:memberId/role
  // ---------------------------------------------------------------------------
  router.patch(
    '/team/members/:memberId/role',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberId = String(req.params.memberId || '').trim();
      if (!UUID_RE.test(memberId)) {
        res.status(400).json({ error: 'Invalid team member ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({ error: 'Only workspace owners and admins can edit team roles.' });
        return;
      }

      const nextRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
      if (nextRole === 'owner' || !ASSIGNABLE_ROLES.has(nextRole as WorkspaceMemberRole)) {
        res.status(403).json({
          error: 'Role must be admin, project_manager, editor, or viewer. Ownership cannot be assigned here.',
        });
        return;
      }

      const { data: targetMember } = await client
        .from('workspace_members')
        .select('*')
        .eq('id', memberId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!targetMember) {
        res.status(404).json({ error: 'Team member not found in this workspace.' });
        return;
      }

      if (
        targetMember.role === 'owner' ||
        targetMember.user_id === memberCtx.workspace.owner_id
      ) {
        res.status(403).json({ error: 'The workspace owner role cannot be modified or downgraded.' });
        return;
      }

      if (!memberCtx.isOwner && !memberCtx.isSuperAdmin) {
        // Admins cannot modify another admin or promote someone to admin if restricted, and cannot alter self
        if (targetMember.user_id === req.authUser.id) {
          res.status(403).json({ error: 'Admins cannot change their own workspace role.' });
          return;
        }
        if (targetMember.role === 'admin' || nextRole === 'admin') {
          res.status(403).json({ error: 'Only the workspace owner can promote or modify Admin roles.' });
          return;
        }
      }

      const { data: updated, error: upErr } = await client
        .from('workspace_members')
        .update({ role: nextRole })
        .eq('id', memberId)
        .eq('workspace_id', memberCtx.workspaceId)
        .select('*')
        .single();

      if (upErr || !updated) {
        res.status(500).json({ error: upErr?.message || 'Failed to update member role.' });
        return;
      }

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'team_role_updated',
        eventCategory: 'security',
        resourceType: 'workspace_member',
        resourceId: memberId,
        isClientVisible: false,
        summary: `Changed role for ${targetMember.invited_email} from ${formatRoleLabel(String(targetMember.role))} to ${formatRoleLabel(nextRole)}`,
      });

      if (targetMember.user_id) {
        await dispatchNotification(client, {
          target: 'creator',
          userId: String(targetMember.user_id),
          workspaceId: memberCtx.workspaceId,
          type: 'security_role_changed',
          category: 'security',
          title: `Workspace role updated to ${formatRoleLabel(nextRole)}`,
          body: `${actorName} updated your role in ${memberCtx.workspace.studio_name || 'the workspace'} to ${formatRoleLabel(nextRole)}.`,
          actionUrl: '/workspace?tab=team',
        });
      }

      res.json({ member: updated });
    }
  );

  // ---------------------------------------------------------------------------
  // DELETE /api/team/members/:memberId — Remove team member & clean assignments
  // ---------------------------------------------------------------------------
  router.delete(
    '/team/members/:memberId',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberId = String(req.params.memberId || '').trim();
      if (!UUID_RE.test(memberId)) {
        res.status(400).json({ error: 'Invalid team member ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }

      const { data: targetMember } = await client
        .from('workspace_members')
        .select('*')
        .eq('id', memberId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!targetMember) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }

      if (
        targetMember.role === 'owner' ||
        targetMember.user_id === memberCtx.workspace.owner_id
      ) {
        res.status(403).json({ error: 'The workspace owner cannot be removed.' });
        return;
      }

      if (!memberCtx.isOwner && !memberCtx.isSuperAdmin && targetMember.role === 'admin') {
        res.status(403).json({ error: 'Only the workspace owner can remove an admin.' });
        return;
      }

      // Clean up project assignments cleanly
      if (targetMember.user_id) {
        await client
          .from('project_team_assignments')
          .delete()
          .eq('workspace_id', memberCtx.workspaceId)
          .eq('user_id', String(targetMember.user_id));

        const { data: wsProjs } = await client
          .from('projects')
          .select('id, assigned_member_ids')
          .eq('workspace_id', memberCtx.workspaceId);

        for (const p of wsProjs ?? []) {
          const ids = Array.isArray(p.assigned_member_ids) ? p.assigned_member_ids.map(String) : [];
          if (ids.includes(String(targetMember.user_id)) || ids.includes(memberId)) {
            await client
              .from('projects')
              .update({
                assigned_member_ids: ids.filter(
                  (id) => id !== String(targetMember.user_id) && id !== memberId
                ),
              })
              .eq('id', p.id);
          }
        }
      }

      const { error: delErr } = await client
        .from('workspace_members')
        .delete()
        .eq('id', memberId)
        .eq('workspace_id', memberCtx.workspaceId);

      if (delErr) {
        res.status(500).json({ error: delErr.message });
        return;
      }

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      await logWorkspaceActivity(client, {
        workspaceId: memberCtx.workspaceId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'team_member_removed',
        eventCategory: 'security',
        resourceType: 'workspace_member',
        resourceId: memberId,
        isClientVisible: false,
        summary: `Removed ${targetMember.invited_email} (${formatRoleLabel(String(targetMember.role))}) from workspace`,
      });

      res.json({ deleted: true, id: memberId });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/team/members/:memberId/workload — Member assigned projects & workload
  // ---------------------------------------------------------------------------
  router.get(
    '/team/members/:memberId/workload',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberId = String(req.params.memberId || '').trim();
      if (!UUID_RE.test(memberId)) {
        res.status(400).json({ error: 'Invalid member ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const { data: targetMember } = await client
        .from('workspace_members')
        .select('*')
        .eq('id', memberId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      const targetUserId = targetMember?.user_id
        ? String(targetMember.user_id)
        : memberId === String(memberCtx.workspace.owner_id)
          ? memberId
          : null;

      if (!targetMember && !targetUserId) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }

      const isTargetOwner =
        targetUserId === String(memberCtx.workspace.owner_id) ||
        targetMember?.role === 'owner' ||
        targetMember?.role === 'admin';

      const [{ data: allProjs }, { data: ptaRows }, { data: recentActivity }] = await Promise.all([
        client
          .from('projects')
          .select('id, title, status, deadline, template_category, assigned_member_ids')
          .eq('workspace_id', memberCtx.workspaceId),
        targetUserId
          ? client
              .from('project_team_assignments')
              .select('project_id, assignment_role, created_at')
              .eq('workspace_id', memberCtx.workspaceId)
              .eq('user_id', targetUserId)
          : Promise.resolve({ data: [] }),
        targetUserId
          ? client
              .from('project_activity')
              .select('id, project_id, action_type, summary, created_at')
              .eq('workspace_id', memberCtx.workspaceId)
              .eq('actor_user_id', targetUserId)
              .order('created_at', { ascending: false })
              .limit(12)
          : Promise.resolve({ data: [] }),
      ]);

      const roleMap = new Map<string, string>();
      for (const r of ptaRows ?? []) {
        roleMap.set(String(r.project_id), String(r.assignment_role));
      }

      const assignedProjects = (allProjs ?? []).filter((p) => {
        if (!memberCtx.canAccessAllProjects && !memberCtx.assignedProjectIds.includes(String(p.id))) {
          return false;
        }
        if (isTargetOwner) return true;
        if (!targetUserId) return false;
        const arr = Array.isArray(p.assigned_member_ids) ? p.assigned_member_ids.map(String) : [];
        return roleMap.has(String(p.id)) || arr.includes(targetUserId);
      });

      res.json({
        memberId,
        userId: targetUserId,
        assignedProjects: assignedProjects.map((p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          deadline: p.deadline,
          template_category: p.template_category,
          assignment_role: roleMap.get(String(p.id)) || String(targetMember?.role || 'editor'),
        })),
        recentActivity: recentActivity ?? [],
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET & PUT /api/projects/:projectId/team — Project-level team assignments
  // ---------------------------------------------------------------------------
  router.get(
    '/projects/:projectId/team',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access) {
        res.status(403).json({ error: 'Permission denied for this project.' });
        return;
      }

      const [{ data: assignments }, { data: members }] = await Promise.all([
        client
          .from('project_team_assignments')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: true }),
        client
          .from('workspace_members')
          .select('id, user_id, invited_email, role, status')
          .eq('workspace_id', access.workspaceId)
          .eq('status', 'active'),
      ]);

      const userIds = Array.from(
        new Set([
          String(access.workspace.owner_id),
          ...(members ?? []).map((m) => String(m.user_id || '')).filter(Boolean),
        ])
      );
      const { data: profiles } =
        userIds.length > 0
          ? await client.from('profiles').select('id, full_name, email, avatar_url').in('id', userIds)
          : { data: [] };

      const profileMap = new Map((profiles ?? []).map((p) => [String(p.id), p]));
      const assignMap = new Map(
        (assignments ?? []).map((a) => [String(a.user_id), a as Record<string, unknown>])
      );

      // Include legacy array entries if missing from ptaRows
      const arrayIds = Array.isArray(access.project.assigned_member_ids)
        ? (access.project.assigned_member_ids as string[]).map(String)
        : [];
      for (const uid of arrayIds) {
        if (!assignMap.has(uid) && UUID_RE.test(uid)) {
          assignMap.set(uid, {
            project_id: projectId,
            user_id: uid,
            assignment_role: 'editor',
          });
        }
      }

      const roster = (members ?? [])
        .filter((m) => Boolean(m.user_id))
        .map((m) => {
          const uid = String(m.user_id);
          const prof = profileMap.get(uid);
          const assign = assignMap.get(uid);
          return {
            member_id: m.id,
            user_id: uid,
            full_name:
              (prof?.full_name ? String(prof.full_name) : '') ||
              String(m.invited_email).split('@')[0],
            email: String(prof?.email || m.invited_email),
            avatar_url: prof?.avatar_url ? String(prof.avatar_url) : null,
            workspace_role: m.role,
            is_assigned: Boolean(assign) || m.role === 'owner' || m.role === 'admin',
            explicitly_assigned: Boolean(assign),
            assignment_role: assign?.assignment_role
              ? String(assign.assignment_role)
              : m.role === 'project_manager' || m.role === 'viewer'
                ? String(m.role)
                : 'editor',
          };
        });

      res.json({
        assignments: Array.from(assignMap.values()),
        workspaceRoster: roster,
        canManageProject: access.canManageProject,
      });
    }
  );

  router.put(
    '/projects/:projectId/team',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const projectId = String(req.params.projectId || '').trim();
      const access = await resolveProjectTeamAccess(client, projectId, req.authUser.id);
      if (!access || !access.canManageProject) {
        res.status(403).json({
          error: 'Only workspace owners, admins, or assigned project managers can manage project team assignments.',
        });
        return;
      }

      const rawAssignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];
      const { data: beforeRows } = await client
        .from('project_team_assignments')
        .select('user_id')
        .eq('project_id', projectId);
      const beforeSet = new Set((beforeRows ?? []).map((r) => String(r.user_id)));

      const cleaned = rawAssignments
        .filter(
          (item: unknown): item is { userId: string; assignmentRole?: string } =>
            Boolean(item && typeof item === 'object' && typeof (item as { userId?: unknown }).userId === 'string')
        )
        .map((item: { userId: string; assignmentRole?: string }) => ({
          userId: item.userId,
          assignmentRole: PROJECT_ROLES.has(item.assignmentRole as AssignmentRole)
            ? (item.assignmentRole as AssignmentRole)
            : 'editor',
        }));

      const synced = await syncProjectTeamAssignments(client, {
        projectId,
        workspaceId: access.workspaceId,
        actorUserId: req.authUser.id,
        assignments: cleaned,
      });

      const actorName = await resolveActorDisplayName(client, req.authUser.id, req.authUser.email);
      const origin = normalizeAppOrigin(req.headers.origin);

      // Notify newly assigned collaborators
      const newlyAssigned = synced.filter(
        (s) => !beforeSet.has(s.userId) && s.userId !== req.authUser?.id
      );

      if (newlyAssigned.length > 0) {
        const { data: profs } = await client
          .from('profiles')
          .select('id, email, full_name')
          .in(
            'id',
            newlyAssigned.map((n) => n.userId)
          );
        const profMap = new Map((profs ?? []).map((p) => [String(p.id), p]));

        await Promise.all(
          newlyAssigned.map((entry) => {
            const p = profMap.get(entry.userId);
            return dispatchNotification(client, {
              target: 'creator',
              userId: entry.userId,
              recipientEmail: p?.email ? String(p.email) : undefined,
              workspaceId: access.workspaceId,
              projectId,
              type: 'project_assigned',
              category: 'team',
              title: `Assigned to "${access.project.title}"`,
              body: `${actorName} assigned you to "${access.project.title}" as ${formatRoleLabel(entry.assignmentRole)}.`,
              actionUrl: `/workspace?project=${projectId}`,
              dedupeKey: `project_assigned:${projectId}:${entry.userId}:${new Date().toISOString().slice(0, 10)}`,
              email: p?.email
                ? {
                    template: 'project_assigned',
                    templateData: {
                      studioName: String(access.workspace.studio_name || 'CREOVIO Studio'),
                      recipientName: p.full_name ? String(p.full_name) : undefined,
                      actorName,
                      projectTitle: String(access.project.title),
                      roleLabel: formatRoleLabel(entry.assignmentRole),
                      actionUrl: `${origin}/workspace?project=${projectId}`,
                    },
                  }
                : null,
            });
          })
        );
      }

      await logWorkspaceActivity(client, {
        workspaceId: access.workspaceId,
        projectId,
        actorUserId: req.authUser.id,
        actorName,
        actionType: 'project_team_updated',
        eventCategory: 'team',
        resourceType: 'project',
        resourceId: projectId,
        isClientVisible: false,
        summary: `Updated project team assignments for "${access.project.title}" (${synced.length} assigned)`,
      });

      res.json({
        assignments: synced,
        assigned_member_ids: synced.map((s) => s.userId),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/workspace/activity — Filterable Workspace & Project Audit Timeline
  // ---------------------------------------------------------------------------
  router.get(
    '/workspace/activity',
    requireSupabaseUser,
    async (req: TeamAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const category = String(req.query.category || 'all').trim();
      const projectId = String(req.query.projectId || '').trim();
      const actorUserId = String(req.query.actorUserId || '').trim();
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
      const offset = Math.max(0, Number(req.query.offset || 0));

      if (!memberCtx.canAccessAllProjects && memberCtx.assignedProjectIds.length === 0) {
        res.json({ activities: [], projects: [], actors: [], total: 0 });
        return;
      }

      let query = client
        .from('project_activity')
        .select('*, project:projects(id, title)', { count: 'exact' })
        .eq('workspace_id', memberCtx.workspaceId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (!memberCtx.canAccessAllProjects) {
        query = query
          .in('project_id', memberCtx.assignedProjectIds)
          .neq('event_category', 'security');
      }

      if (category !== 'all') {
        query = query.eq('event_category', category);
      }
      if (projectId && UUID_RE.test(projectId)) {
        if (!memberCtx.canAccessAllProjects && !memberCtx.assignedProjectIds.includes(projectId)) {
          res.status(403).json({ error: 'You are not assigned to that project.' });
          return;
        }
        query = query.eq('project_id', projectId);
      }
      if (actorUserId && UUID_RE.test(actorUserId)) {
        query = query.eq('actor_user_id', actorUserId);
      }
      if (from) {
        const d = new Date(from);
        if (Number.isFinite(d.getTime())) query = query.gte('created_at', d.toISOString());
      }
      if (to) {
        const d = new Date(to);
        if (Number.isFinite(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          query = query.lte('created_at', d.toISOString());
        }
      }

      let projQuery = client
        .from('projects')
        .select('id, title')
        .eq('workspace_id', memberCtx.workspaceId)
        .order('title', { ascending: true });
      if (!memberCtx.canAccessAllProjects) {
        projQuery = projQuery.in('id', memberCtx.assignedProjectIds);
      }

      const [{ data: activities, error, count }, { data: projects }, { data: members }] =
        await Promise.all([
          query,
          projQuery,
          client
            .from('workspace_members')
            .select('user_id, invited_email')
            .eq('workspace_id', memberCtx.workspaceId)
            .eq('status', 'active'),
        ]);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const actorUserIds = Array.from(
        new Set([
          String(memberCtx.workspace.owner_id),
          ...(members ?? []).map((m) => String(m.user_id || '')).filter(Boolean),
        ])
      );
      const { data: actorProfiles } =
        actorUserIds.length > 0
          ? await client.from('profiles').select('id, full_name, email').in('id', actorUserIds)
          : { data: [] };

      res.json({
        activities: (activities ?? []).map((a) => ({
          ...a,
          project_title: (a.project as { title?: string } | null)?.title || null,
        })),
        total: count ?? (activities ?? []).length,
        projects: projects ?? [],
        actors: (actorProfiles ?? []).map((p) => ({
          id: p.id,
          name: p.full_name || p.email,
        })),
        canAccessAllProjects: memberCtx.canAccessAllProjects,
      });
    }
  );

  return router;
}
