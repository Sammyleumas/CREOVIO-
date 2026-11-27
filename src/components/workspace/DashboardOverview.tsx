import {
  Activity,
  AlertCircle,
  ArrowRight,
  Building2,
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
  ServiceConfigStatus,
  Workspace,
  WorkspaceBootstrapData,
} from '../../types/database';
import { EmptyStage3D } from '../three/EmptyStage3D';
import {
  formatBytes,
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
  getProfessionLabel,
  getStatusDotColor,
  getStatusLabel,
} from './helpers';

export type WorkspaceSection =
  | 'overview'
  | 'projects'
  | 'uploads'
  | 'clients'
  | 'messages'
  | 'analytics'
  | 'team'
  | 'billing'
  | 'settings';

interface DashboardOverviewProps {
  profile: Profile | null;
  workspace: Workspace | null;
  bootstrap: WorkspaceBootstrapData | null;
  snapshot: DashboardSnapshot | null;
  loading: boolean;
  error: string | null;
  configStatus: ServiceConfigStatus;
  onRetry: () => void;
  onNavigateSection: (section: WorkspaceSection) => void;
  onOpenCreateProject: () => void;
  onOpenInviteClient: () => void;
  onOpenProjectDetail: (projectId: string) => void;
  onOpenSetupGuide: () => void;
}

export function DashboardOverview({
  profile,
  workspace,
  bootstrap,
  snapshot,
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

  const metrics = [
    { label: 'Total Projects', value: String(stats.totalProjects), sub: 'All workspace deliverables' },
    { label: 'Active Projects', value: String(stats.activeProjects), sub: 'In progress or review' },
    {
      label: 'Awaiting Client Review',
      value: String(stats.awaitingClientReview),
      sub: 'Shared for client feedback',
    },
    {
      label: 'Awaiting Approval',
      value: String(stats.awaitingApproval),
      sub: 'Pending final client sign-off',
    },
    { label: 'Completed Projects', value: String(stats.completedProjects), sub: 'Approved & delivered' },
    {
      label: 'Storage Usage',
      value: formatBytes(stats.storageUsedBytes),
      sub: `of ${formatBytes(quotaBytes)} (${storagePercent}%)`,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Personalized Welcome & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
            {workspace?.studio_name || 'Creator Workspace'} &middot;{' '}
            {getProfessionLabel(workspace?.profession || profile?.creative_profession)}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Welcome back, {profile?.full_name || 'Creator'}
          </h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] mt-1">
            Live project pipelines, client reviews, and studio activity directly from your workspace
            database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenCreateProject}
            className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Project</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('uploads')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload Files</span>
          </button>
          <button
            type="button"
            onClick={onOpenInviteClient}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Invite Client</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('projects')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>View Projects</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('settings')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Manage Workspace</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-red-300 dark:border-red-700 px-3 py-1.5 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 6 Real Database Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
                {metric.label}
              </span>
              {metric.label === 'Storage Usage' && (
                <HardDrive className="w-4 h-4 text-[#6C706C] dark:text-[#9CA19C]" />
              )}
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold mt-2 tabular-nums">
              {loading && !snapshot ? '...' : metric.value}
            </div>
            <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">{metric.sub}</div>
          </div>
        ))}
      </div>

      {/* Business Profile Summary & Pending Revisions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] overflow-hidden flex items-center justify-center shrink-0">
                {workspace?.logo_url ? (
                  <img
                    src={workspace.logo_url}
                    alt={workspace.studio_name}
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <Building2 className="w-6 h-6 text-[#6C706C]" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold truncate">
                  {workspace?.studio_name || 'Your Creative Studio'}
                </h2>
                <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] truncate">
                  {workspace?.tagline ||
                    getProfessionLabel(workspace?.profession || profile?.creative_profession)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateSection('settings')}
              className="text-xs font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline whitespace-nowrap self-start sm:self-center"
            >
              Edit Workspace
            </button>
          </div>

          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
            {workspace?.description?.trim()
              ? workspace.description
              : 'Add a studio description, brand identity tagline, and custom palette in Workspace Settings to personalize client portals.'}
          </p>

          <div className="pt-3 border-t border-[#DCDDDA] dark:border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[#6C706C] dark:text-[#9CA19C]">Handle</div>
              <div className="font-mono mt-1 truncate">/{workspace?.slug || 'studio'}</div>
            </div>
            <div>
              <div className="text-[#6C706C] dark:text-[#9CA19C]">Clients</div>
              <div className="font-semibold mt-1 tabular-nums">{stats.totalClients}</div>
            </div>
            <div>
              <div className="text-[#6C706C] dark:text-[#9CA19C]">Plan</div>
              <div className="font-semibold mt-1">
                {bootstrap?.subscription?.plan_name || 'Starter'}
              </div>
            </div>
            <div>
              <div className="text-[#6C706C] dark:text-[#9CA19C]">Brand Colors</div>
              <div className="flex items-center gap-1.5 mt-1">
                <span
                  className="w-4 h-4 rounded border border-black/10"
                  style={{ backgroundColor: workspace?.primary_color || '#171918' }}
                />
                <span
                  className="w-4 h-4 rounded border border-black/10"
                  style={{ backgroundColor: workspace?.accent_color || '#B7D96C' }}
                />
                <span
                  className="w-4 h-4 rounded border border-black/10"
                  style={{ backgroundColor: workspace?.background_color || '#F7F7F4' }}
                />
              </div>
            </div>
          </div>

          {(workspace?.contact_email || workspace?.website_url) && (
            <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-[#6C706C] dark:text-[#9CA19C]">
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

        {/* Pending Revisions */}
        <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                <span>Pending Revisions</span>
              </h2>
              <span className="font-mono text-xs text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                {stats.pendingRevisionsCount} open
              </span>
            </div>

            {pendingRevisions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/10 p-5 text-xs text-[#6C706C] dark:text-[#9CA19C] leading-relaxed">
                No pending client revisions. When a client requests changes on a delivered project,
                round counts and revision requests appear here.
              </div>
            ) : (
              <ul className="divide-y divide-[#DCDDDA] dark:divide-white/10">
                {pendingRevisions.map((rev) => (
                  <li key={rev.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onOpenProjectDetail(rev.project_id)}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold group-hover:underline truncate">
                          {rev.project_title || 'Project'} &middot; Round {rev.round_number}
                        </span>
                        <span className="text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                          {formatRelativeTime(rev.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] mt-1 line-clamp-2">
                        {rev.description}
                      </p>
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
              className="text-left text-xs font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
            >
              Configure Supabase Secrets &rarr;
            </button>
          )}
        </div>
      </div>

      {/* Recent Projects */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Recent Projects</h2>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
              Most recently updated deliverables in your studio
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('projects')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
          >
            <span>All Projects</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && !snapshot ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-44 rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-4"
              />
            ))}
          </div>
        ) : recentProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-8 flex flex-col md:flex-row items-center gap-6">
            <div className="w-full max-w-[240px] shrink-0">
              <EmptyStage3D variant="studio" height={150} />
            </div>
            <div className="space-y-3 text-center md:text-left">
              <h3 className="font-display text-lg font-semibold">Create your first project</h3>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] max-w-md leading-relaxed">
                Launch the guided 6-step project workflow to set a creative discipline, link a
                client, configure revisions, and select a presentation template.
              </p>
              <button
                type="button"
                onClick={onOpenCreateProject}
                className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Start 6-Step Project Setup</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recentProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProjectDetail(project.id)}
                className="text-left rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] overflow-hidden hover:border-[#171918]/40 dark:hover:border-[#B7D96C]/60 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/9] bg-[#171918] overflow-hidden">
                    {project.cover_image_url ? (
                      <img
                        src={project.cover_image_url}
                        alt={project.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-mono text-[#9CA19C]">
                        {getCategoryShortLabel(project.template_category)}
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                      <span>{getCategoryShortLabel(project.template_category)}</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#171918] dark:text-[#F7F7F4]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${getStatusDotColor(project.status)}`}
                        />
                        {getStatusLabel(project.status)}
                      </span>
                    </div>
                    <h3 className="font-display font-semibold text-sm line-clamp-1">
                      {project.title}
                    </h3>
                    <div className="text-xs text-[#4F544F] dark:text-[#B8BCB8] truncate">
                      {project.client
                        ? `${project.client.full_name}${
                            project.client.company_name ? ` · ${project.client.company_name}` : ''
                          }`
                        : 'No client assigned'}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                  <span>
                    {project.deadline ? `Due ${formatDateShort(project.deadline)}` : 'No deadline'}
                  </span>
                  <span>Updated {formatRelativeTime(project.updated_at)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Recent Activity & Recent Client Messages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4" />
              <span>Recent Activity</span>
            </h2>
            <span className="text-xs text-[#6C706C] dark:text-[#9CA19C]">Audit log</span>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] py-4">
              Workspace activity will appear here as projects are created, edited, and shared.
            </p>
          ) : (
            <ul className="divide-y divide-[#DCDDDA] dark:divide-white/10">
              {recentActivity.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#171918] dark:text-[#F7F7F4]">
                      {item.summary}
                    </div>
                    <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                      By {item.actor_name}
                    </div>
                  </div>
                  <span className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                    {formatRelativeTime(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              <span>Recent Client Messages</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('messages')}
              className="text-xs font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
            >
              Messages
            </button>
          </div>

          {recentMessages.length === 0 ? (
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] py-4">
              No client messages yet. Real-time client threads appear here once conversations start
              on a project.
            </p>
          ) : (
            <ul className="divide-y divide-[#DCDDDA] dark:divide-white/10">
              {recentMessages.map((msg) => (
                <li key={msg.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onOpenProjectDetail(msg.project_id)}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold group-hover:underline">
                        {msg.sender_name}
                        {msg.project_title ? ` · ${msg.project_title}` : ''}
                      </span>
                      <span className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                        {formatRelativeTime(msg.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] mt-1 line-clamp-2">
                      {msg.body}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
