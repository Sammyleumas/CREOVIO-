import { randomUUID } from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildOriginalStorageKey,
  validateUploadCandidate,
} from './fileSecurity.ts';
import {
  createSignedDownloadUrl,
  createSignedStandardUpload,
  deleteStorageObject,
  headStorageObject,
  isSupabaseStorageConfigured,
  SUPABASE_STORAGE_BUCKET,
  verifyStorageObjectSha256,
} from './supabaseStorage.ts';
import { dispatchNotification } from './notificationService.ts';
import type { EmailTemplateKey } from './emailService.ts';
import {
  logWorkspaceActivity,
  normalizeAppOrigin,
  resolveProjectTeamAccess,
} from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_IMAGE_PREVIEW_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const SAFE_VIDEO_PREVIEW_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v']);
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024; // 50 MB for chat/revision attachments

export interface CollaborationAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
    userRole?: string;
  };
}

interface CollaborationRouterDeps {
  getSupabaseForRequest: (req: CollaborationAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: CollaborationAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

interface ResolvedActor {
  userId: string;
  email: string;
  name: string;
  role: 'creator' | 'team_member' | 'client';
  canManage: boolean;
  canWrite: boolean;
  workspaceId: string;
  project: Record<string, unknown>;
}

async function resolveActorName(
  client: SupabaseClient,
  userId: string,
  fallbackEmail: string
): Promise<string> {
  const [{ data: prof }, { data: cliProf }] = await Promise.all([
    client.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    client.from('client_profiles').select('full_name').eq('user_id', userId).maybeSingle(),
  ]);
  const candidate =
    (typeof prof?.full_name === 'string' && prof.full_name.trim()) ||
    (typeof cliProf?.full_name === 'string' && cliProf.full_name.trim()) ||
    fallbackEmail.split('@')[0] ||
    'User';
  return candidate.slice(0, 100);
}

async function resolveCollaborationActor(
  client: SupabaseClient,
  projectId: string,
  userId: string,
  userEmail: string
): Promise<ResolvedActor | null> {
  const actorName = await resolveActorName(client, userId, userEmail);

  const teamAccess = await resolveProjectTeamAccess(client, projectId, userId);
  if (teamAccess) {
    return {
      userId,
      email: userEmail,
      name: actorName,
      role:
        teamAccess.workspaceRole === 'owner' || teamAccess.workspaceRole === 'super_admin'
          ? 'creator'
          : 'team_member',
      canManage: teamAccess.canEdit,
      canWrite: teamAccess.canEdit,
      workspaceId: teamAccess.workspaceId,
      project: teamAccess.project,
    };
  }

  const { data: project } = await client
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle();

  if (!project) return null;

  const { data: clientAccess } = await client
    .from('project_client_access')
    .select('id, access_status')
    .eq('project_id', projectId)
    .eq('client_user_id', userId)
    .eq('access_status', 'active')
    .maybeSingle();

  if (clientAccess?.access_status === 'active') {
    return {
      userId,
      email: userEmail,
      name: actorName,
      role: 'client',
      canManage: false,
      canWrite: true,
      workspaceId: String(project.workspace_id),
      project: project as Record<string, unknown>,
    };
  }

  return null;
}

async function resolveProjectFileForActor(
  client: SupabaseClient,
  actor: ResolvedActor,
  fileId: string,
  allowCollaborationAttachments = false
): Promise<Record<string, unknown> | null> {
  const { data: file } = await client
    .from('project_files')
    .select('*')
    .eq('id', fileId)
    .eq('project_id', String(actor.project.id))
    .is('deleted_at', null)
    .eq('storage_status', 'stored')
    .maybeSingle();

  if (!file) return null;

  if (actor.role !== 'client') {
    return file as Record<string, unknown>;
  }

  const meta = (file.metadata_json ?? {}) as Record<string, unknown>;
  if (allowCollaborationAttachments && meta.collaborationAttachment === true) {
    return file as Record<string, unknown>;
  }

  // Client can access file if exact file OR another file in the same root lineage is visible, OR if an approval request exists for this exact file
  const rootId = String(file.root_file_id || file.id);
  const [{ data: rootSiblings }, { data: approvalRow }] = await Promise.all([
    client
      .from('project_files')
      .select('id')
      .eq('project_id', String(actor.project.id))
      .eq('root_file_id', rootId)
      .is('deleted_at', null),
    client
      .from('approval_requests')
      .select('id')
      .eq('project_id', String(actor.project.id))
      .eq('file_id', fileId)
      .limit(1)
      .maybeSingle(),
  ]);

  if (approvalRow) return file as Record<string, unknown>;

  const candidateIds = Array.from(
    new Set([fileId, ...(rootSiblings ?? []).map((r) => String(r.id))])
  );

  const { data: vis } = await client
    .from('project_client_visible_files')
    .select('id')
    .eq('project_id', String(actor.project.id))
    .in('file_id', candidateIds)
    .in('visibility_status', ['preview_only', 'downloadable'])
    .limit(1)
    .maybeSingle();

  return vis ? (file as Record<string, unknown>) : null;
}

async function resolveFileVersionId(
  client: SupabaseClient,
  file: Record<string, unknown>
): Promise<string | null> {
  const { data: fv } = await client
    .from('file_versions')
    .select('id')
    .eq('file_id', String(file.id))
    .eq('version_number', Number(file.version_number ?? 1))
    .maybeSingle();
  return fv?.id ? String(fv.id) : null;
}

async function emitActivity(
  client: SupabaseClient,
  params: {
    projectId: string;
    workspaceId: string;
    actorUserId: string;
    actorName: string;
    actionType: string;
    summary: string;
    relatedFileId?: string | null;
    isClientVisible?: boolean;
    metadata?: Record<string, unknown>;
  }
) {
  await logWorkspaceActivity(client, {
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    actionType: params.actionType,
    eventCategory: 'collaboration',
    relatedFileId: params.relatedFileId ?? null,
    isClientVisible: params.isClientVisible ?? true,
    metadata: params.metadata ?? {},
    summary: params.summary,
  });
}

function resolveEmailTemplateForNotification(type: string): EmailTemplateKey | null {
  switch (type) {
    case 'new_message':
      return 'new_message';
    case 'revision_requested':
      return 'revision_requested';
    case 'approval_requested':
      return 'approval_requested';
    case 'deliverable_approved':
    case 'deliverable_changes_requested':
      return 'approval_completed';
    default:
      return null;
  }
}

async function notifyProjectCounterparts(
  client: SupabaseClient,
  params: {
    actor: ResolvedActor;
    notificationType: string;
    title: string;
    description: string;
    relatedFileId?: string | null;
    actionUrl?: string | null;
  }
) {
  const projectId = String(params.actor.project.id);
  const projectTitle = String(params.actor.project.title || 'Project');
  const workspaceId = params.actor.workspaceId;
  const dedupeBucket = Math.floor(Date.now() / 15_000);
  const emailTemplate = resolveEmailTemplateForNotification(params.notificationType);
  const origin = normalizeAppOrigin();

  const { data: ws } = await client
    .from('workspaces')
    .select('owner_id, studio_name')
    .eq('id', workspaceId)
    .maybeSingle();
  const studioName = String(ws?.studio_name || 'CREOVIO Studio');

  if (params.actor.role === 'client') {
    const { data: members } = await client
      .from('workspace_members')
      .select('user_id, role, assigned_project_ids')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active');

    const { data: ptaRows } = await client
      .from('project_team_assignments')
      .select('user_id')
      .eq('project_id', projectId);

    const assignedSet = new Set<string>(
      (ptaRows ?? []).map((r) => String(r.user_id))
    );
    const legacyAssigned = Array.isArray(params.actor.project.assigned_member_ids)
      ? (params.actor.project.assigned_member_ids as string[]).map(String)
      : [];
    for (const uid of legacyAssigned) assignedSet.add(uid);

    const recipients = new Set<string>();
    if (ws?.owner_id && ws.owner_id !== params.actor.userId) {
      recipients.add(String(ws.owner_id));
    }
    for (const m of members ?? []) {
      if (!m.user_id || m.user_id === params.actor.userId) continue;
      const role = String(m.role || '');
      if (role === 'owner' || role === 'admin' || assignedSet.has(String(m.user_id))) {
        recipients.add(String(m.user_id));
      }
    }

    const recipientIds = Array.from(recipients);
    const { data: profiles } =
      recipientIds.length > 0
        ? await client.from('profiles').select('id, email, full_name').in('id', recipientIds)
        : { data: [] };
    const profMap = new Map((profiles ?? []).map((p) => [String(p.id), p]));

    await Promise.all(
      recipientIds.map((targetUserId) => {
        const prof = profMap.get(targetUserId);
        return dispatchNotification(client, {
          target: 'creator',
          userId: targetUserId,
          recipientEmail: prof?.email ? String(prof.email) : undefined,
          workspaceId,
          projectId,
          relatedFileId: params.relatedFileId ?? null,
          type: params.notificationType,
          category: 'collaboration',
          title: params.title,
          body: params.description,
          actionUrl: params.actionUrl ?? `/workspace?project=${projectId}`,
          dedupeKey: `collab:${params.notificationType}:${projectId}:${targetUserId}:${dedupeBucket}`,
          email:
            emailTemplate && prof?.email
              ? {
                  template: emailTemplate,
                  templateData: {
                    studioName,
                    recipientName: prof.full_name ? String(prof.full_name) : undefined,
                    actorName: params.actor.name,
                    projectTitle,
                    messageSnippet: params.description,
                    actionUrl: `${origin}${params.actionUrl ?? `/workspace?project=${projectId}`}`,
                  },
                }
              : null,
        });
      })
    );
  } else {
    const { data: clientGrants } = await client
      .from('project_client_access')
      .select('client_user_id, invited_email')
      .eq('project_id', projectId)
      .eq('access_status', 'active');

    const grantIds = (clientGrants ?? [])
      .map((g) => String(g.client_user_id))
      .filter((id) => Boolean(id) && id !== params.actor.userId);
    const { data: profs } =
      grantIds.length > 0
        ? await client.from('profiles').select('id, email, full_name').in('id', grantIds)
        : { data: [] };
    const profMap = new Map((profs ?? []).map((p) => [String(p.id), p]));

    await Promise.all(
      (clientGrants ?? []).map((grant) => {
        const targetUserId = String(grant.client_user_id);
        if (!targetUserId || targetUserId === params.actor.userId) return Promise.resolve();
        const prof = profMap.get(targetUserId);
        const recipientEmail =
          (prof?.email && String(prof.email)) ||
          (grant.invited_email ? String(grant.invited_email) : undefined);

        return dispatchNotification(client, {
          target: 'client',
          userId: targetUserId,
          recipientEmail,
          workspaceId,
          projectId,
          relatedFileId: params.relatedFileId ?? null,
          type: params.notificationType,
          category: 'collaboration',
          title: params.title,
          body: params.description,
          actionUrl: params.actionUrl ?? `/client/projects/${projectId}`,
          dedupeKey: `collab_client:${params.notificationType}:${projectId}:${targetUserId}:${dedupeBucket}`,
          email:
            emailTemplate && recipientEmail
              ? {
                  template: emailTemplate,
                  templateData: {
                    studioName,
                    recipientName: prof?.full_name ? String(prof.full_name) : undefined,
                    actorName: params.actor.name,
                    projectTitle,
                    messageSnippet: params.description,
                    actionUrl: `${origin}${params.actionUrl ?? `/client/projects/${projectId}`}`,
                  },
                }
              : null,
        });
      })
    );
  }
}

function mapPhase6ToLegacyRevisionStatus(
  status: string
): 'requested' | 'in_progress' | 'ready_for_review' | 'resolved' | 'declined' {
  switch (status) {
    case 'requested':
      return 'requested';
    case 'acknowledged':
    case 'in_progress':
      return 'in_progress';
    case 'submitted_for_review':
    case 'changes_requested':
      return 'ready_for_review';
    case 'completed':
      return 'resolved';
    case 'cancelled':
      return 'declined';
    default:
      return 'requested';
  }
}

export function createCollaborationRouter(deps: CollaborationRouterDeps) {
  const router = Router();

  function getDb(req: CollaborationAuthRequest): SupabaseClient | null {
    return deps.getSupabaseAdmin() ?? deps.getSupabaseForRequest(req);
  }

  // ---------------------------------------------------------------------------
  // 1. Creator / User Notifications Inbox
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/notifications',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const { data: rows, error } = await db
        .from('notifications')
        .select('*')
        .eq('user_id', req.authUser.id)
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const list = rows ?? [];
      res.json({
        notifications: list,
        unreadCount: list.filter((n) => !n.read_at).length,
      });
    }
  );

  router.patch(
    '/collab/notifications/:notificationId/read',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const notificationId = String(req.params.notificationId || '');
      if (!UUID_RE.test(notificationId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }

      const { error } = await db
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('user_id', req.authUser.id);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    }
  );

  router.post(
    '/collab/notifications/read-all',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const { error } = await db
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', req.authUser.id)
        .is('read_at', null);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    }
  );

  // ---------------------------------------------------------------------------
  // 2. Project Collaboration Summary & Deliverables Inventory
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/summary',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'You are not authorized to collaborate on this project.' });
        return;
      }

      const [
        { data: msgRows },
        { data: receiptRows },
        { count: openComments },
        { count: unresolvedAnnotations },
        { count: openVideoComments },
        { data: revRows },
        { count: awaitingApprovals },
        { data: wsRow },
        { data: memberRows },
        { data: clientAccessRows },
      ] = await Promise.all([
        db
          .from('project_messages')
          .select('id, sender_id')
          .eq('project_id', projectId)
          .is('deleted_at', null),
        db
          .from('message_read_receipts')
          .select('message_id')
          .eq('project_id', projectId)
          .eq('user_id', actor.userId),
        db
          .from('file_comments')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .eq('comment_status', 'open')
          .is('deleted_at', null),
        db
          .from('image_annotations')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .eq('annotation_status', 'open'),
        db
          .from('video_comments')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .eq('comment_status', 'open'),
        db
          .from('revision_requests')
          .select('id, revision_status')
          .eq('project_id', projectId),
        db
          .from('approval_requests')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .eq('approval_status', 'awaiting_client_review'),
        db
          .from('workspaces')
          .select('owner_id, studio_name')
          .eq('id', actor.workspaceId)
          .maybeSingle(),
        db
          .from('workspace_members')
          .select('user_id, invited_email, role')
          .eq('workspace_id', actor.workspaceId)
          .eq('status', 'active'),
        db
          .from('project_client_access')
          .select('client_user_id')
          .eq('project_id', projectId)
          .eq('access_status', 'active'),
      ]);

      const readSet = new Set((receiptRows ?? []).map((r) => String(r.message_id)));
      const unreadMessages = (msgRows ?? []).filter(
        (m) => m.sender_id !== actor.userId && !readSet.has(String(m.id))
      ).length;

      const activeRevList = (revRows ?? []).filter(
        (r) => String(r.revision_status || 'requested') !== 'cancelled'
      );
      const pendingRevisions = activeRevList.filter((r) =>
        ['requested', 'acknowledged', 'in_progress', 'submitted_for_review', 'changes_requested'].includes(
          String(r.revision_status || 'requested')
        )
      ).length;

      const baseLimit = Number(actor.project.revision_limit ?? 3);
      const extraGranted = Number(actor.project.additional_revision_rounds_granted ?? 0);
      const totalLimit = baseLimit + extraGranted;
      const revisionsUsed = activeRevList.length;

      // Hydrate participant list cleanly
      const participantIds = new Set<string>();
      if (wsRow?.owner_id) participantIds.add(String(wsRow.owner_id));
      for (const m of memberRows ?? []) if (m.user_id) participantIds.add(String(m.user_id));
      for (const c of clientAccessRows ?? []) participantIds.add(String(c.client_user_id));

      const { data: profilesData } =
        participantIds.size > 0
          ? await db
              .from('profiles')
              .select('id, full_name, email')
              .in('id', Array.from(participantIds))
          : { data: [] };

      const profileMap = new Map(
        (profilesData ?? []).map((p) => [String(p.id), p])
      );

      const participants: Array<{
        userId: string;
        name: string;
        role: 'creator' | 'team_member' | 'client';
        email?: string;
      }> = [];

      if (wsRow?.owner_id) {
        const p = profileMap.get(String(wsRow.owner_id));
        participants.push({
          userId: String(wsRow.owner_id),
          name: p?.full_name || wsRow.studio_name || 'Creator',
          role: 'creator',
          email: p?.email,
        });
      }

      for (const m of memberRows ?? []) {
        if (!m.user_id || m.user_id === wsRow?.owner_id) continue;
        const p = profileMap.get(String(m.user_id));
        participants.push({
          userId: String(m.user_id),
          name: p?.full_name || m.invited_email,
          role: 'team_member',
          email: p?.email || m.invited_email,
        });
      }

      for (const c of clientAccessRows ?? []) {
        const cid = String(c.client_user_id);
        const p = profileMap.get(cid);
        participants.push({
          userId: cid,
          name: p?.full_name || p?.email || 'Client',
          role: 'client',
          email: p?.email,
        });
      }

      res.json({
        summary: {
          projectId,
          projectTitle: String(actor.project.title || 'Project'),
          projectStatus: String(actor.project.status || 'draft'),
          actorRole: actor.role,
          canManage: actor.canManage,
          unreadMessages,
          openComments: openComments ?? 0,
          unresolvedAnnotations: unresolvedAnnotations ?? 0,
          openVideoComments: openVideoComments ?? 0,
          pendingRevisions,
          awaitingApprovals: awaitingApprovals ?? 0,
          revisionLimit: totalLimit,
          revisionsUsed,
          revisionsRemaining: Math.max(0, totalLimit - revisionsUsed),
          requireRevisionAcknowledgment: Boolean(
            actor.project.require_revision_acknowledgment ?? true
          ),
          allowAdditionalRevisions: Boolean(actor.project.allow_additional_revisions ?? true),
          additionalRevisionRoundsGranted: extraGranted,
          participants,
        },
      });
    }
  );

  router.get(
    '/collab/projects/:projectId/deliverables',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [{ data: allFiles }, { data: visRows }, { data: fvRows }] = await Promise.all([
        db
          .from('project_files')
          .select('*')
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null)
          .order('created_at', { ascending: false }),
        db
          .from('project_client_visible_files')
          .select('file_id, visibility_status')
          .eq('project_id', projectId),
        db
          .from('file_versions')
          .select('id, file_id, version_number')
          .eq('project_id', projectId),
      ]);

      const visMap = new Map(
        (visRows ?? []).map((v) => [String(v.file_id), String(v.visibility_status)])
      );
      const fvMap = new Map(
        (fvRows ?? []).map((fv) => [`${fv.file_id}:${fv.version_number}`, String(fv.id)])
      );

      // Exclude internal chat/revision-only attachments from deliverable review list
      const projectDeliverables = (allFiles ?? []).filter((f) => {
        const meta = (f.metadata_json ?? {}) as Record<string, unknown>;
        if (meta.collaborationAttachment === true) return false;
        if (actor.role === 'client') {
          const vis = visMap.get(String(f.id));
          return vis === 'preview_only' || vis === 'downloadable';
        }
        return Boolean(f.is_latest_version);
      });

      res.json({
        deliverables: projectDeliverables.map((f) => ({
          id: String(f.id),
          root_file_id: f.root_file_id ? String(f.root_file_id) : String(f.id),
          file_version_id:
            fvMap.get(`${f.id}:${f.version_number ?? 1}`) ?? null,
          version_number: Number(f.version_number ?? 1),
          display_name: String(f.display_name || f.original_filename),
          original_filename: String(f.original_filename),
          mime_type: String(f.mime_type),
          file_extension: String(f.file_extension || ''),
          file_size_bytes: Number(f.file_size_bytes ?? 0),
          sha256_checksum: String(f.sha256_checksum || ''),
          is_latest_version: Boolean(f.is_latest_version),
          created_at: String(f.created_at),
          visibility_status: visMap.get(String(f.id)) ?? 'workspace',
        })),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 3. Real-Time Project Messaging (Paginated + Read Receipts + Private Attachments)
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/messages',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const limitRaw = Number(req.query.limit ?? 30);
      const limit = Number.isFinite(limitRaw) ? Math.min(80, Math.max(5, Math.floor(limitRaw))) : 30;
      const before = typeof req.query.before === 'string' && req.query.before.trim()
        ? req.query.before.trim()
        : null;

      let query = db
        .from('project_messages')
        .select('*')
        .eq('project_id', projectId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(limit + 1);

      if (before) {
        query = query.lt('created_at', before);
      }

      const { data: rows, error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const hasMore = (rows ?? []).length > limit;
      const slice = (rows ?? []).slice(0, limit).reverse();
      const messageIds = slice.map((m) => String(m.id));

      const { data: receipts } =
        messageIds.length > 0
          ? await db
              .from('message_read_receipts')
              .select('message_id, user_id')
              .in('message_id', messageIds)
          : { data: [] };

      const receiptMap = new Map<string, string[]>();
      for (const r of receipts ?? []) {
        const mid = String(r.message_id);
        const list = receiptMap.get(mid) ?? [];
        list.push(String(r.user_id));
        receiptMap.set(mid, list);
      }

      const messages = slice.map((m) => {
        const readUsers = receiptMap.get(String(m.id)) ?? [];
        return {
          ...m,
          read_by_user_ids: readUsers,
          read_count: readUsers.filter((uid) => uid !== m.sender_id).length,
        };
      });

      res.json({
        messages,
        hasMore,
        nextCursor: hasMore && messages.length > 0 ? String(messages[0].created_at) : null,
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/messages',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot post project messages.' });
        return;
      }

      const { messageContent, attachmentFileId, clientNonce } = req.body ?? {};
      const cleanText =
        typeof messageContent === 'string' ? messageContent.trim().slice(0, 4000) : '';
      const cleanNonce =
        typeof clientNonce === 'string' && clientNonce.trim().length > 0
          ? clientNonce.trim().slice(0, 80)
          : null;

      if (!cleanText && !attachmentFileId) {
        res.status(400).json({ error: 'Enter a message or attach a file before sending.' });
        return;
      }

      if (cleanNonce) {
        const { data: existingNonce } = await db
          .from('project_messages')
          .select('*')
          .eq('project_id', projectId)
          .eq('sender_id', actor.userId)
          .eq('client_nonce', cleanNonce)
          .maybeSingle();
        if (existingNonce) {
          res.status(200).json({ message: existingNonce, deduplicated: true });
          return;
        }
      }

      let messageType: 'text' | 'image' | 'pdf' | 'file' = 'text';
      let attachmentMeta: {
        id: string;
        filename: string;
        mimeType: string;
        sizeBytes: number;
      } | null = null;

      if (attachmentFileId !== undefined && attachmentFileId !== null && attachmentFileId !== '') {
        if (typeof attachmentFileId !== 'string' || !UUID_RE.test(attachmentFileId)) {
          res.status(400).json({ error: 'Invalid attachment file ID.' });
          return;
        }
        const attached = await resolveProjectFileForActor(db, actor, attachmentFileId, true);
        if (!attached) {
          res.status(404).json({ error: 'Attached file not found or inaccessible in this project.' });
          return;
        }
        const ext = String(attached.file_extension || '').toLowerCase();
        if (SAFE_IMAGE_PREVIEW_EXTS.has(ext)) messageType = 'image';
        else if (ext === 'pdf') messageType = 'pdf';
        else messageType = 'file';

        attachmentMeta = {
          id: String(attached.id),
          filename: String(attached.original_filename),
          mimeType: String(attached.mime_type),
          sizeBytes: Number(attached.file_size_bytes ?? 0),
        };
      }

      const { data: inserted, error } = await db
        .from('project_messages')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          sender_id: actor.userId,
          sender_name: actor.name,
          sender_role: actor.role,
          message_content: cleanText,
          message_type: messageType,
          attachment_file_id: attachmentMeta?.id ?? null,
          attachment_filename: attachmentMeta?.filename ?? null,
          attachment_mime_type: attachmentMeta?.mimeType ?? null,
          attachment_size_bytes: attachmentMeta?.sizeBytes ?? null,
          client_nonce: cleanNonce,
        })
        .select('*')
        .single();

      if (error || !inserted) {
        res.status(500).json({ error: error?.message || 'Failed to send message.' });
        return;
      }

      // Sender implicitly reads own message
      await db.from('message_read_receipts').upsert(
        {
          message_id: inserted.id,
          project_id: projectId,
          user_id: actor.userId,
        },
        { onConflict: 'message_id,user_id' }
      );

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'message_sent',
        relatedFileId: attachmentMeta?.id ?? null,
        isClientVisible: true,
        summary: attachmentMeta
          ? `${actor.name} shared "${attachmentMeta.filename}" in project messages`
          : `${actor.name} posted a project message`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'new_message',
        title: `New message on ${String(actor.project.title)}`,
        description: cleanText
          ? `${actor.name}: ${cleanText.slice(0, 120)}`
          : `${actor.name} shared attachment "${attachmentMeta?.filename}"`,
        relatedFileId: attachmentMeta?.id ?? null,
      });

      res.status(201).json({
        message: {
          ...inserted,
          read_by_user_ids: [actor.userId],
          read_count: 0,
        },
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/messages/read',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const { messageIds } = req.body ?? {};
      let targetIds: string[] = [];

      if (Array.isArray(messageIds) && messageIds.length > 0) {
        targetIds = messageIds.filter(
          (id): id is string => typeof id === 'string' && UUID_RE.test(id)
        );
      } else {
        const { data: unread } = await db
          .from('project_messages')
          .select('id')
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .neq('sender_id', actor.userId)
          .order('created_at', { ascending: false })
          .limit(100);
        targetIds = (unread ?? []).map((u) => String(u.id));
      }

      if (targetIds.length > 0) {
        const rows = targetIds.map((mid) => ({
          message_id: mid,
          project_id: projectId,
          user_id: actor.userId,
        }));
        await db.from('message_read_receipts').upsert(rows, {
          onConflict: 'message_id,user_id',
        });
      }

      res.json({ markedCount: targetIds.length });
    }
  );

  // Private attachment upload/download for messages & revisions inside creovio-files
  router.post(
    '/collab/projects/:projectId/attachments/init',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      if (!isSupabaseStorageConfigured()) {
        res.status(503).json({ error: 'Supabase Storage is not configured.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot upload collaboration attachments.' });
        return;
      }

      const { filename, mimeType, fileSizeBytes, sha256Checksum, magicBytesHex, purpose } =
        req.body ?? {};
      const sizeNum = Number(fileSizeBytes ?? 0);
      if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_ATTACHMENT_BYTES) {
        res.status(400).json({ error: 'Attachments must be greater than 0 bytes and under 50 MB.' });
        return;
      }
      if (typeof sha256Checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256Checksum)) {
        res.status(400).json({ error: 'Valid SHA-256 checksum is required.' });
        return;
      }

      const validation = validateUploadCandidate({
        filename: String(filename || ''),
        mimeType: String(mimeType || 'application/octet-stream'),
        fileSizeBytes: sizeNum,
        magicBytesHex: typeof magicBytesHex === 'string' ? magicBytesHex : undefined,
      });

      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const fileId = randomUUID();
      const storageKey = buildOriginalStorageKey({
        workspaceId: actor.workspaceId,
        projectId,
        fileId,
        versionNumber: 1,
        originalFilename: validation.originalFilename,
      }).replace('/originals/', '/attachments/');

      const { data: insertedFile, error: fileErr } = await db
        .from('project_files')
        .insert({
          id: fileId,
          project_id: projectId,
          workspace_id: actor.workspaceId,
          uploaded_by: actor.userId,
          original_filename: validation.originalFilename,
          display_name: validation.originalFilename,
          file_extension: validation.extension,
          mime_type: validation.mimeType,
          file_size_bytes: sizeNum,
          sha256_checksum: sha256Checksum.toLowerCase(),
          storage_key: storageKey,
          bucket_name: SUPABASE_STORAGE_BUCKET,
          file_category: validation.category,
          storage_status: 'pending',
          is_original: true,
          root_file_id: fileId,
          version_number: 1,
          is_latest_version: true,
          metadata_json: {
            collaborationAttachment: true,
            purpose: purpose === 'revision' ? 'revision' : 'message',
            isActiveUntrusted: validation.isActiveUntrusted,
          },
        })
        .select('id')
        .single();

      if (fileErr || !insertedFile) {
        res.status(500).json({ error: fileErr?.message || 'Could not initialize attachment.' });
        return;
      }

      try {
        const signed = await createSignedStandardUpload(
          db,
          storageKey,
          Boolean(deps.getSupabaseAdmin())
        );

        res.status(201).json({
          fileId,
          storageKey,
          signedUrl: signed.signedUrl,
          token: signed.token,
          mimeType: validation.mimeType,
        });
      } catch (err) {
        await db.from('project_files').delete().eq('id', fileId);
        const msg = err instanceof Error ? err.message : 'Failed to create signed upload URL.';
        res.status(502).json({ error: msg });
      }
    }
  );

  router.post(
    '/collab/projects/:projectId/attachments/complete',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const { fileId } = req.body ?? {};
      if (!UUID_RE.test(projectId) || typeof fileId !== 'string' || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid project or file ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot upload collaboration attachments.' });
        return;
      }

      const { data: file } = await db
        .from('project_files')
        .select('*')
        .eq('id', fileId)
        .eq('project_id', projectId)
        .eq('uploaded_by', actor.userId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'Attachment upload record not found.' });
        return;
      }

      try {
        const head = await headStorageObject(db, String(file.storage_key));
        if (!head.exists) {
          throw new Error('Uploaded attachment not found in private storage.');
        }

        const verified = await verifyStorageObjectSha256(db, String(file.storage_key));
        if (
          verified.byteLength !== Number(file.file_size_bytes) ||
          verified.sha256.toLowerCase() !== String(file.sha256_checksum).toLowerCase()
        ) {
          await deleteStorageObject(db, String(file.storage_key)).catch(() => undefined);
          throw new Error('Attachment integrity verification failed (SHA-256 mismatch).');
        }

        const { data: updated, error } = await db
          .from('project_files')
          .update({
            storage_status: 'stored',
            checksum_verified: true,
            checksum_verified_at: new Date().toISOString(),
          })
          .eq('id', fileId)
          .select('*')
          .single();

        if (error || !updated) {
          throw new Error(error?.message || 'Failed to finalize attachment.');
        }

        res.json({ file: updated });
      } catch (err) {
        await db.from('project_files').update({ storage_status: 'failed' }).eq('id', fileId);
        const msg = err instanceof Error ? err.message : 'Attachment verification failed.';
        res.status(422).json({ error: msg });
      }
    }
  );

  router.get(
    '/collab/projects/:projectId/attachments/:fileId/url',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, true);
      if (!file || !file.storage_key) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const mode = req.query.mode === 'download' ? 'download' : 'preview';
      const meta = (file.metadata_json ?? {}) as Record<string, unknown>;
      const ext = String(file.file_extension || '').toLowerCase();
      const canInlinePreview =
        mode === 'preview' &&
        meta.isActiveUntrusted !== true &&
        (SAFE_IMAGE_PREVIEW_EXTS.has(ext) || SAFE_VIDEO_PREVIEW_EXTS.has(ext) || ext === 'pdf');

      const signed = await createSignedDownloadUrl(db, {
        storagePath: String(file.storage_key),
        originalFilename: String(file.original_filename),
        forceAttachment: !canInlinePreview,
        expiresInSeconds: 300,
      });

      res.json({
        url: signed.url,
        expiresAt: signed.expiresAt,
        previewable: canInlinePreview,
        mimeType: file.mime_type,
        originalFilename: file.original_filename,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 4. File-Based Comments (Threaded + Edit Own + Delete Own + Resolve)
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/files/:fileId/comments',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const rootId = String(file.root_file_id || file.id);
      const scope = req.query.scope === 'version' ? 'version' : 'root';

      let query = db
        .from('file_comments')
        .select('*')
        .eq('project_id', projectId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (scope === 'version') {
        query = query.eq('file_id', fileId);
      } else {
        query = query.or(`file_id.eq.${fileId},root_file_id.eq.${rootId}`);
      }

      const { data: comments, error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        comments: comments ?? [],
        currentFileVersion: Number(file.version_number ?? 1),
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/files/:fileId/comments',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot post file comments.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const { commentContent, parentCommentId } = req.body ?? {};
      const cleanContent =
        typeof commentContent === 'string' ? commentContent.trim().slice(0, 3000) : '';
      if (!cleanContent) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }

      let validParentId: string | null = null;
      if (parentCommentId) {
        if (typeof parentCommentId !== 'string' || !UUID_RE.test(parentCommentId)) {
          res.status(400).json({ error: 'Invalid parent comment ID.' });
          return;
        }
        const { data: parent } = await db
          .from('file_comments')
          .select('id')
          .eq('id', parentCommentId)
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .maybeSingle();
        if (!parent) {
          res.status(404).json({ error: 'Parent comment not found.' });
          return;
        }
        validParentId = parent.id;
      }

      const fileVersionId = await resolveFileVersionId(db, file);
      const versionNumber = Number(file.version_number ?? 1);

      const { data: inserted, error } = await db
        .from('file_comments')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          file_id: fileId,
          root_file_id: String(file.root_file_id || file.id),
          file_version_id: fileVersionId,
          version_number: versionNumber,
          author_id: actor.userId,
          author_name: actor.name,
          author_role: actor.role,
          parent_comment_id: validParentId,
          comment_content: cleanContent,
          comment_status: 'open',
        })
        .select('*')
        .single();

      if (error || !inserted) {
        res.status(500).json({ error: error?.message || 'Failed to save comment.' });
        return;
      }

      const fileName = String(file.display_name || file.original_filename);
      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: validParentId ? 'file_comment_reply' : 'file_comment_added',
        relatedFileId: fileId,
        isClientVisible: true,
        summary: `${actor.name} ${validParentId ? 'replied on' : 'commented on'} "${fileName}" (v${versionNumber})`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: validParentId ? 'file_comment_reply' : 'file_comment_added',
        title: `${validParentId ? 'New comment reply' : 'New file comment'} on ${fileName}`,
        description: `${actor.name} (v${versionNumber}): ${cleanContent.slice(0, 120)}`,
        relatedFileId: fileId,
      });

      res.status(201).json({ comment: inserted });
    }
  );

  router.patch(
    '/collab/projects/:projectId/files/:fileId/comments/:commentId',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      const commentId = String(req.params.commentId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId) || !UUID_RE.test(commentId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot update file comments.' });
        return;
      }

      const { data: existing } = await db
        .from('file_comments')
        .select('*')
        .eq('id', commentId)
        .eq('project_id', projectId)
        .eq('file_id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }

      const { commentContent, commentStatus } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (commentContent !== undefined) {
        if (existing.author_id !== actor.userId) {
          res.status(403).json({ error: 'You can only edit your own comments.' });
          return;
        }
        const clean = typeof commentContent === 'string' ? commentContent.trim().slice(0, 3000) : '';
        if (!clean) {
          res.status(400).json({ error: 'Comment content cannot be empty.' });
          return;
        }
        updates.comment_content = clean;
      }

      if (commentStatus !== undefined) {
        if (commentStatus !== 'open' && commentStatus !== 'resolved') {
          res.status(400).json({ error: 'Status must be open or resolved.' });
          return;
        }
        if (existing.author_id !== actor.userId && !actor.canManage) {
          res.status(403).json({ error: 'Only the author or studio team can resolve/reopen comments.' });
          return;
        }
        updates.comment_status = commentStatus;
        updates.resolved_by = commentStatus === 'resolved' ? actor.userId : null;
        updates.resolved_at = commentStatus === 'resolved' ? new Date().toISOString() : null;
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'No valid update fields supplied.' });
        return;
      }

      const { data: updated, error } = await db
        .from('file_comments')
        .update(updates)
        .eq('id', commentId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update comment.' });
        return;
      }

      res.json({ comment: updated });
    }
  );

  router.delete(
    '/collab/projects/:projectId/files/:fileId/comments/:commentId',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      const commentId = String(req.params.commentId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId) || !UUID_RE.test(commentId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot delete file comments.' });
        return;
      }

      const { data: existing } = await db
        .from('file_comments')
        .select('id, author_id')
        .eq('id', commentId)
        .eq('project_id', projectId)
        .eq('file_id', fileId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      if (existing.author_id !== actor.userId) {
        res.status(403).json({ error: 'You can only delete your own comments.' });
        return;
      }

      const { error } = await db
        .from('file_comments')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', commentId);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ deleted: true });
    }
  );

  // ---------------------------------------------------------------------------
  // 5. Image Annotation System (Normalized 0..1 Coordinates + Version Bound)
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/files/:fileId/annotations',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const rootId = String(file.root_file_id || file.id);
      const { data: annotations, error } = await db
        .from('image_annotations')
        .select('*')
        .eq('project_id', projectId)
        .or(`file_id.eq.${fileId},root_file_id.eq.${rootId}`)
        .order('version_number', { ascending: false })
        .order('marker_number', { ascending: true });

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const annIds = (annotations ?? []).map((a) => String(a.id));
      const { data: replies } =
        annIds.length > 0
          ? await db
              .from('image_annotation_replies')
              .select('*')
              .in('annotation_id', annIds)
              .order('created_at', { ascending: true })
          : { data: [] };

      const replyMap = new Map<string, Array<Record<string, unknown>>>();
      for (const rep of replies ?? []) {
        const aid = String(rep.annotation_id);
        const list = replyMap.get(aid) ?? [];
        list.push(rep);
        replyMap.set(aid, list);
      }

      res.json({
        annotations: (annotations ?? []).map((a) => ({
          ...a,
          coordinate_x: Number(a.coordinate_x),
          coordinate_y: Number(a.coordinate_y),
          replies: replyMap.get(String(a.id)) ?? [],
        })),
        currentFileVersion: Number(file.version_number ?? 1),
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/files/:fileId/annotations',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot create image annotations.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const { coordinateX, coordinateY, annotationContent } = req.body ?? {};
      const x = Number(coordinateX);
      const y = Number(coordinateY);
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 ||
        x > 1 ||
        y < 0 ||
        y > 1
      ) {
        res.status(400).json({
          error: 'Annotation coordinates must be normalized values between 0 and 1.',
        });
        return;
      }

      const cleanContent =
        typeof annotationContent === 'string' ? annotationContent.trim().slice(0, 2000) : '';
      if (!cleanContent) {
        res.status(400).json({ error: 'Annotation note cannot be empty.' });
        return;
      }

      const versionNumber = Number(file.version_number ?? 1);
      const fileVersionId = await resolveFileVersionId(db, file);

      const { count: existingCount } = await db
        .from('image_annotations')
        .select('id', { count: 'exact', head: true })
        .eq('file_id', fileId);

      const markerNumber = (existingCount ?? 0) + 1;

      const { data: inserted, error } = await db
        .from('image_annotations')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          file_id: fileId,
          root_file_id: String(file.root_file_id || file.id),
          file_version_id: fileVersionId,
          version_number: versionNumber,
          author_id: actor.userId,
          author_name: actor.name,
          author_role: actor.role,
          coordinate_x: Number(x.toFixed(6)),
          coordinate_y: Number(y.toFixed(6)),
          marker_number: markerNumber,
          annotation_content: cleanContent,
          annotation_status: 'open',
        })
        .select('*')
        .single();

      if (error || !inserted) {
        res.status(500).json({ error: error?.message || 'Failed to place annotation.' });
        return;
      }

      const fileName = String(file.display_name || file.original_filename);
      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'image_annotation_added',
        relatedFileId: fileId,
        isClientVisible: true,
        summary: `${actor.name} pinned annotation #${markerNumber} on "${fileName}" (v${versionNumber})`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'image_annotation_added',
        title: `New image annotation #${markerNumber} on ${fileName}`,
        description: `${actor.name} (v${versionNumber}): ${cleanContent.slice(0, 120)}`,
        relatedFileId: fileId,
      });

      res.status(201).json({
        annotation: {
          ...inserted,
          coordinate_x: Number(inserted.coordinate_x),
          coordinate_y: Number(inserted.coordinate_y),
          replies: [],
        },
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/files/:fileId/annotations/:annotationId/replies',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      const annotationId = String(req.params.annotationId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId) || !UUID_RE.test(annotationId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot reply to annotations.' });
        return;
      }

      const { data: ann } = await db
        .from('image_annotations')
        .select('id, marker_number')
        .eq('id', annotationId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!ann) {
        res.status(404).json({ error: 'Annotation not found.' });
        return;
      }

      const cleanReply =
        typeof req.body?.replyContent === 'string'
          ? req.body.replyContent.trim().slice(0, 2000)
          : '';
      if (!cleanReply) {
        res.status(400).json({ error: 'Reply cannot be empty.' });
        return;
      }

      const { data: reply, error } = await db
        .from('image_annotation_replies')
        .insert({
          annotation_id: annotationId,
          project_id: projectId,
          author_id: actor.userId,
          author_name: actor.name,
          author_role: actor.role,
          reply_content: cleanReply,
        })
        .select('*')
        .single();

      if (error || !reply) {
        res.status(500).json({ error: error?.message || 'Failed to add reply.' });
        return;
      }

      res.status(201).json({ reply });
    }
  );

  router.patch(
    '/collab/projects/:projectId/files/:fileId/annotations/:annotationId',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const annotationId = String(req.params.annotationId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(annotationId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot update annotations.' });
        return;
      }

      const { data: existing } = await db
        .from('image_annotations')
        .select('*')
        .eq('id', annotationId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Annotation not found.' });
        return;
      }

      const { annotationStatus, annotationContent } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (annotationStatus !== undefined) {
        if (annotationStatus !== 'open' && annotationStatus !== 'resolved') {
          res.status(400).json({ error: 'Status must be open or resolved.' });
          return;
        }
        if (existing.author_id !== actor.userId && !actor.canManage) {
          res.status(403).json({ error: 'Insufficient permissions to resolve annotation.' });
          return;
        }
        updates.annotation_status = annotationStatus;
        updates.resolved_by = annotationStatus === 'resolved' ? actor.userId : null;
        updates.resolved_at = annotationStatus === 'resolved' ? new Date().toISOString() : null;
      }

      if (annotationContent !== undefined) {
        if (existing.author_id !== actor.userId) {
          res.status(403).json({ error: 'You can only edit your own annotation.' });
          return;
        }
        const clean =
          typeof annotationContent === 'string' ? annotationContent.trim().slice(0, 2000) : '';
        if (!clean) {
          res.status(400).json({ error: 'Annotation note cannot be empty.' });
          return;
        }
        updates.annotation_content = clean;
      }

      const { data: updated, error } = await db
        .from('image_annotations')
        .update(updates)
        .eq('id', annotationId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update annotation.' });
        return;
      }

      res.json({
        annotation: {
          ...updated,
          coordinate_x: Number(updated.coordinate_x),
          coordinate_y: Number(updated.coordinate_y),
        },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 6. Video Timestamp Feedback System
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/files/:fileId/video-comments',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const rootId = String(file.root_file_id || file.id);
      const { data: rows, error } = await db
        .from('video_comments')
        .select('*')
        .eq('project_id', projectId)
        .or(`file_id.eq.${fileId},root_file_id.eq.${rootId}`)
        .order('timestamp_seconds', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        comments: (rows ?? []).map((r) => ({
          ...r,
          timestamp_seconds: Number(r.timestamp_seconds),
        })),
        currentFileVersion: Number(file.version_number ?? 1),
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/files/:fileId/video-comments',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot add video comments.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const { timestampSeconds, commentContent, parentCommentId } = req.body ?? {};
      const ts = Number(timestampSeconds);
      if (!Number.isFinite(ts) || ts < 0 || ts > 86400 * 5) {
        res.status(400).json({
          error: 'Video timestamp must be a valid non-negative number of seconds.',
        });
        return;
      }

      const cleanContent =
        typeof commentContent === 'string' ? commentContent.trim().slice(0, 2000) : '';
      if (!cleanContent) {
        res.status(400).json({ error: 'Video feedback note cannot be empty.' });
        return;
      }

      let validParentId: string | null = null;
      if (parentCommentId) {
        if (typeof parentCommentId !== 'string' || !UUID_RE.test(parentCommentId)) {
          res.status(400).json({ error: 'Invalid parent video comment ID.' });
          return;
        }
        validParentId = parentCommentId;
      }

      const versionNumber = Number(file.version_number ?? 1);
      const fileVersionId = await resolveFileVersionId(db, file);

      const { data: inserted, error } = await db
        .from('video_comments')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          file_id: fileId,
          root_file_id: String(file.root_file_id || file.id),
          file_version_id: fileVersionId,
          version_number: versionNumber,
          author_id: actor.userId,
          author_name: actor.name,
          author_role: actor.role,
          parent_comment_id: validParentId,
          timestamp_seconds: Number(ts.toFixed(3)),
          comment_content: cleanContent,
          comment_status: 'open',
        })
        .select('*')
        .single();

      if (error || !inserted) {
        res.status(500).json({ error: error?.message || 'Failed to add video comment.' });
        return;
      }

      const mins = Math.floor(ts / 60);
      const secs = Math.floor(ts % 60);
      const tc = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      const fileName = String(file.display_name || file.original_filename);

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'video_comment_added',
        relatedFileId: fileId,
        isClientVisible: true,
        summary: `${actor.name} left video feedback at ${tc} on "${fileName}" (v${versionNumber})`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'video_comment_added',
        title: `Video feedback at ${tc} on ${fileName}`,
        description: `${actor.name} (v${versionNumber}): ${cleanContent.slice(0, 120)}`,
        relatedFileId: fileId,
      });

      res.status(201).json({
        comment: {
          ...inserted,
          timestamp_seconds: Number(inserted.timestamp_seconds),
        },
      });
    }
  );

  router.patch(
    '/collab/projects/:projectId/files/:fileId/video-comments/:commentId',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const commentId = String(req.params.commentId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(commentId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot update video comments.' });
        return;
      }

      const { data: existing } = await db
        .from('video_comments')
        .select('*')
        .eq('id', commentId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Video comment not found.' });
        return;
      }

      const { commentStatus, commentContent } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (commentStatus !== undefined) {
        if (commentStatus !== 'open' && commentStatus !== 'resolved') {
          res.status(400).json({ error: 'Status must be open or resolved.' });
          return;
        }
        if (existing.author_id !== actor.userId && !actor.canManage) {
          res.status(403).json({ error: 'Insufficient permissions.' });
          return;
        }
        updates.comment_status = commentStatus;
        updates.resolved_by = commentStatus === 'resolved' ? actor.userId : null;
        updates.resolved_at = commentStatus === 'resolved' ? new Date().toISOString() : null;
      }

      if (commentContent !== undefined) {
        if (existing.author_id !== actor.userId) {
          res.status(403).json({ error: 'You can only edit your own video comment.' });
          return;
        }
        const clean = typeof commentContent === 'string' ? commentContent.trim().slice(0, 2000) : '';
        if (!clean) {
          res.status(400).json({ error: 'Comment content cannot be empty.' });
          return;
        }
        updates.comment_content = clean;
      }

      const { data: updated, error } = await db
        .from('video_comments')
        .update(updates)
        .eq('id', commentId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update video comment.' });
        return;
      }

      res.json({
        comment: {
          ...updated,
          timestamp_seconds: Number(updated.timestamp_seconds),
        },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 7. Revision Management & Server-Enforced Revision Allowance Limits
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/revisions',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [{ data: revisions, error }, { data: historyRows }, { data: projectFiles }] =
        await Promise.all([
          db
            .from('revision_requests')
            .select('*')
            .eq('project_id', projectId)
            .order('created_at', { ascending: false }),
          db
            .from('revision_history')
            .select('*')
            .eq('project_id', projectId)
            .order('created_at', { ascending: true }),
          db
            .from('project_files')
            .select('id, display_name, original_filename')
            .eq('project_id', projectId),
        ]);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const fileMap = new Map(
        (projectFiles ?? []).map((f) => [
          String(f.id),
          String(f.display_name || f.original_filename),
        ])
      );
      const historyMap = new Map<string, Array<Record<string, unknown>>>();
      for (const h of historyRows ?? []) {
        const rid = String(h.revision_id);
        const list = historyMap.get(rid) ?? [];
        list.push(h);
        historyMap.set(rid, list);
      }

      const baseLimit = Number(actor.project.revision_limit ?? 3);
      const extraGranted = Number(actor.project.additional_revision_rounds_granted ?? 0);
      const totalLimit = baseLimit + extraGranted;
      const nonCancelled = (revisions ?? []).filter(
        (r) => String(r.revision_status || r.status || 'requested') !== 'cancelled'
      );

      res.json({
        revisions: (revisions ?? []).map((r) => ({
          ...r,
          title: r.title || `Revision Round #${r.round_number}`,
          priority: r.priority || 'normal',
          revision_status: r.revision_status || r.status || 'requested',
          related_file_name: r.related_file_id ? fileMap.get(String(r.related_file_id)) ?? null : null,
          attachment_filename: r.attachment_file_id
            ? fileMap.get(String(r.attachment_file_id)) ?? null
            : null,
          history: historyMap.get(String(r.id)) ?? [],
        })),
        policy: {
          baseRevisionLimit: baseLimit,
          additionalRevisionRoundsGranted: extraGranted,
          totalRevisionLimit: totalLimit,
          revisionsUsed: nonCancelled.length,
          revisionsRemaining: Math.max(0, totalLimit - nonCancelled.length),
          requireRevisionAcknowledgment: Boolean(
            actor.project.require_revision_acknowledgment ?? true
          ),
          allowAdditionalRevisions: Boolean(actor.project.allow_additional_revisions ?? true),
        },
      });
    }
  );

  router.patch(
    '/collab/projects/:projectId/revision-settings',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canManage) {
        res.status(403).json({ error: 'Only workspace managers can configure revision limits.' });
        return;
      }

      const {
        revisionLimit,
        requireRevisionAcknowledgment,
        allowAdditionalRevisions,
        additionalRevisionRoundsGranted,
      } = req.body ?? {};

      const updates: Record<string, unknown> = {};
      if (revisionLimit !== undefined) {
        const n = Number(revisionLimit);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          res.status(400).json({ error: 'Revision limit must be between 0 and 100.' });
          return;
        }
        updates.revision_limit = Math.floor(n);
      }
      if (requireRevisionAcknowledgment !== undefined) {
        updates.require_revision_acknowledgment = Boolean(requireRevisionAcknowledgment);
      }
      if (allowAdditionalRevisions !== undefined) {
        updates.allow_additional_revisions = Boolean(allowAdditionalRevisions);
      }
      if (additionalRevisionRoundsGranted !== undefined) {
        const extra = Number(additionalRevisionRoundsGranted);
        if (!Number.isFinite(extra) || extra < 0 || extra > 50) {
          res.status(400).json({ error: 'Additional granted rounds must be between 0 and 50.' });
          return;
        }
        updates.additional_revision_rounds_granted = Math.floor(extra);
      }

      const { data: updated, error } = await db
        .from('projects')
        .update(updates)
        .eq('id', projectId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update revision settings.' });
        return;
      }

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'revision_policy_updated',
        isClientVisible: true,
        summary: `${actor.name} updated revision allowance (${Number(updated.revision_limit) + Number(updated.additional_revision_rounds_granted ?? 0)} total rounds)`,
      });

      res.json({ project: updated });
    }
  );

  router.post(
    '/collab/projects/:projectId/revisions',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot submit revision requests.' });
        return;
      }

      const {
        title,
        description,
        priority,
        relatedFileId,
        attachmentFileId,
        referenceAnnotationId,
        referenceVideoCommentId,
      } = req.body ?? {};

      const cleanTitle =
        typeof title === 'string' && title.trim().length >= 3
          ? title.trim().slice(0, 140)
          : '';
      const cleanDesc =
        typeof description === 'string' && description.trim().length >= 5
          ? description.trim().slice(0, 4000)
          : '';

      if (!cleanTitle || !cleanDesc) {
        res.status(400).json({
          error: 'Please enter both a concise revision title (min 3 chars) and detailed instructions (min 5 chars).',
        });
        return;
      }

      const safePriority = ['low', 'normal', 'high', 'urgent'].includes(priority)
        ? priority
        : 'normal';

      // Server-side authoritative revision limit check
      const { count: usedCount } = await db
        .from('revision_requests')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .neq('revision_status', 'cancelled');

      const revisionsUsed = usedCount ?? 0;
      const totalLimit =
        Number(actor.project.revision_limit ?? 3) +
        Number(actor.project.additional_revision_rounds_granted ?? 0);

      if (actor.role === 'client' && revisionsUsed >= totalLimit) {
        const allowAdditional = Boolean(actor.project.allow_additional_revisions ?? true);
        res.status(409).json({
          error: allowAdditional
            ? `Revision limit reached (${revisionsUsed} of ${totalLimit} included rounds used). Message the creator to grant an additional revision round.`
            : `Revision limit reached (${revisionsUsed} of ${totalLimit} rounds used). This project does not allow additional revision requests.`,
          revisionsUsed,
          totalLimit,
        });
        return;
      }

      let validRelatedFileId: string | null = null;
      let relatedFileVersionId: string | null = null;
      let relatedVersionNumber: number | null = null;

      if (relatedFileId && typeof relatedFileId === 'string' && UUID_RE.test(relatedFileId)) {
        const f = await resolveProjectFileForActor(db, actor, relatedFileId, false);
        if (!f) {
          res.status(404).json({ error: 'Selected deliverable file not found or inaccessible.' });
          return;
        }
        validRelatedFileId = String(f.id);
        relatedVersionNumber = Number(f.version_number ?? 1);
        relatedFileVersionId = await resolveFileVersionId(db, f);
      }

      let validAttachmentId: string | null = null;
      if (
        attachmentFileId &&
        typeof attachmentFileId === 'string' &&
        UUID_RE.test(attachmentFileId)
      ) {
        const att = await resolveProjectFileForActor(db, actor, attachmentFileId, true);
        if (!att) {
          res.status(404).json({ error: 'Attachment file not found.' });
          return;
        }
        validAttachmentId = String(att.id);
      }

      const roundNumber = revisionsUsed + 1;

      const { data: created, error } = await db
        .from('revision_requests')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          requested_by_user_id: actor.userId,
          requested_by: actor.userId,
          requested_by_name: actor.name,
          requested_by_email: actor.email,
          round_number: roundNumber,
          title: cleanTitle,
          description: cleanDesc,
          priority: safePriority,
          status: 'requested',
          revision_status: 'requested',
          related_file_id: validRelatedFileId,
          related_file_version_id: relatedFileVersionId,
          related_version_number: relatedVersionNumber,
          attachment_file_id: validAttachmentId,
          reference_annotation_id:
            typeof referenceAnnotationId === 'string' && UUID_RE.test(referenceAnnotationId)
              ? referenceAnnotationId
              : null,
          reference_video_comment_id:
            typeof referenceVideoCommentId === 'string' && UUID_RE.test(referenceVideoCommentId)
              ? referenceVideoCommentId
              : null,
        })
        .select('*')
        .single();

      if (error || !created) {
        res.status(500).json({ error: error?.message || 'Failed to submit revision request.' });
        return;
      }

      await Promise.all([
        db.from('revision_history').insert({
          revision_id: created.id,
          project_id: projectId,
          previous_status: null,
          new_status: 'requested',
          changed_by: actor.userId,
          changed_by_name: actor.name,
          explanation: `Submitted Round #${roundNumber}: ${cleanTitle}`,
        }),
        db
          .from('projects')
          .update({
            revisions_used: roundNumber,
            status: 'revision_requested',
          })
          .eq('id', projectId),
        db.from('project_messages').insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          sender_id: actor.userId,
          sender_name: actor.name,
          sender_role: 'system',
          message_type: 'revision_update',
          message_content: `${actor.name} requested Revision Round #${roundNumber}: "${cleanTitle}" (${safePriority} priority)`,
        }),
      ]);

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'revision_requested',
        relatedFileId: validRelatedFileId,
        isClientVisible: true,
        summary: `${actor.name} submitted Revision Round #${roundNumber}: "${cleanTitle}"`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'revision_requested',
        title: `Revision Round #${roundNumber} requested`,
        description: `${actor.name}: ${cleanTitle}`,
        relatedFileId: validRelatedFileId,
      });

      res.status(201).json({ revision: created });
    }
  );

  router.patch(
    '/collab/projects/:projectId/revisions/:revisionId/status',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const revisionId = String(req.params.revisionId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(revisionId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canWrite) {
        res.status(403).json({ error: 'Read-only viewers cannot modify revision requests.' });
        return;
      }

      const { data: rev } = await db
        .from('revision_requests')
        .select('*')
        .eq('id', revisionId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!rev) {
        res.status(404).json({ error: 'Revision request not found.' });
        return;
      }

      const { status: nextStatus, explanation, assignedTo, relatedFileId } = req.body ?? {};
      const validStatuses = new Set([
        'requested',
        'acknowledged',
        'in_progress',
        'submitted_for_review',
        'changes_requested',
        'completed',
        'cancelled',
      ]);

      if (typeof nextStatus !== 'string' || !validStatuses.has(nextStatus)) {
        res.status(400).json({ error: 'Invalid revision workflow status.' });
        return;
      }

      const currentStatus = String(rev.revision_status || rev.status || 'requested');

      // Authorization checks per role
      if (actor.role === 'client') {
        const clientAllowed = ['changes_requested', 'completed', 'cancelled'];
        if (!clientAllowed.includes(nextStatus)) {
          res.status(403).json({
            error: 'Clients can only mark a submitted revision complete, request changes, or cancel their request.',
          });
          return;
        }
        if (nextStatus === 'cancelled' && currentStatus !== 'requested') {
          res.status(409).json({ error: 'Only unacknowledged revision requests can be cancelled by the client.' });
          return;
        }
      } else if (!actor.canManage) {
        res.status(403).json({ error: 'Insufficient workspace permissions to update revision status.' });
        return;
      }

      const requireAck = Boolean(actor.project.require_revision_acknowledgment ?? true);
      if (
        requireAck &&
        actor.role !== 'client' &&
        currentStatus === 'requested' &&
        (nextStatus === 'submitted_for_review' || nextStatus === 'completed')
      ) {
        res.status(409).json({
          error: 'This project requires acknowledging a revision request before submitting or completing it.',
        });
        return;
      }

      const updates: Record<string, unknown> = {
        revision_status: nextStatus,
        status: mapPhase6ToLegacyRevisionStatus(nextStatus),
      };

      if (nextStatus === 'completed') {
        const nowIso = new Date().toISOString();
        updates.completed_at = nowIso;
        updates.resolved_at = nowIso;
      }

      if (assignedTo !== undefined && actor.canManage) {
        if (assignedTo === null || assignedTo === '') {
          updates.assigned_to = null;
          updates.assigned_to_name = null;
        } else if (typeof assignedTo === 'string' && UUID_RE.test(assignedTo)) {
          const assigneeName = await resolveActorName(db, assignedTo, 'Team Member');
          updates.assigned_to = assignedTo;
          updates.assigned_to_name = assigneeName;
        }
      }

      if (relatedFileId && typeof relatedFileId === 'string' && UUID_RE.test(relatedFileId)) {
        const f = await resolveProjectFileForActor(db, actor, relatedFileId, false);
        if (f) {
          updates.related_file_id = String(f.id);
          updates.related_version_number = Number(f.version_number ?? 1);
          updates.related_file_version_id = await resolveFileVersionId(db, f);
        }
      }

      const { data: updated, error } = await db
        .from('revision_requests')
        .update(updates)
        .eq('id', revisionId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update revision.' });
        return;
      }

      const cleanExplanation =
        typeof explanation === 'string' && explanation.trim()
          ? explanation.trim().slice(0, 1500)
          : null;

      await db.from('revision_history').insert({
        revision_id: revisionId,
        project_id: projectId,
        previous_status: currentStatus,
        new_status: nextStatus,
        changed_by: actor.userId,
        changed_by_name: actor.name,
        explanation: cleanExplanation,
      });

      // Recompute project revisions_used cleanly (excluding cancelled) and sync project status
      const { count: activeCount } = await db
        .from('revision_requests')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .neq('revision_status', 'cancelled');

      const projectStatusUpdate: Record<string, unknown> = {
        revisions_used: activeCount ?? 0,
      };
      if (nextStatus === 'in_progress' || nextStatus === 'acknowledged') {
        projectStatusUpdate.status = 'revision_in_progress';
      } else if (nextStatus === 'submitted_for_review') {
        projectStatusUpdate.status = 'in_review';
      } else if (nextStatus === 'changes_requested') {
        projectStatusUpdate.status = 'revision_requested';
      }
      await db.from('projects').update(projectStatusUpdate).eq('id', projectId);

      const statusLabel = nextStatus.replace(/_/g, ' ');
      await Promise.all([
        db.from('project_messages').insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          sender_id: actor.userId,
          sender_name: actor.name,
          sender_role: 'system',
          message_type: 'revision_update',
          message_content: `${actor.name} updated Revision Round #${rev.round_number} to "${statusLabel}"${cleanExplanation ? ` — ${cleanExplanation}` : ''}`,
        }),
        emitActivity(db, {
          projectId,
          workspaceId: actor.workspaceId,
          actorUserId: actor.userId,
          actorName: actor.name,
          actionType: `revision_${nextStatus}`,
          relatedFileId: updated.related_file_id ? String(updated.related_file_id) : null,
          isClientVisible: true,
          summary: `${actor.name} marked Revision Round #${rev.round_number} as ${statusLabel}`,
        }),
      ]);

      const notifTypeMap: Record<string, string> = {
        acknowledged: 'revision_acknowledged',
        in_progress: 'revision_in_progress',
        submitted_for_review: 'revision_submitted_for_review',
        completed: 'revision_completed',
        changes_requested: 'revision_requested',
      };
      if (notifTypeMap[nextStatus]) {
        await notifyProjectCounterparts(db, {
          actor,
          notificationType: notifTypeMap[nextStatus],
          title: `Revision Round #${rev.round_number}: ${statusLabel}`,
          description: cleanExplanation || `${actor.name} updated revision status to ${statusLabel}.`,
          relatedFileId: updated.related_file_id ? String(updated.related_file_id) : null,
        });
      }

      res.json({ revision: updated });
    }
  );

  // ---------------------------------------------------------------------------
  // 8. File Version History, Image Preview Comparison & Non-Destructive Restore
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/files/:fileId/versions',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'File not found or inaccessible.' });
        return;
      }

      const rootId = String(file.root_file_id || file.id);
      const [{ data: versionRows }, { data: fvRows }] = await Promise.all([
        db
          .from('project_files')
          .select('*')
          .eq('project_id', projectId)
          .or(`id.eq.${rootId},root_file_id.eq.${rootId}`)
          .is('deleted_at', null)
          .eq('storage_status', 'stored')
          .order('version_number', { ascending: false }),
        db
          .from('file_versions')
          .select('id, file_id, version_number')
          .eq('project_id', projectId),
      ]);

      const fvMap = new Map(
        (fvRows ?? []).map((fv) => [`${fv.file_id}:${fv.version_number}`, String(fv.id)])
      );

      const uploaderIds = Array.from(
        new Set((versionRows ?? []).map((v) => v.uploaded_by).filter(Boolean).map(String))
      );
      const { data: uploaders } =
        uploaderIds.length > 0
          ? await db.from('profiles').select('id, full_name, email').in('id', uploaderIds)
          : { data: [] };
      const uploaderMap = new Map(
        (uploaders ?? []).map((u) => [String(u.id), u.full_name || u.email || 'Creator'])
      );

      const versions = (versionRows ?? []).map((v) => {
        const ext = String(v.file_extension || '').toLowerCase();
        const meta = (v.metadata_json ?? {}) as Record<string, unknown>;
        const previewable =
          meta.isActiveUntrusted !== true &&
          (SAFE_IMAGE_PREVIEW_EXTS.has(ext) || SAFE_VIDEO_PREVIEW_EXTS.has(ext) || ext === 'pdf');

        return {
          id: String(v.id),
          root_file_id: rootId,
          file_version_id: fvMap.get(`${v.id}:${v.version_number ?? 1}`) ?? null,
          version_number: Number(v.version_number ?? 1),
          original_filename: String(v.original_filename),
          display_name: String(v.display_name || v.original_filename),
          mime_type: String(v.mime_type),
          file_extension: ext,
          file_size_bytes: Number(v.file_size_bytes ?? 0),
          sha256_checksum: String(v.sha256_checksum || ''),
          is_latest_version: Boolean(v.is_latest_version),
          uploaded_by: v.uploaded_by ? String(v.uploaded_by) : null,
          uploader_name: v.uploaded_by
            ? uploaderMap.get(String(v.uploaded_by)) ?? 'Creator'
            : 'Creator',
          created_at: String(v.created_at),
          checksum_verified: Boolean(v.checksum_verified),
          previewable,
        };
      });

      res.json({
        versions,
        supportsImageComparison: SAFE_IMAGE_PREVIEW_EXTS.has(
          String(file.file_extension || '').toLowerCase()
        ),
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/files/:fileId/versions/:versionFileId/restore',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const fileId = String(req.params.fileId || '');
      const versionFileId = String(req.params.versionFileId || '');
      if (
        !UUID_RE.test(projectId) ||
        !UUID_RE.test(fileId) ||
        !UUID_RE.test(versionFileId)
      ) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canManage) {
        res.status(403).json({ error: 'Only workspace managers can restore earlier file versions.' });
        return;
      }

      const { data: targetVersion } = await db
        .from('project_files')
        .select('*')
        .eq('id', versionFileId)
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null)
        .maybeSingle();

      if (!targetVersion) {
        res.status(404).json({ error: 'Target file version not found.' });
        return;
      }

      const rootId = String(targetVersion.root_file_id || targetVersion.id);

      // Demote other versions in lineage WITHOUT overwriting or deleting any storage objects
      await db
        .from('project_files')
        .update({ is_latest_version: false })
        .eq('project_id', projectId)
        .or(`id.eq.${rootId},root_file_id.eq.${rootId}`)
        .neq('id', versionFileId);

      const { data: restored, error } = await db
        .from('project_files')
        .update({ is_latest_version: true })
        .eq('id', versionFileId)
        .select('*')
        .single();

      if (error || !restored) {
        res.status(500).json({ error: error?.message || 'Failed to restore version pointer.' });
        return;
      }

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'file_version_restored',
        relatedFileId: versionFileId,
        isClientVisible: true,
        summary: `${actor.name} restored "${restored.display_name || restored.original_filename}" v${restored.version_number} as active version`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'new_file_version_uploaded',
        title: `Active version updated: ${restored.display_name || restored.original_filename}`,
        description: `${actor.name} restored Version ${restored.version_number} as the active deliverable version.`,
        relatedFileId: versionFileId,
      });

      res.json({ restoredFile: restored });
    }
  );

  // ---------------------------------------------------------------------------
  // 9. Version-Bound Client Deliverable Approval Workflow
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/approvals',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [{ data: requests, error }, { data: history }, { data: files }] = await Promise.all([
        db
          .from('approval_requests')
          .select('*')
          .eq('project_id', projectId)
          .order('submitted_at', { ascending: false }),
        db
          .from('approval_history')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        db
          .from('project_files')
          .select('id, display_name, original_filename, mime_type, file_size_bytes, sha256_checksum')
          .eq('project_id', projectId),
      ]);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const fileMap = new Map((files ?? []).map((f) => [String(f.id), f]));

      res.json({
        approvals: (requests ?? []).map((a) => {
          const f = fileMap.get(String(a.file_id));
          return {
            ...a,
            file_name: f ? String(f.display_name || f.original_filename) : 'Deliverable',
            file_mime_type: f ? String(f.mime_type) : undefined,
            file_size_bytes: f ? Number(f.file_size_bytes ?? 0) : undefined,
            sha256_checksum: f ? String(f.sha256_checksum || '') : undefined,
          };
        }),
        history: (history ?? []).map((h) => {
          const f = fileMap.get(String(h.file_id));
          return {
            ...h,
            file_name: f ? String(f.display_name || f.original_filename) : 'Deliverable',
          };
        }),
      });
    }
  );

  router.post(
    '/collab/projects/:projectId/approvals',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canManage) {
        res.status(403).json({ error: 'Only workspace managers can submit deliverables for approval.' });
        return;
      }

      const { fileId, submissionComment } = req.body ?? {};
      if (typeof fileId !== 'string' || !UUID_RE.test(fileId)) {
        res.status(400).json({ error: 'Select a valid deliverable file version.' });
        return;
      }

      const file = await resolveProjectFileForActor(db, actor, fileId, false);
      if (!file) {
        res.status(404).json({ error: 'Deliverable file version not found.' });
        return;
      }

      const { data: pendingSameVersion } = await db
        .from('approval_requests')
        .select('id')
        .eq('project_id', projectId)
        .eq('file_id', fileId)
        .eq('approval_status', 'awaiting_client_review')
        .maybeSingle();

      if (pendingSameVersion) {
        res.status(409).json({
          error: 'This exact deliverable version is already awaiting client review.',
        });
        return;
      }

      const versionNumber = Number(file.version_number ?? 1);
      const fileVersionId = await resolveFileVersionId(db, file);
      const cleanComment =
        typeof submissionComment === 'string' && submissionComment.trim()
          ? submissionComment.trim().slice(0, 2000)
          : null;

      // Ensure the submitted deliverable is visible to the client in client portal
      const { data: existingVis } = await db
        .from('project_client_visible_files')
        .select('id, visibility_status')
        .eq('project_id', projectId)
        .eq('file_id', fileId)
        .maybeSingle();

      if (!existingVis || existingVis.visibility_status === 'hidden') {
        await db.from('project_client_visible_files').upsert(
          {
            project_id: projectId,
            workspace_id: actor.workspaceId,
            file_id: fileId,
            visibility_status: 'preview_only',
            added_by: actor.userId,
          },
          { onConflict: 'project_id,file_id' }
        );
      }

      const { data: created, error } = await db
        .from('approval_requests')
        .insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          file_id: fileId,
          root_file_id: String(file.root_file_id || file.id),
          file_version_id: fileVersionId,
          version_number: versionNumber,
          submitted_by: actor.userId,
          submitted_by_name: actor.name,
          approval_status: 'awaiting_client_review',
          submission_comment: cleanComment,
        })
        .select('*')
        .single();

      if (error || !created) {
        res.status(500).json({ error: error?.message || 'Failed to submit for approval.' });
        return;
      }

      const fileName = String(file.display_name || file.original_filename);
      await Promise.all([
        db.from('approval_history').insert({
          approval_request_id: created.id,
          project_id: projectId,
          file_id: fileId,
          file_version_id: fileVersionId,
          version_number: versionNumber,
          previous_status: 'not_submitted',
          new_status: 'awaiting_client_review',
          actor_id: actor.userId,
          actor_name: actor.name,
          comment: cleanComment,
        }),
        db.from('projects').update({ status: 'in_review' }).eq('id', projectId),
        db.from('project_messages').insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          sender_id: actor.userId,
          sender_name: actor.name,
          sender_role: 'system',
          message_type: 'approval_update',
          message_content: `${actor.name} submitted "${fileName}" (Version ${versionNumber}) for formal client approval${cleanComment ? ` — ${cleanComment}` : ''}`,
        }),
      ]);

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType: 'approval_requested',
        relatedFileId: fileId,
        isClientVisible: true,
        summary: `${actor.name} submitted "${fileName}" v${versionNumber} for client review`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType: 'approval_requested',
        title: `Deliverable ready for approval: ${fileName} (v${versionNumber})`,
        description: cleanComment || `${actor.name} submitted Version ${versionNumber} for your formal review.`,
        relatedFileId: fileId,
      });

      res.status(201).json({ approval: created });
    }
  );

  router.post(
    '/collab/projects/:projectId/approvals/:approvalId/decide',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const approvalId = String(req.params.approvalId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(approvalId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (actor.role !== 'client') {
        res.status(403).json({
          error: 'Only an authorized client for this project can approve or request changes on submitted deliverables.',
        });
        return;
      }

      const { decision, decisionComment } = req.body ?? {};
      if (decision !== 'approved' && decision !== 'changes_requested') {
        res.status(400).json({ error: 'Decision must be "approved" or "changes_requested".' });
        return;
      }

      const { data: approval } = await db
        .from('approval_requests')
        .select('*')
        .eq('id', approvalId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!approval) {
        res.status(404).json({ error: 'Approval submission not found.' });
        return;
      }
      if (approval.approval_status !== 'awaiting_client_review') {
        res.status(409).json({
          error: `This version submission has status "${approval.approval_status}" and cannot be decided again.`,
        });
        return;
      }

      // Verify exact file version still exists and is stored
      const { data: file } = await db
        .from('project_files')
        .select('id, display_name, original_filename, version_number')
        .eq('id', approval.file_id)
        .eq('project_id', projectId)
        .eq('storage_status', 'stored')
        .is('deleted_at', null)
        .maybeSingle();

      if (!file) {
        res.status(409).json({ error: 'The submitted file version is no longer available.' });
        return;
      }

      const cleanComment =
        typeof decisionComment === 'string' && decisionComment.trim()
          ? decisionComment.trim().slice(0, 2000)
          : null;

      if (decision === 'changes_requested' && !cleanComment) {
        res.status(400).json({ error: 'Please explain what changes are needed when requesting changes.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error } = await db
        .from('approval_requests')
        .update({
          approval_status: decision,
          decided_by: actor.userId,
          decided_by_name: actor.name,
          decided_at: nowIso,
          decision_comment: cleanComment,
        })
        .eq('id', approvalId)
        .eq('approval_status', 'awaiting_client_review')
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to record approval decision.' });
        return;
      }

      const fileName = String(file.display_name || file.original_filename);
      const versionNumber = Number(approval.version_number ?? 1);

      await Promise.all([
        db.from('approval_history').insert({
          approval_request_id: approvalId,
          project_id: projectId,
          file_id: String(approval.file_id),
          file_version_id: approval.file_version_id,
          version_number: versionNumber,
          previous_status: 'awaiting_client_review',
          new_status: decision,
          actor_id: actor.userId,
          actor_name: actor.name,
          comment: cleanComment,
        }),
        db
          .from('projects')
          .update({
            status: decision === 'approved' ? 'approved' : 'revision_requested',
          })
          .eq('id', projectId),
        db.from('project_messages').insert({
          project_id: projectId,
          workspace_id: actor.workspaceId,
          sender_id: actor.userId,
          sender_name: actor.name,
          sender_role: 'system',
          message_type: 'approval_update',
          message_content:
            decision === 'approved'
              ? `${actor.name} formally APPROVED "${fileName}" (Version ${versionNumber})${cleanComment ? ` — "${cleanComment}"` : ''}`
              : `${actor.name} requested changes on "${fileName}" (Version ${versionNumber}) — "${cleanComment}"`,
        }),
      ]);

      await emitActivity(db, {
        projectId,
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorName: actor.name,
        actionType:
          decision === 'approved' ? 'deliverable_approved' : 'deliverable_changes_requested',
        relatedFileId: String(approval.file_id),
        isClientVisible: true,
        summary:
          decision === 'approved'
            ? `${actor.name} approved "${fileName}" (v${versionNumber})`
            : `${actor.name} requested changes on "${fileName}" (v${versionNumber})`,
      });

      await notifyProjectCounterparts(db, {
        actor,
        notificationType:
          decision === 'approved' ? 'deliverable_approved' : 'deliverable_changes_requested',
        title:
          decision === 'approved'
            ? `Client approved ${fileName} (v${versionNumber})`
            : `Changes requested on ${fileName} (v${versionNumber})`,
        description: cleanComment || `${actor.name} ${decision === 'approved' ? 'approved' : 'requested changes on'} Version ${versionNumber}.`,
        relatedFileId: String(approval.file_id),
      });

      res.json({ approval: updated });
    }
  );

  router.post(
    '/collab/projects/:projectId/approvals/:approvalId/withdraw',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      const approvalId = String(req.params.approvalId || '');
      if (!UUID_RE.test(projectId) || !UUID_RE.test(approvalId)) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor || !actor.canManage) {
        res.status(403).json({ error: 'Only workspace managers can withdraw approval requests.' });
        return;
      }

      const { data: approval } = await db
        .from('approval_requests')
        .select('*')
        .eq('id', approvalId)
        .eq('project_id', projectId)
        .maybeSingle();

      if (!approval || approval.approval_status !== 'awaiting_client_review') {
        res.status(409).json({ error: 'Only awaiting approval requests can be withdrawn.' });
        return;
      }

      const { data: updated, error } = await db
        .from('approval_requests')
        .update({ approval_status: 'withdrawn' })
        .eq('id', approvalId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to withdraw approval request.' });
        return;
      }

      await db.from('approval_history').insert({
        approval_request_id: approvalId,
        project_id: projectId,
        file_id: String(approval.file_id),
        file_version_id: approval.file_version_id,
        version_number: Number(approval.version_number ?? 1),
        previous_status: 'awaiting_client_review',
        new_status: 'withdrawn',
        actor_id: actor.userId,
        actor_name: actor.name,
        comment: 'Withdrawn by creator before client decision.',
      });

      res.json({ approval: updated });
    }
  );

  // ---------------------------------------------------------------------------
  // 10. Chronological Project Activity Timeline
  // ---------------------------------------------------------------------------
  router.get(
    '/collab/projects/:projectId/activity',
    deps.requireSupabaseUser,
    async (req: CollaborationAuthRequest, res: Response) => {
      const db = getDb(req);
      if (!db || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }
      const projectId = String(req.params.projectId || '');
      if (!UUID_RE.test(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }

      const actor = await resolveCollaborationActor(
        db,
        projectId,
        req.authUser.id,
        req.authUser.email
      );
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      let query = db
        .from('project_activity')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(80);

      if (actor.role === 'client') {
        query = query.eq('is_client_visible', true);
      }

      const { data: rows, error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const filtered = (rows ?? []).filter((r) => {
        const type = String(r.action_type || '');
        if (category === 'all') return true;
        if (category === 'messages') return type.includes('message');
        if (category === 'feedback')
          return type.includes('comment') || type.includes('annotation') || type.includes('video');
        if (category === 'revisions') return type.includes('revision');
        if (category === 'approvals') return type.includes('approval') || type.includes('approved') || type.includes('changes_requested');
        if (category === 'files') return type.includes('file') || type.includes('download') || type.includes('version');
        return true;
      });

      res.json({ activity: filtered });
    }
  );

  return router;
}
