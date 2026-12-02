import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  FolderKanban,
  FolderPlus,
  Globe,
  HardDrive,
  Mail,
  MessageSquare,
  Plus,
  RotateCcw,
  Settings,
  UploadCloud,
  UserPlus,
} from 'lucide-react';
import type {
  DashboardSnapshot,
  Profile,
  ProjectRecord,
  ServiceConfigStatus,
  Workspace,
  WorkspaceBootstrapData,
} from '../../types/database';
import type { CreatorNotificationRecord } from '../../types/collaboration';
import type { Phase8NotificationItem } from '../../types/phase8';
import { EmptyStage3D } from '../three/EmptyStage3D';
import { Button, Card, ErrorState, StatusIndicator, getProjectStatusTone, getStatusIcon } from '../ui';
import { CREATIVE_STUDIO_COLORS } from '../../styles/tokens';
import {
  formatBytes,
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
  getProfessionLabel,
  getStatusLabel,
} from './helpers';

export type WorkspaceSection =
  | 'overview'
  | 'projects'
  | 'deliveries'
  | 'uploads'
  | 'clients'
  | 'messages'
  | 'templates'
  | 'analytics'
  | 'team'
  | 'notifications'
  | 'billing'
  | 'settings'
  | 'admin';

interface DashboardOverviewProps {
  profile: Profile | null;
  workspace: Workspace | null;
  bootstrap: WorkspaceBootstrapData | null;
  snapshot: DashboardSnapshot | null;
  projects?: ProjectRecord[];
  notifications?: Array<CreatorNotificationRecord | Phase8NotificationItem>;
  loading: boolean;
  error: string | null;
  configStatus: ServiceConfigStatus;
  onRetry: () => void;
  onNavigateSection: (section: WorkspaceSection) => void;
  onOpenCreateProject: () => void;
  onOpenInviteClient: () => void;
  onOpenProjectDetail: (projectId: string, tab?: 'files' | 'collaboration') => void;
  onOpenSetupGuide: () => void;
}

export function DashboardOverview({
  profile,
  workspace,
  bootstrap,
  snapshot,
  projects = [],
  notifications = [],
  loading,
  error,
  configStatus,
  onRetry,
  onNavigateSection,
  onOpenCreateProject,
  onOpenInviteClient,
  onOpenProjectDetail,
  onOpenSetupGuide,
}: DashboardOverviewProps) {
  const stats = snapshot?.stats ??
    bootstrap?.stats ?? {
      totalProjects: 0,
      activeProjects: 0,
      awaitingClientReview: 0,
      awaitingApproval: 0,
      completedProjects: 0,
      pendingRevisionsCount: 0,
      storageUsedBytes: 0,
      totalClients: 0,
    };

  const quotaBytes =
    bootstrap?.subscription?.storage_limit_bytes ?? workspace?.storage_quota_bytes ?? 5368709120;
  const storagePercent =
    quotaBytes > 0 ? Math.min(100, Math.round((stats.storageUsedBytes / quotaBytes) * 100)) : 0;

  const recentProjects = snapshot?.recentProjects ?? [];
  const recentActivity = snapshot?.recentActivity ?? [];
  const recentMessages = snapshot?.recentMessages ?? [];
  const pendingRevisions = snapshot?.pendingRevisions ?? [];

  const upcomingDeadlines = projects
    .filter(
      (p) =>
        Boolean(p.deadline) &&
        !['completed', 'approved', 'archived'].includes(p.status)
    )
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
    .slice(0, 5);

  const reviewProjects = projects.filter((p) =>
    ['in_review', 'revision_requested'].includes(p.status)
  );

  const metrics = [
    {
      label: 'Active Projects',
      value: String(stats.activeProjects),
      sub: `${stats.totalProjects} total in studio`,
    },
    {
      label: 'Pending Client Feedback',
      value: String(stats.awaitingClientReview + stats.pendingRevisionsCount),
      sub: `${stats.awaitingApproval} awaiting final sign-off`,
    },
    {
      label: 'Completed & Approved',
      value: String(stats.completedProjects),
      sub: `${stats.totalClients} connected clients`,
    },
    {
      label: 'Storage Vault',
      value: formatBytes(stats.storageUsedBytes),
      sub: `of ${formatBytes(quotaBytes)} (${storagePercent}%)`,
      showProgress: true,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Personalized Welcome & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            {workspace?.studio_name || 'Creator Workspace'} &middot;{' '}
            {getProfessionLabel(workspace?.profession || profile?.creative_profession)}
          </div>
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
            Welcome back, {profile?.full_name || 'Creator'}
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-2xl">
            Manage client deliverables, monitor approvals and upcoming deadlines, and publish creative presentations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" size="md" icon={<Plus className="w-4 h-4" />} onClick={onOpenCreateProject}>
            New Project
          </Button>
          <Button variant="outline" size="md" icon={<UploadCloud className="w-4 h-4" />} onClick={() => onNavigateSection('uploads')}>
            Upload Files
          </Button>
          <Button variant="outline" size="md" icon={<UserPlus className="w-4 h-4" />} onClick={onOpenInviteClient}>
            Invite Client
          </Button>
          <Button variant="ghost" size="md" icon={<Settings className="w-4 h-4" />} onClick={() => onNavigateSection('settings')}>
            Settings
          </Button>
        </div>
      </div>

      {error && (
        <ErrorState
          title="Unable to sync workspace snapshot"
          message={error}
          onRetry={onRetry}
        />
      )}

      {/* 4 Focused KPI Summary Cards */}
      <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 rounded-3xl bg-gradient-to-r from-[#315BDB]/8 via-transparent to-[#9BB4FF]/10 blur-2xl"
        />
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="relative creovio-glass rounded-2xl p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                {metric.label}
              </span>
              {metric.showProgress && (
                <HardDrive className="w-4 h-4 text-[#5B5F68] dark:text-[#9397A1]" />
              )}
            </div>
            <div>
              <div className="text-[1.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
                {loading && !snapshot ? '—' : metric.value}
              </div>
              <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                {metric.sub}
              </div>
              {metric.showProgress && (
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#315BDB] studio-transition"
                    style={{ width: `${Math.max(storagePercent > 0 ? 4 : 0, storagePercent)}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Studio Overview, Pending Client Feedback & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card padding="lg" tone="white" className="lg:col-span-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] overflow-hidden flex items-center justify-center shrink-0">
                  {workspace?.logo_url ? (
                    <img
                      src={workspace.logo_url}
                      alt={workspace.studio_name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Building2 className="w-6 h-6 text-[#5B5F68]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-[1.3125rem] font-semibold leading-[1.3] truncate">
                    {workspace?.studio_name || 'Your Creative Studio'}
                  </h2>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] truncate">
                    {workspace?.tagline ||
                      getProfessionLabel(workspace?.profession || profile?.creative_profession)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateSection('settings')}
                className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap self-start sm:self-center"
              >
                Edit Studio Identity
              </button>
            </div>

            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              {workspace?.description?.trim()
                ? workspace.description
                : 'Add a studio bio, tagline, and brand colors in Workspace Settings to personalize every client portal.'}
            </p>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#E7E5DF] dark:border-white/10">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Handle
                </div>
                <div className="text-[0.875rem] font-medium mt-1 truncate">
                  /{workspace?.slug || 'studio'}
                </div>
              </div>
              <div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Clients
                </div>
                <div className="text-[0.9375rem] font-semibold mt-1 tabular-nums">
                  {stats.totalClients}
                </div>
              </div>
              <div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Plan
                </div>
                <div className="text-[0.9375rem] font-semibold mt-1">
                  {bootstrap?.subscription?.plan_name || 'Starter'}
                </div>
              </div>
              <div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Palette
                </div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span
                    className="w-4 h-4 rounded border border-black/15"
                    style={{ backgroundColor: workspace?.primary_color || CREATIVE_STUDIO_COLORS.studioInk }}
                    title="Primary studio color"
                  />
                  <span
                    className="w-4 h-4 rounded border border-black/15"
                    style={{ backgroundColor: workspace?.accent_color || CREATIVE_STUDIO_COLORS.studioCobalt }}
                    title="Accent studio color"
                  />
                  <span
                    className="w-4 h-4 rounded border border-black/15"
                    style={{ backgroundColor: workspace?.background_color || CREATIVE_STUDIO_COLORS.warmCanvas }}
                    title="Canvas studio color"
                  />
                </div>
              </div>
            </div>

            {(workspace?.contact_email || workspace?.website_url) && (
              <div className="flex flex-wrap items-center gap-5 pt-2 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                {workspace.contact_email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{workspace.contact_email}</span>
                  </span>
                )}
                {workspace.website_url && (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>{workspace.website_url.replace(/^https?:\/\//, '')}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Pending Client Feedback & Revisions */}
        <Card padding="lg" tone="white" className="lg:col-span-3 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[1.125rem] font-semibold leading-[1.3] flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#D77B60]" />
                <span>Client Feedback</span>
              </h2>
              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                {pendingRevisions.length + reviewProjects.length} active
              </span>
            </div>

            {pendingRevisions.length === 0 && reviewProjects.length === 0 ? (
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] pt-2 border-t border-[#E7E5DF] dark:border-white/10">
                No open feedback rounds or projects waiting on client review right now.
              </p>
            ) : (
              <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                {pendingRevisions.slice(0, 4).map((rev) => (
                  <li key={rev.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onOpenProjectDetail(rev.project_id, 'collaboration')}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] truncate tabular-nums">
                          {rev.project_title || 'Project'} &middot; Round {rev.round_number}
                        </span>
                        <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                          {formatRelativeTime(rev.created_at)}
                        </span>
                      </div>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-1 line-clamp-2">
                        {rev.description}
                      </p>
                    </button>
                  </li>
                ))}
                {pendingRevisions.length === 0 &&
                  reviewProjects.slice(0, 4).map((proj) => (
                    <li key={proj.id} className="py-3 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => onOpenProjectDetail(proj.id, 'collaboration')}
                        className="w-full text-left group"
                      >
                        <div className="text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] truncate">
                          {proj.title}
                        </div>
                        <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                          {getStatusLabel(proj.status)} &middot;{' '}
                          {proj.client?.full_name || 'Awaiting client response'}
                        </div>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          {!configStatus.supabaseConfigured && (
            <button
              type="button"
              onClick={onOpenSetupGuide}
              className="text-left text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
            >
              Configure Supabase Secrets &rarr;
            </button>
          )}
        </Card>

        {/* Upcoming Deadlines */}
        <Card padding="lg" tone="white" className="lg:col-span-3 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[1.125rem] font-semibold leading-[1.3] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#315BDB]" />
              <span>Deadlines</span>
            </h2>
            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
              {upcomingDeadlines.length} scheduled
            </span>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] pt-2 border-t border-[#E7E5DF] dark:border-white/10">
              No active project deadlines set. Add due dates when creating or editing a project.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
              {upcomingDeadlines.map((proj) => {
                const daysLeft = Math.ceil(
                  (new Date(proj.deadline!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                );
                const isOverdue = daysLeft < 0;
                return (
                  <li key={proj.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onOpenProjectDetail(proj.id)}
                      className="w-full text-left group"
                    >
                      <div className="text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] truncate">
                        {proj.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1 text-[0.75rem] font-medium tabular-nums">
                        <span className="text-[#5B5F68] dark:text-[#9397A1]">
                          {formatDateShort(proj.deadline)}
                        </span>
                        <span
                          className={
                            isOverdue
                              ? 'text-[#9A4229] dark:text-[#F5B5A2]'
                              : daysLeft <= 3
                                ? 'text-[#315BDB] dark:text-[#7D9CF4]'
                                : 'text-[#5B5F68] dark:text-[#9397A1]'
                          }
                        >
                          {isOverdue
                            ? `${Math.abs(daysLeft)}d overdue`
                            : daysLeft === 0
                              ? 'Due today'
                              : `${daysLeft}d left`}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Recent Projects */}
      <Card padding="lg" tone="white" className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Recent Projects</h2>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
              Most recently updated creative deliverables in your workspace
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('projects')}
            className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
          >
            <span>All Projects</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading && !snapshot ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-52 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] animate-pulse"
              />
            ))}
          </div>
        ) : recentProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-8 flex flex-col md:flex-row items-center gap-6">
            <div className="w-full max-w-[240px] shrink-0">
              <EmptyStage3D variant="studio" height={150} />
            </div>
            <div className="space-y-3 text-center md:text-left">
              <h3 className="text-[1rem] font-semibold leading-[1.35]">Create your first project</h3>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-md">
                Launch the guided project setup to choose a creative category, assign a client, configure revisions, and build a custom presentation.
              </p>
              <Button variant="primary" size="md" icon={<FolderPlus className="w-4 h-4" />} onClick={onOpenCreateProject}>
                Create Project
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recentProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProjectDetail(project.id)}
                className="group text-left rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/60 dark:bg-[#16181C] overflow-hidden hover:border-[#315BDB]/60 dark:hover:border-[#4D74EA]/60 studio-transition flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/9] bg-[#24262B] overflow-hidden relative">
                    {project.cover_image_url ? (
                      <img
                        src={project.cover_image_url}
                        alt={project.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] studio-transition"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[0.75rem] font-medium text-[#C5C8CE] bg-gradient-to-br from-[#24262B] to-[#315BDB]/35">
                        <FolderKanban className="w-5 h-5 opacity-75" />
                        <span>{getCategoryShortLabel(project.template_category)}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                        {getCategoryShortLabel(project.template_category)}
                      </span>
                      <StatusIndicator
                        label={getStatusLabel(project.status)}
                        tone={getProjectStatusTone(project.status)}
                        icon={getStatusIcon(project.status)}
                      />
                    </div>
                    <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] line-clamp-1">
                      {project.title}
                    </h3>
                    <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] truncate">
                      {project.client
                        ? `${project.client.full_name}${
                            project.client.company_name ? ` · ${project.client.company_name}` : ''
                          }`
                        : 'No client assigned'}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                  <span>
                    {project.deadline ? `Due ${formatDateShort(project.deadline)}` : 'No deadline'}
                  </span>
                  <span>Updated {formatRelativeTime(project.updated_at)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Recent Activity, Messages & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card padding="lg" tone="white" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[1.125rem] font-semibold leading-[1.3] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#315BDB]" />
              <span>Recent Activity</span>
            </h2>
            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              Studio log
            </span>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] py-3">
              Workspace activity appears here as projects are created, updated, and shared.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
              {recentActivity.slice(0, 5).map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[0.8125rem] font-medium leading-[1.5] text-[#24262B] dark:text-[#F6F3ED]">
                      {item.summary}
                    </div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                      {item.actor_name}
                    </div>
                  </div>
                  <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                    {formatRelativeTime(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="lg" tone="white" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[1.125rem] font-semibold leading-[1.3] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#315BDB]" />
              <span>Recent Messages</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('messages')}
              className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
            >
              Open Inbox
            </button>
          </div>

          {recentMessages.length === 0 ? (
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] py-3">
              Client and studio project conversations appear here once threads begin.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
              {recentMessages.slice(0, 5).map((msg) => (
                <li key={msg.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onOpenProjectDetail(msg.project_id, 'collaboration')}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.8125rem] font-semibold group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] truncate">
                        {msg.sender_name}
                        {msg.project_title ? ` · ${msg.project_title}` : ''}
                      </span>
                      <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                        {formatRelativeTime(msg.created_at)}
                      </span>
                    </div>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-1 line-clamp-2">
                      {msg.body}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="lg" tone="white" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[1.125rem] font-semibold leading-[1.3] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#315BDB]" />
              <span>Notifications</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('notifications')}
              className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline tabular-nums"
            >
              Open Center ({notifications.filter((n) => !n.read_at).length})
            </button>
          </div>

          {notifications.length === 0 ? (
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] py-3">
              Real-time alerts for comments, revisions, file uploads, and approvals appear here.
            </p>
          ) : (
            <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
              {notifications.slice(0, 5).map((notif) => (
                <li key={notif.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (notif.project_id) {
                        onOpenProjectDetail(notif.project_id, 'collaboration');
                      }
                    }}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[0.8125rem] truncate group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] ${
                          !notif.read_at ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {notif.title}
                      </span>
                      <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                        {formatRelativeTime(notif.created_at)}
                      </span>
                    </div>
                    {notif.body && (
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-1 line-clamp-1">
                        {notif.body}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
