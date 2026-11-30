import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashIpAddress } from './fileSecurity.ts';
import {
  resolveProjectTeamAccess,
  resolveWorkspaceMemberContext,
  trackAnalyticsEvent,
} from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DateRangePreset = 'today' | '7d' | '30d' | '90d' | '6m' | '12m' | 'all' | 'custom';

export interface AnalyticsAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface AnalyticsRouterDeps {
  getSupabaseForRequest: (req: AnalyticsAuthRequest) => SupabaseClient | null;
  getSupabaseAdmin: () => SupabaseClient | null;
  getSupabasePublicClient: () => SupabaseClient | null;
  requireSupabaseUser: (
    req: AnalyticsAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

interface DateWindow {
  preset: DateRangePreset;
  startIso: string | null;
  endIso: string;
  prevStartIso: string | null;
  prevEndIso: string | null;
  bucketUnit: 'day' | 'week' | 'month';
}

function resolveDateWindow(query: Request['query']): DateWindow {
  const rawRange = String(query.range || '30d').trim() as DateRangePreset;
  const validPresets: DateRangePreset[] = [
    'today',
    '7d',
    '30d',
    '90d',
    '6m',
    '12m',
    'all',
    'custom',
  ];
  const preset: DateRangePreset = validPresets.includes(rawRange) ? rawRange : '30d';

  const now = new Date();
  let end = new Date(now);
  let start: Date | null = null;

  if (preset === 'custom') {
    const rawFrom = typeof query.from === 'string' ? new Date(query.from) : null;
    const rawTo = typeof query.to === 'string' ? new Date(query.to) : null;
    if (rawFrom && Number.isFinite(rawFrom.getTime())) {
      rawFrom.setHours(0, 0, 0, 0);
      start = rawFrom;
    }
    if (rawTo && Number.isFinite(rawTo.getTime())) {
      rawTo.setHours(23, 59, 59, 999);
      end = rawTo;
    }
  } else if (preset === 'today') {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
  } else if (preset === '7d') {
    start = new Date(now.getTime() - 7 * 86_400_000);
  } else if (preset === '30d') {
    start = new Date(now.getTime() - 30 * 86_400_000);
  } else if (preset === '90d') {
    start = new Date(now.getTime() - 90 * 86_400_000);
  } else if (preset === '6m') {
    start = new Date(now);
    start.setMonth(start.getMonth() - 6);
  } else if (preset === '12m') {
    start = new Date(now);
    start.setFullYear(start.getFullYear() - 1);
  } else if (preset === 'all') {
    start = null;
  }

  let prevStartIso: string | null = null;
  let prevEndIso: string | null = null;

  if (start) {
    const durationMs = Math.max(86_400_000, end.getTime() - start.getTime());
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(start.getTime() - durationMs);
    prevStartIso = prevStart.toISOString();
    prevEndIso = prevEnd.toISOString();
  }

  const bucketUnit: 'day' | 'week' | 'month' =
    preset === '6m' || preset === '12m' || preset === 'all'
      ? 'month'
      : preset === '90d'
        ? 'week'
        : 'day';

  return {
    preset,
    startIso: start ? start.toISOString() : null,
    endIso: end.toISOString(),
    prevStartIso,
    prevEndIso,
    bucketUnit,
  };
}

function getBucketKey(isoDate: string, unit: 'day' | 'week' | 'month'): string {
  const d = new Date(isoDate);
  if (!Number.isFinite(d.getTime())) return isoDate.slice(0, 10);
  if (unit === 'month') {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  if (unit === 'week') {
    const day = d.getUTCDay();
    const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
    return monday.toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 10);
}

function isWithinRange(iso: string | null | undefined, startIso: string | null, endIso: string): boolean {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return false;
  if (startIso && ts < new Date(startIso).getTime()) return false;
  if (ts > new Date(endIso).getTime()) return false;
  return true;
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function createAnalyticsRouter({
  getSupabaseForRequest,
  getSupabaseAdmin,
  getSupabasePublicClient,
  requireSupabaseUser,
}: AnalyticsRouterDeps) {
  const router = Router();

  function getServerClient(req?: AnalyticsAuthRequest): SupabaseClient | null {
    return getSupabaseAdmin() ?? (req ? getSupabaseForRequest(req) : null) ?? getSupabasePublicClient();
  }

  // ---------------------------------------------------------------------------
  // POST /api/analytics/track — Record real non-fabricated view / interaction event
  // ---------------------------------------------------------------------------
  router.post('/analytics/track', async (req: AnalyticsAuthRequest, res: Response) => {
    const { projectId, eventType, resourceType, resourceId, slug } = req.body ?? {};
    const admin = getServerClient(req);
    if (!admin) {
      res.status(202).json({ tracked: false });
      return;
    }

    const allowedEvents = new Set([
      'project_website_view',
      'file_preview_view',
      'client_portal_view',
      'guest_portal_view',
    ]);
    if (typeof eventType !== 'string' || !allowedEvents.has(eventType)) {
      res.status(400).json({ error: 'Unsupported analytics event type.' });
      return;
    }

    let resolvedProjectId: string | null =
      typeof projectId === 'string' && UUID_RE.test(projectId) ? projectId : null;
    let resolvedWorkspaceId: string | null = null;

    if (resolvedProjectId) {
      const { data: proj } = await admin
        .from('projects')
        .select('id, workspace_id')
        .eq('id', resolvedProjectId)
        .maybeSingle();
      if (proj) {
        resolvedWorkspaceId = String(proj.workspace_id);
      }
    } else if (typeof slug === 'string' && slug.trim()) {
      const { data: site } = await admin
        .from('project_websites')
        .select('project_id, workspace_id')
        .eq('slug', slug.trim().toLowerCase())
        .maybeSingle();
      if (site) {
        resolvedProjectId = String(site.project_id);
        resolvedWorkspaceId = String(site.workspace_id);
      }
    }

    if (!resolvedWorkspaceId || !resolvedProjectId) {
      res.status(202).json({ tracked: false });
      return;
    }

    const forwardedFor = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwardedFor === 'string'
        ? forwardedFor.split(',')[0].trim()
        : req.ip || 'unknown';
    const ipHash = hashIpAddress(`${rawIp}:${req.headers['user-agent'] || ''}`);
    const hourKey = new Date().toISOString().slice(0, 13);

    await trackAnalyticsEvent(admin, {
      workspaceId: resolvedWorkspaceId,
      projectId: resolvedProjectId,
      eventType,
      visitorHash: ipHash,
      resourceType: typeof resourceType === 'string' ? resourceType.slice(0, 40) : null,
      resourceId: typeof resourceId === 'string' ? resourceId.slice(0, 80) : null,
      dedupeKey: `${eventType}:${resolvedProjectId}:${resourceId || 'root'}:${ipHash}:${hourKey}`,
      metadata: {
        slug: typeof slug === 'string' ? slug : null,
      },
    });

    res.json({ tracked: true });
  });

  // ---------------------------------------------------------------------------
  // GET /api/analytics/overview — Workspace Analytics Overview (Role-Scoped)
  // ---------------------------------------------------------------------------
  router.get(
    '/analytics/overview',
    requireSupabaseUser,
    async (req: AnalyticsAuthRequest, res: Response) => {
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

      const window = resolveDateWindow(req.query);
      const workspaceId = memberCtx.workspaceId;

      let projectsQuery = client
        .from('projects')
        .select('id, title, status, template_category, client_id, deadline, created_at, updated_at')
        .eq('workspace_id', workspaceId);

      if (!memberCtx.canAccessAllProjects) {
        if (memberCtx.assignedProjectIds.length === 0) {
          res.json({
            dateRange: window,
            scope: 'assigned_projects',
            projectMetrics: {
              total: 0,
              active: 0,
              inReview: 0,
              completed: 0,
              archived: 0,
              onTimeRate: null,
              byStatus: [],
              byCategory: [],
            },
            clientMetrics: { totalClients: 0, activeClients: 0, authenticatedClients: 0, guestSessions: 0 },
            engagementMetrics: {
              websiteViews: 0,
              estimatedUniqueVisitors: 0,
              filePreviewViews: 0,
              originalDownloadsAllowed: 0,
              downloadAttemptsDenied: 0,
              messagesSent: 0,
              commentsAndAnnotations: 0,
            },
            productivityMetrics: {
              revisionsRequested: 0,
              revisionsResolved: 0,
              approvalsRequested: 0,
              approvalsCompleted: 0,
              avgApprovalResponseHours: null,
              avgRevisionTurnaroundHours: null,
            },
            storageMetrics: { totalBytes: 0, originalsBytes: 0, previewsBytes: 0, attachmentsBytes: 0, fileCount: 0, quotaBytes: Number(memberCtx.workspace.storage_quota_bytes || 5368709120) },
            timeSeries: [],
            topProjects: [],
            recentActivity: [],
            comparison: { available: false },
          });
          return;
        }
        projectsQuery = projectsQuery.in('id', memberCtx.assignedProjectIds);
      }

      const [{ data: projects }, { data: clients }, { data: storage }] = await Promise.all([
        projectsQuery,
        memberCtx.canAccessAllProjects
          ? client.from('clients').select('id, full_name, email, invite_status, created_at').eq('workspace_id', workspaceId)
          : Promise.resolve({ data: [] }),
        client.from('storage_usage').select('*').eq('workspace_id', workspaceId).maybeSingle(),
      ]);

      const scopedProjects = projects ?? [];
      const projectIds = scopedProjects.map((p) => String(p.id));
      const safeProjectFilter = projectIds.length > 0 ? projectIds : ['00000000-0000-0000-0000-000000000000'];

      const [
        { data: events },
        { data: downloads },
        { data: messages },
        { data: fileComments },
        { data: annotations },
        { data: videoComments },
        { data: revisions },
        { data: approvals },
        { data: activities },
        { data: files },
      ] = await Promise.all([
        client
          .from('analytics_events')
          .select('id, project_id, event_type, visitor_hash, actor_user_id, actor_role, is_internal_preview, client_id, guest_access_id, created_at')
          .eq('workspace_id', workspaceId)
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(5000),
        client
          .from('download_records')
          .select('id, project_id, file_id, authorization_status, denial_reason, requester_user_id, requester_guest_access_id, created_at')
          .eq('workspace_id', workspaceId)
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(5000),
        client
          .from('project_messages')
          .select('id, project_id, sender_role, created_at')
          .in('project_id', safeProjectFilter)
          .is('deleted_at', null)
          .lte('created_at', window.endIso)
          .limit(5000),
        client
          .from('file_comments')
          .select('id, project_id, author_role, created_at')
          .in('project_id', safeProjectFilter)
          .is('deleted_at', null)
          .lte('created_at', window.endIso)
          .limit(3000),
        client
          .from('image_annotations')
          .select('id, project_id, author_role, created_at')
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(3000),
        client
          .from('video_comments')
          .select('id, project_id, author_role, created_at')
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(3000),
        client
          .from('revision_requests')
          .select('id, project_id, status, created_at, completed_at, updated_at')
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(2000),
        client
          .from('approval_requests')
          .select('id, project_id, status, created_at, responded_at')
          .in('project_id', safeProjectFilter)
          .lte('created_at', window.endIso)
          .limit(2000),
        client
          .from('project_activity')
          .select('id, project_id, actor_name, action_type, event_category, summary, created_at')
          .eq('workspace_id', workspaceId)
          .in('project_id', safeProjectFilter)
          .order('created_at', { ascending: false })
          .limit(15),
        client
          .from('project_files')
          .select('id, project_id, file_size_bytes, is_original')
          .in('project_id', safeProjectFilter)
          .eq('storage_status', 'stored')
          .is('deleted_at', null),
      ]);

      // Project metrics breakdown
      const statusCounts = new Map<string, number>();
      const categoryCounts = new Map<string, number>();
      let completedOnOrBeforeDeadline = 0;
      let completedWithDeadline = 0;

      for (const p of scopedProjects) {
        statusCounts.set(p.status, (statusCounts.get(p.status) ?? 0) + 1);
        categoryCounts.set(p.template_category, (categoryCounts.get(p.template_category) ?? 0) + 1);
        if ((p.status === 'completed' || p.status === 'approved') && p.deadline) {
          completedWithDeadline += 1;
          if (new Date(String(p.updated_at)).getTime() <= new Date(`${p.deadline}T23:59:59Z`).getTime()) {
            completedOnOrBeforeDeadline += 1;
          }
        }
      }

      // Filter events cleanly for current window & prior window
      const curEvents = (events ?? []).filter(
        (e) => !e.is_internal_preview && isWithinRange(e.created_at, window.startIso, window.endIso)
      );
      const prevEvents =
        window.prevStartIso && window.prevEndIso
          ? (events ?? []).filter(
              (e) => !e.is_internal_preview && isWithinRange(e.created_at, window.prevStartIso, window.prevEndIso!)
            )
          : [];

      const curDownloads = (downloads ?? []).filter((d) =>
        isWithinRange(d.created_at, window.startIso, window.endIso)
      );
      const prevDownloads =
        window.prevStartIso && window.prevEndIso
          ? (downloads ?? []).filter((d) =>
              isWithinRange(d.created_at, window.prevStartIso, window.prevEndIso!)
            )
          : [];

      const curMessages = (messages ?? []).filter((m) =>
        isWithinRange(m.created_at, window.startIso, window.endIso)
      );
      const prevMessages =
        window.prevStartIso && window.prevEndIso
          ? (messages ?? []).filter((m) =>
              isWithinRange(m.created_at, window.prevStartIso, window.prevEndIso!)
            )
          : [];

      const curFeedback = [
        ...(fileComments ?? []),
        ...(annotations ?? []),
        ...(videoComments ?? []),
      ].filter((f) => isWithinRange(f.created_at, window.startIso, window.endIso));

      const curRevisions = (revisions ?? []).filter((r) =>
        isWithinRange(r.created_at, window.startIso, window.endIso)
      );
      const curApprovals = (approvals ?? []).filter((a) =>
        isWithinRange(a.created_at, window.startIso, window.endIso)
      );

      // Unique visitor hashes (website views + portal views)
      const websiteViewEvents = curEvents.filter((e) => e.event_type === 'project_website_view');
      const visitorHashes = new Set<string>();
      const guestSessions = new Set<string>();
      const activeClientIds = new Set<string>();

      for (const e of curEvents) {
        if (e.visitor_hash) visitorHashes.add(String(e.visitor_hash));
        if (e.guest_access_id) guestSessions.add(String(e.guest_access_id));
        if (e.client_id) activeClientIds.add(String(e.client_id));
      }

      const previewViews = curEvents.filter((e) => e.event_type === 'file_preview_view').length;
      const allowedDownloads = curDownloads.filter((d) => d.authorization_status === 'allowed').length;
      const deniedDownloads = curDownloads.filter((d) => d.authorization_status === 'denied').length;

      // Approval & revision real response durations
      const approvalHours: number[] = [];
      for (const a of curApprovals) {
        if (a.responded_at && a.created_at) {
          const hrs = (new Date(a.responded_at).getTime() - new Date(a.created_at).getTime()) / 3_600_000;
          if (hrs >= 0 && hrs < 5000) approvalHours.push(hrs);
        }
      }
      const revisionHours: number[] = [];
      for (const r of curRevisions) {
        if (r.completed_at && r.created_at) {
          const hrs = (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) / 3_600_000;
          if (hrs >= 0 && hrs < 5000) revisionHours.push(hrs);
        }
      }

      // Build chronological time series across real data buckets
      const bucketMap = new Map<
        string,
        {
          bucket: string;
          websiteViews: number;
          filePreviewViews: number;
          originalDownloads: number;
          messages: number;
          approvalsAndRevisions: number;
        }
      >();
      const touchBucket = (iso: string) => {
        const key = getBucketKey(iso, window.bucketUnit);
        if (!bucketMap.has(key)) {
          bucketMap.set(key, {
            bucket: key,
            websiteViews: 0,
            filePreviewViews: 0,
            originalDownloads: 0,
            messages: 0,
            approvalsAndRevisions: 0,
          });
        }
        return bucketMap.get(key)!;
      };

      for (const e of curEvents) {
        const b = touchBucket(e.created_at);
        if (e.event_type === 'project_website_view') b.websiteViews += 1;
        if (e.event_type === 'file_preview_view') b.filePreviewViews += 1;
      }
      for (const d of curDownloads) {
        if (d.authorization_status === 'allowed') {
          touchBucket(d.created_at).originalDownloads += 1;
        }
      }
      for (const m of curMessages) {
        touchBucket(m.created_at).messages += 1;
      }
      for (const r of curRevisions) {
        touchBucket(r.created_at).approvalsAndRevisions += 1;
      }
      for (const a of curApprovals) {
        touchBucket(a.created_at).approvalsAndRevisions += 1;
      }

      const timeSeries = Array.from(bucketMap.values()).sort((a, b) =>
        a.bucket.localeCompare(b.bucket)
      );

      // Top projects ranked by engagement
      const projEngagement = new Map<
        string,
        { views: number; downloads: number; messages: number; revisions: number; approvals: number; filesCount: number }
      >();
      for (const p of scopedProjects) {
        projEngagement.set(String(p.id), {
          views: 0,
          downloads: 0,
          messages: 0,
          revisions: 0,
          approvals: 0,
          filesCount: 0,
        });
      }
      for (const e of curEvents) {
        const row = projEngagement.get(String(e.project_id));
        if (row && (e.event_type === 'project_website_view' || e.event_type === 'file_preview_view')) {
          row.views += 1;
        }
      }
      for (const d of curDownloads) {
        const row = projEngagement.get(String(d.project_id));
        if (row && d.authorization_status === 'allowed') row.downloads += 1;
      }
      for (const m of curMessages) {
        const row = projEngagement.get(String(m.project_id));
        if (row) row.messages += 1;
      }
      for (const r of curRevisions) {
        const row = projEngagement.get(String(r.project_id));
        if (row) row.revisions += 1;
      }
      for (const a of curApprovals) {
        const row = projEngagement.get(String(a.project_id));
        if (row) row.approvals += 1;
      }
      for (const f of files ?? []) {
        const row = projEngagement.get(String(f.project_id));
        if (row) row.filesCount += 1;
      }

      const topProjects = scopedProjects
        .map((p) => {
          const stats = projEngagement.get(String(p.id))!;
          const score =
            stats.views + stats.downloads * 3 + stats.messages * 2 + stats.approvals * 4;
          return {
            id: p.id,
            title: p.title,
            status: p.status,
            template_category: p.template_category,
            ...stats,
            engagementScore: score,
          };
        })
        .sort((a, b) => b.engagementScore - a.engagementScore)
        .slice(0, 8);

      const prevHasData =
        prevEvents.length > 0 || prevDownloads.length > 0 || prevMessages.length > 0;
      const prevWebsiteViews = prevEvents.filter(
        (e) => e.event_type === 'project_website_view'
      ).length;
      const prevAllowedDownloads = prevDownloads.filter(
        (d) => d.authorization_status === 'allowed'
      ).length;

      const projectTitleMap = new Map(scopedProjects.map((p) => [String(p.id), String(p.title)]));

      res.json({
        dateRange: window,
        scope: memberCtx.canAccessAllProjects ? 'workspace' : 'assigned_projects',
        projectMetrics: {
          total: scopedProjects.length,
          active: scopedProjects.filter((p) =>
            ['in_progress', 'in_review', 'revision_requested', 'revision_in_progress'].includes(
              String(p.status)
            )
          ).length,
          inReview: scopedProjects.filter((p) => p.status === 'in_review').length,
          completed: scopedProjects.filter((p) =>
            ['approved', 'completed'].includes(String(p.status))
          ).length,
          archived: scopedProjects.filter((p) => p.status === 'archived').length,
          onTimeRate:
            completedWithDeadline > 0
              ? Math.round((completedOnOrBeforeDeadline / completedWithDeadline) * 100)
              : null,
          byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
          byCategory: Array.from(categoryCounts.entries()).map(([category, count]) => ({
            category,
            count,
          })),
        },
        clientMetrics: {
          totalClients: (clients ?? []).length,
          activeClients:
            activeClientIds.size ||
            new Set(scopedProjects.map((p) => p.client_id).filter(Boolean)).size,
          authenticatedClients: (clients ?? []).filter((c) => c.invite_status === 'accepted').length,
          guestSessions: guestSessions.size,
        },
        engagementMetrics: {
          websiteViews: websiteViewEvents.length,
          estimatedUniqueVisitors: visitorHashes.size,
          filePreviewViews: previewViews,
          originalDownloadsAllowed: allowedDownloads,
          downloadAttemptsDenied: deniedDownloads,
          messagesSent: curMessages.length,
          commentsAndAnnotations: curFeedback.length,
        },
        productivityMetrics: {
          revisionsRequested: curRevisions.length,
          revisionsResolved: curRevisions.filter((r) =>
            ['completed', 'closed'].includes(String(r.status))
          ).length,
          approvalsRequested: curApprovals.length,
          approvalsCompleted: curApprovals.filter((a) => a.status === 'approved').length,
          avgApprovalResponseHours:
            approvalHours.length > 0
              ? Number(
                  (approvalHours.reduce((a, b) => a + b, 0) / approvalHours.length).toFixed(1)
                )
              : null,
          avgRevisionTurnaroundHours:
            revisionHours.length > 0
              ? Number(
                  (revisionHours.reduce((a, b) => a + b, 0) / revisionHours.length).toFixed(1)
                )
              : null,
        },
        storageMetrics: {
          totalBytes: Number(storage?.total_bytes ?? 0),
          originalsBytes: Number(storage?.originals_bytes ?? 0),
          previewsBytes: Number(storage?.previews_bytes ?? 0),
          attachmentsBytes: Number(storage?.attachments_bytes ?? 0),
          fileCount: Number(storage?.file_count ?? (files ?? []).length),
          quotaBytes: Number(memberCtx.workspace.storage_quota_bytes ?? 5368709120),
        },
        timeSeries,
        topProjects,
        recentActivity: (activities ?? []).map((a) => ({
          ...a,
          project_title: projectTitleMap.get(String(a.project_id)) || null,
        })),
        comparison: {
          available: prevHasData,
          deltas: prevHasData
            ? {
                websiteViewsPercent: computeDeltaPercent(websiteViewEvents.length, prevWebsiteViews),
                originalDownloadsPercent: computeDeltaPercent(allowedDownloads, prevAllowedDownloads),
                messagesPercent: computeDeltaPercent(curMessages.length, prevMessages.length),
              }
            : null,
        },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/analytics/projects/:projectId — Project Performance Analytics
  // ---------------------------------------------------------------------------
  router.get(
    '/analytics/projects/:projectId',
    requireSupabaseUser,
    async (req: AnalyticsAuthRequest, res: Response) => {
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

      const window = resolveDateWindow(req.query);

      const [
        { data: events },
        { data: downloads },
        { data: messages },
        { data: comments },
        { data: annotations },
        { data: videoComments },
        { data: revisions },
        { data: approvals },
        { data: accessLogs },
        { data: files },
      ] = await Promise.all([
        client
          .from('analytics_events')
          .select('*')
          .eq('project_id', projectId)
          .lte('created_at', window.endIso)
          .order('created_at', { ascending: true })
          .limit(3000),
        client
          .from('download_records')
          .select('*')
          .eq('project_id', projectId)
          .lte('created_at', window.endIso)
          .order('created_at', { ascending: false })
          .limit(3000),
        client
          .from('project_messages')
          .select('id, sender_role, created_at')
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .lte('created_at', window.endIso),
        client
          .from('file_comments')
          .select('id, file_id, author_role, comment_status, created_at')
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .lte('created_at', window.endIso),
        client
          .from('image_annotations')
          .select('id, file_id, author_role, annotation_status, created_at')
          .eq('project_id', projectId)
          .lte('created_at', window.endIso),
        client
          .from('video_comments')
          .select('id, file_id, author_role, status, created_at')
          .eq('project_id', projectId)
          .lte('created_at', window.endIso),
        client
          .from('revision_requests')
          .select('id, round_number, status, created_at, completed_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        client
          .from('approval_requests')
          .select('id, status, created_at, responded_at, title')
          .eq('project_id', projectId)
          .order('created_at', { ascending: false }),
        client
          .from('client_access_logs')
          .select('id, client_user_id, guest_access_id, access_action, accessed_at')
          .eq('project_id', projectId)
          .order('accessed_at', { ascending: false })
          .limit(200),
        client
          .from('project_files')
          .select('id, original_filename, display_name, file_category, file_size_bytes, version_number, created_at')
          .eq('project_id', projectId)
          .eq('storage_status', 'stored')
          .is('deleted_at', null),
      ]);

      const curEvents = (events ?? []).filter(
        (e) => !e.is_internal_preview && isWithinRange(e.created_at, window.startIso, window.endIso)
      );
      const curDownloads = (downloads ?? []).filter((d) =>
        isWithinRange(d.created_at, window.startIso, window.endIso)
      );
      const curMessages = (messages ?? []).filter((m) =>
        isWithinRange(m.created_at, window.startIso, window.endIso)
      );
      const curCommentsCount = [
        ...(comments ?? []),
        ...(annotations ?? []),
        ...(videoComments ?? []),
      ].filter((c) => isWithinRange(c.created_at, window.startIso, window.endIso)).length;

      const curRevisions = (revisions ?? []).filter((r) =>
        isWithinRange(r.created_at, window.startIso, window.endIso)
      );
      const curApprovals = (approvals ?? []).filter((a) =>
        isWithinRange(a.created_at, window.startIso, window.endIso)
      );

      const websiteViews = curEvents.filter((e) => e.event_type === 'project_website_view').length;
      const previewViews = curEvents.filter((e) => e.event_type === 'file_preview_view').length;
      const visitorHashes = new Set(curEvents.map((e) => e.visitor_hash).filter(Boolean));
      const allowedDownloads = curDownloads.filter((d) => d.authorization_status === 'allowed').length;
      const deniedDownloads = curDownloads.filter((d) => d.authorization_status === 'denied').length;

      // Per-file metrics breakdown
      const fileMetricsMap = new Map<
        string,
        {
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
        }
      >();

      for (const f of files ?? []) {
        fileMetricsMap.set(String(f.id), {
          file_id: String(f.id),
          filename: String(f.display_name || f.original_filename),
          version_number: Number(f.version_number ?? 1),
          file_category: String(f.file_category || 'other'),
          file_size_bytes: Number(f.file_size_bytes ?? 0),
          previewViews: 0,
          originalDownloadsAllowed: 0,
          downloadAttemptsDenied: 0,
          commentsCount: 0,
          lastActivityAt: null,
        });
      }

      const touchLast = (row: { lastActivityAt: string | null }, ts: string) => {
        if (!row.lastActivityAt || new Date(ts).getTime() > new Date(row.lastActivityAt).getTime()) {
          row.lastActivityAt = ts;
        }
      };

      for (const e of curEvents) {
        if (e.event_type === 'file_preview_view' && e.resource_id) {
          const row = fileMetricsMap.get(String(e.resource_id));
          if (row) {
            row.previewViews += 1;
            touchLast(row, e.created_at);
          }
        }
      }
      for (const d of curDownloads) {
        if (!d.file_id) continue;
        const row = fileMetricsMap.get(String(d.file_id));
        if (!row) continue;
        if (d.authorization_status === 'allowed') row.originalDownloadsAllowed += 1;
        else row.downloadAttemptsDenied += 1;
        touchLast(row, d.created_at);
      }
      for (const c of [...(comments ?? []), ...(annotations ?? []), ...(videoComments ?? [])]) {
        const row = fileMetricsMap.get(String(c.file_id));
        if (row) row.commentsCount += 1;
      }

      // Daily/weekly bucket chart
      const bucketMap = new Map<
        string,
        { bucket: string; views: number; previewViews: number; downloads: number; collaboration: number }
      >();
      const touchBucket = (iso: string) => {
        const key = getBucketKey(iso, window.bucketUnit);
        if (!bucketMap.has(key)) {
          bucketMap.set(key, { bucket: key, views: 0, previewViews: 0, downloads: 0, collaboration: 0 });
        }
        return bucketMap.get(key)!;
      };
      for (const e of curEvents) {
        if (e.event_type === 'project_website_view') touchBucket(e.created_at).views += 1;
        if (e.event_type === 'file_preview_view') touchBucket(e.created_at).previewViews += 1;
      }
      for (const d of curDownloads) {
        if (d.authorization_status === 'allowed') touchBucket(d.created_at).downloads += 1;
      }
      for (const m of curMessages) {
        touchBucket(m.created_at).collaboration += 1;
      }

      const startTime = access.project.start_date
        ? new Date(`${access.project.start_date}T00:00:00Z`).getTime()
        : new Date(String(access.project.created_at)).getTime();
      const durationDays = Math.max(1, Math.round((Date.now() - startTime) / 86_400_000));

      const clientLogsInWindow = (accessLogs ?? []).filter((l) =>
        isWithinRange(l.accessed_at, window.startIso, window.endIso)
      );

      res.json({
        project: {
          id: access.project.id,
          title: access.project.title,
          status: access.project.status,
          start_date: access.project.start_date,
          deadline: access.project.deadline,
          created_at: access.project.created_at,
          durationDays,
        },
        metrics: {
          websiteViews,
          estimatedUniqueVisitors: visitorHashes.size,
          clientVisits: clientLogsInWindow.length,
          previewViews,
          originalDownloadsAllowed: allowedDownloads,
          downloadAttemptsDenied: deniedDownloads,
          messagesCount: curMessages.length,
          commentsAndAnnotationsCount: curCommentsCount,
          revisionsRequested: curRevisions.length,
          approvalsRequested: curApprovals.length,
          approvalsCompleted: curApprovals.filter((a) => a.status === 'approved').length,
          lastClientActivityAt: accessLogs?.[0]?.accessed_at ?? null,
        },
        timeSeries: Array.from(bucketMap.values()).sort((a, b) =>
          a.bucket.localeCompare(b.bucket)
        ),
        filePerformance: Array.from(fileMetricsMap.values()).sort(
          (a, b) =>
            b.originalDownloadsAllowed +
            b.previewViews -
            (a.originalDownloadsAllowed + a.previewViews)
        ),
        recentDownloadRecords: curDownloads.slice(0, 20),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/analytics/clients — Workspace Client Engagement Analytics
  // ---------------------------------------------------------------------------
  router.get(
    '/analytics/clients',
    requireSupabaseUser,
    async (req: AnalyticsAuthRequest, res: Response) => {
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

      const window = resolveDateWindow(req.query);
      const workspaceId = memberCtx.workspaceId;

      let projQuery = client
        .from('projects')
        .select('id, title, client_id, status')
        .eq('workspace_id', workspaceId);
      if (!memberCtx.canAccessAllProjects) {
        if (memberCtx.assignedProjectIds.length === 0) {
          res.json({ clients: [], guestAccessSummary: { activeGuests: 0, guestVisits: 0, guestDownloads: 0 } });
          return;
        }
        projQuery = projQuery.in('id', memberCtx.assignedProjectIds);
      }

      const { data: projects } = await projQuery;
      const scopedProjectIds = (projects ?? []).map((p) => String(p.id));
      const safePids =
        scopedProjectIds.length > 0 ? scopedProjectIds : ['00000000-0000-0000-0000-000000000000'];

      const [
        { data: clients },
        { data: clientAccess },
        { data: messages },
        { data: revisions },
        { data: approvals },
        { data: downloads },
        { data: accessLogs },
        { data: guestLinks },
        { data: previewEvents },
      ] = await Promise.all([
        client.from('clients').select('*').eq('workspace_id', workspaceId),
        client
          .from('project_client_access')
          .select('project_id, client_id, client_user_id, invited_email, access_status')
          .eq('workspace_id', workspaceId)
          .in('project_id', safePids),
        client
          .from('project_messages')
          .select('id, project_id, sender_id, sender_role, created_at')
          .in('project_id', safePids)
          .is('deleted_at', null),
        client
          .from('revision_requests')
          .select('id, project_id, status, requested_by, created_at')
          .in('project_id', safePids),
        client
          .from('approval_requests')
          .select('id, project_id, status, created_at, responded_at, responded_by')
          .in('project_id', safePids),
        client
          .from('download_records')
          .select('id, project_id, requester_user_id, requester_guest_access_id, authorization_status, created_at')
          .in('project_id', safePids),
        client
          .from('client_access_logs')
          .select('id, project_id, client_user_id, guest_access_id, accessed_at')
          .in('project_id', safePids)
          .order('accessed_at', { ascending: false })
          .limit(1000),
        client
          .from('project_guest_access')
          .select('id, project_id, guest_label, is_active, expires_at')
          .in('project_id', safePids),
        client
          .from('analytics_events')
          .select('id, project_id, actor_user_id, event_type, created_at')
          .in('project_id', safePids)
          .in('event_type', ['project_website_view', 'file_preview_view']),
      ]);

      // Map userId / email -> client row
      const userIdToClientId = new Map<string, string>();
      const projectToClientId = new Map<string, string>();
      for (const p of projects ?? []) {
        if (p.client_id) projectToClientId.set(String(p.id), String(p.client_id));
      }
      for (const ca of clientAccess ?? []) {
        if (ca.client_user_id && ca.client_id) {
          userIdToClientId.set(String(ca.client_user_id), String(ca.client_id));
        }
      }

      const clientAgg = new Map<
        string,
        {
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
          responseHoursSamples: number[];
        }
      >();

      const scopedClientIds = new Set(
        (projects ?? []).map((p) => (p.client_id ? String(p.client_id) : '')).filter(Boolean)
      );

      for (const c of clients ?? []) {
        if (!memberCtx.canAccessAllProjects && !scopedClientIds.has(String(c.id))) {
          continue;
        }
        clientAgg.set(String(c.id), {
          id: String(c.id),
          full_name: String(c.full_name),
          company_name: c.company_name ? String(c.company_name) : null,
          email: String(c.email),
          invite_status: String(c.invite_status || 'not_invited'),
          projectsCount: (projects ?? []).filter((p) => p.client_id === c.id).length,
          visitsCount: 0,
          messagesCount: 0,
          revisionsPending: 0,
          approvalsPending: 0,
          approvalsCompleted: 0,
          originalDownloadsAllowed: 0,
          previewViews: 0,
          lastActiveAt: null,
          responseHoursSamples: [],
        });
      }

      const touchLast = (cid: string, ts: string) => {
        const entry = clientAgg.get(cid);
        if (!entry) return;
        if (!entry.lastActiveAt || new Date(ts).getTime() > new Date(entry.lastActiveAt).getTime()) {
          entry.lastActiveAt = ts;
        }
      };

      for (const l of accessLogs ?? []) {
        if (!isWithinRange(l.accessed_at, window.startIso, window.endIso)) continue;
        const cid =
          (l.client_user_id && userIdToClientId.get(String(l.client_user_id))) ||
          projectToClientId.get(String(l.project_id));
        if (cid && l.client_user_id && clientAgg.has(cid)) {
          clientAgg.get(cid)!.visitsCount += 1;
          touchLast(cid, l.accessed_at);
        }
      }

      for (const m of messages ?? []) {
        if (m.sender_role !== 'client' || !isWithinRange(m.created_at, window.startIso, window.endIso)) {
          continue;
        }
        const cid =
          (m.sender_id && userIdToClientId.get(String(m.sender_id))) ||
          projectToClientId.get(String(m.project_id));
        if (cid && clientAgg.has(cid)) {
          clientAgg.get(cid)!.messagesCount += 1;
          touchLast(cid, m.created_at);
        }
      }

      for (const r of revisions ?? []) {
        const cid =
          (r.requested_by && userIdToClientId.get(String(r.requested_by))) ||
          projectToClientId.get(String(r.project_id));
        if (!cid || !clientAgg.has(cid)) continue;
        if (['requested', 'in_progress', 'ready_for_review'].includes(String(r.status))) {
          clientAgg.get(cid)!.revisionsPending += 1;
        }
        touchLast(cid, r.created_at);
      }

      for (const a of approvals ?? []) {
        const cid = projectToClientId.get(String(a.project_id));
        if (!cid || !clientAgg.has(cid)) continue;
        if (a.status === 'pending') clientAgg.get(cid)!.approvalsPending += 1;
        if (a.status === 'approved') clientAgg.get(cid)!.approvalsCompleted += 1;
        if (a.responded_at && a.created_at) {
          const hrs =
            (new Date(a.responded_at).getTime() - new Date(a.created_at).getTime()) / 3_600_000;
          if (hrs >= 0 && hrs < 5000) clientAgg.get(cid)!.responseHoursSamples.push(hrs);
        }
      }

      for (const d of downloads ?? []) {
        if (d.authorization_status !== 'allowed' || !isWithinRange(d.created_at, window.startIso, window.endIso)) {
          continue;
        }
        if (d.requester_guest_access_id) continue; // Tracked under guestAccessSummary separately
        const cid =
          (d.requester_user_id && userIdToClientId.get(String(d.requester_user_id))) ||
          projectToClientId.get(String(d.project_id));
        if (cid && clientAgg.has(cid)) {
          clientAgg.get(cid)!.originalDownloadsAllowed += 1;
          touchLast(cid, d.created_at);
        }
      }

      for (const ev of previewEvents ?? []) {
        if (!isWithinRange(ev.created_at, window.startIso, window.endIso)) continue;
        const cid = ev.actor_user_id ? userIdToClientId.get(String(ev.actor_user_id)) : undefined;
        if (cid && clientAgg.has(cid)) {
          clientAgg.get(cid)!.previewViews += 1;
          touchLast(cid, ev.created_at);
        }
      }

      const clientList = Array.from(clientAgg.values())
        .map((c) => {
          const avgResponseHours =
            c.responseHoursSamples.length > 0
              ? Number(
                  (
                    c.responseHoursSamples.reduce((a, b) => a + b, 0) /
                    c.responseHoursSamples.length
                  ).toFixed(1)
                )
              : null;
          const engagementScore =
            c.visitsCount +
            c.messagesCount * 2 +
            c.originalDownloadsAllowed * 3 +
            c.approvalsCompleted * 4;
          return {
            ...c,
            avgResponseHours,
            engagementScore,
          };
        })
        .sort((a, b) => b.engagementScore - a.engagementScore);

      const guestVisits = (accessLogs ?? []).filter(
        (l) => l.guest_access_id && isWithinRange(l.accessed_at, window.startIso, window.endIso)
      ).length;
      const guestDownloads = (downloads ?? []).filter(
        (d) =>
          d.guest_access_id ||
          (d.requester_guest_access_id &&
            d.authorization_status === 'allowed' &&
            isWithinRange(d.created_at, window.startIso, window.endIso))
      ).length;

      res.json({
        clients: clientList,
        guestAccessSummary: {
          activeGuests: (guestLinks ?? []).filter((g) => g.is_active).length,
          guestVisits,
          guestDownloads,
        },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/analytics/clients/:clientId — Single Client Engagement Profile
  // ---------------------------------------------------------------------------
  router.get(
    '/analytics/clients/:clientId',
    requireSupabaseUser,
    async (req: AnalyticsAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const clientId = String(req.params.clientId || '').trim();
      if (!UUID_RE.test(clientId)) {
        res.status(400).json({ error: 'Invalid client ID.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx) {
        res.status(404).json({ error: 'Workspace not found.' });
        return;
      }

      const { data: clientRecord } = await client
        .from('clients')
        .select('*')
        .eq('id', clientId)
        .eq('workspace_id', memberCtx.workspaceId)
        .maybeSingle();

      if (!clientRecord) {
        res.status(404).json({ error: 'Client not found.' });
        return;
      }

      let projQuery = client
        .from('projects')
        .select('id, title, status, template_category, deadline, created_at')
        .eq('workspace_id', memberCtx.workspaceId)
        .eq('client_id', clientId);
      if (!memberCtx.canAccessAllProjects) {
        if (memberCtx.assignedProjectIds.length === 0) {
          res.status(403).json({ error: 'Permission denied for this client.' });
          return;
        }
        projQuery = projQuery.in('id', memberCtx.assignedProjectIds);
      }

      const { data: clientProjects } = await projQuery;
      if (!memberCtx.canAccessAllProjects && (!clientProjects || clientProjects.length === 0)) {
        res.status(403).json({ error: 'Permission denied for this client.' });
        return;
      }

      const pIds = (clientProjects ?? []).map((p) => String(p.id));
      const safePids = pIds.length > 0 ? pIds : ['00000000-0000-0000-0000-000000000000'];

      const [{ data: downloads }, { data: messages }, { data: revisions }, { data: approvals }] =
        await Promise.all([
          client
            .from('download_records')
            .select('id, project_id, original_filename, authorization_status, download_method, created_at')
            .in('project_id', safePids)
            .order('created_at', { ascending: false })
            .limit(40),
          client
            .from('project_messages')
            .select('id, project_id, sender_name, sender_role, message_content, created_at')
            .in('project_id', safePids)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(30),
          client
            .from('revision_requests')
            .select('id, project_id, round_number, status, description, created_at')
            .in('project_id', safePids)
            .order('created_at', { ascending: false })
            .limit(20),
          client
            .from('approval_requests')
            .select('id, project_id, title, status, created_at, responded_at')
            .in('project_id', safePids)
            .order('created_at', { ascending: false })
            .limit(20),
        ]);

      res.json({
        client: clientRecord,
        projects: clientProjects ?? [],
        downloads: downloads ?? [],
        recentMessages: messages ?? [],
        revisions: revisions ?? [],
        approvals: approvals ?? [],
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/analytics/files — Phase 7 + Phase 8 File Delivery & Download Analytics
  // ---------------------------------------------------------------------------
  router.get(
    '/analytics/files',
    requireSupabaseUser,
    async (req: AnalyticsAuthRequest, res: Response) => {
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

      const window = resolveDateWindow(req.query);
      const workspaceId = memberCtx.workspaceId;

      let projQuery = client
        .from('projects')
        .select('id, title')
        .eq('workspace_id', workspaceId);
      if (!memberCtx.canAccessAllProjects) {
        if (memberCtx.assignedProjectIds.length === 0) {
          res.json({
            summary: {
              allowedOriginals: 0,
              deniedAttempts: 0,
              expiredAttempts: 0,
              previewViews: 0,
              totalStoredFiles: 0,
            },
            topFiles: [],
            recentRecords: [],
            denialReasons: [],
          });
          return;
        }
        projQuery = projQuery.in('id', memberCtx.assignedProjectIds);
      }

      const { data: projects } = await projQuery;
      const projectTitleMap = new Map((projects ?? []).map((p) => [String(p.id), String(p.title)]));
      const safePids =
        projects && projects.length > 0
          ? projects.map((p) => String(p.id))
          : ['00000000-0000-0000-0000-000000000000'];

      const [{ data: files }, { data: records }, { data: previewEvents }] = await Promise.all([
        client
          .from('project_files')
          .select('id, project_id, original_filename, display_name, file_category, file_size_bytes, version_number, created_at')
          .in('project_id', safePids)
          .eq('storage_status', 'stored')
          .is('deleted_at', null),
        client
          .from('download_records')
          .select('*')
          .in('project_id', safePids)
          .lte('created_at', window.endIso)
          .order('created_at', { ascending: false })
          .limit(3000),
        client
          .from('analytics_events')
          .select('id, project_id, resource_id, created_at')
          .in('project_id', safePids)
          .eq('event_type', 'file_preview_view')
          .lte('created_at', window.endIso)
          .limit(3000),
      ]);

      const curRecords = (records ?? []).filter((r) =>
        isWithinRange(r.created_at, window.startIso, window.endIso)
      );
      const curPreviews = (previewEvents ?? []).filter((e) =>
        isWithinRange(e.created_at, window.startIso, window.endIso)
      );

      let allowedOriginals = 0;
      let deniedAttempts = 0;
      let expiredAttempts = 0;
      const denialReasonCounts = new Map<string, number>();

      const fileStats = new Map<
        string,
        {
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
        }
      >();

      for (const f of files ?? []) {
        fileStats.set(String(f.id), {
          file_id: String(f.id),
          project_id: String(f.project_id),
          project_title: projectTitleMap.get(String(f.project_id)) || 'Project',
          filename: String(f.display_name || f.original_filename),
          file_category: String(f.file_category || 'other'),
          file_size_bytes: Number(f.file_size_bytes ?? 0),
          version_number: Number(f.version_number ?? 1),
          allowedOriginals: 0,
          deniedAttempts: 0,
          previewViews: 0,
          lastDownloadedAt: null,
          lastRequesterLabel: null,
        });
      }

      for (const r of curRecords) {
        if (r.authorization_status === 'allowed') {
          allowedOriginals += 1;
        } else {
          deniedAttempts += 1;
          const reason = String(r.denial_reason || 'Denied by policy');
          if (reason.toLowerCase().includes('expired')) expiredAttempts += 1;
          denialReasonCounts.set(reason, (denialReasonCounts.get(reason) ?? 0) + 1);
        }

        if (r.file_id && fileStats.has(String(r.file_id))) {
          const stat = fileStats.get(String(r.file_id))!;
          if (r.authorization_status === 'allowed') {
            stat.allowedOriginals += 1;
            if (!stat.lastDownloadedAt) {
              stat.lastDownloadedAt = r.created_at;
              stat.lastRequesterLabel = r.requester_label ? String(r.requester_label) : null;
            }
          } else {
            stat.deniedAttempts += 1;
          }
        }
      }

      for (const ev of curPreviews) {
        if (ev.resource_id && fileStats.has(String(ev.resource_id))) {
          fileStats.get(String(ev.resource_id))!.previewViews += 1;
        }
      }

      const topFiles = Array.from(fileStats.values())
        .sort(
          (a, b) =>
            b.allowedOriginals * 3 + b.previewViews - (a.allowedOriginals * 3 + a.previewViews)
        )
        .slice(0, 25);

      res.json({
        summary: {
          allowedOriginals,
          deniedAttempts,
          expiredAttempts,
          previewViews: curPreviews.length,
          totalStoredFiles: (files ?? []).length,
        },
        topFiles,
        recentRecords: curRecords.slice(0, 40).map((r) => ({
          ...r,
          project_title: projectTitleMap.get(String(r.project_id)) || 'Project',
        })),
        denialReasons: Array.from(denialReasonCounts.entries()).map(([reason, count]) => ({
          reason,
          count,
        })),
      });
    }
  );

  return router;
}
