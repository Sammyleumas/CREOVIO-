import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  FileCheck2,
  Globe,
  Info,
  Layers,
  Mail,
  MessageSquare,
  Moon,
  Phone,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import type { ClientProjectExperiencePayload } from '../types/clientPortal';
import {
  fetchClientProjectDetail,
  getClientDeliverableDownloadUrl,
  getClientDeliverablePreviewUrl,
} from '../lib/clientPortalApi';
import {
  downloadClientSelectedZip,
  fetchClientDeliveryStatus,
} from '../lib/deliveryApi';
import { trackAnalyticsEvent } from '../lib/phase8Api';
import type { DownloadRecordItem } from '../types/delivery';
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
import {
  ProjectCollaborationHub,
  type CollaborationHubTab,
} from '../components/collaboration/ProjectCollaborationHub';
import {
  computeProjectProgress,
  formatDateShort,
  getCategoryLabel,
  getStatusLabel,
  getStatusTone,
} from '../components/workspace/helpers';
import {
  Button,
  EmptyState,
  LoadingSkeleton,
  StatusIndicator,
  getStatusIcon,
} from '../components/ui';

interface ClientProjectExperiencePageProps {
  projectId: string;
  onNavigate: (route: AppRoute) => void;
}

type ProjectTab =
  | 'overview'
  | 'presentation'
  | 'deliverables'
  | 'messages'
  | 'feedback'
  | 'revisions'
  | 'approvals'
  | 'activity'
  | 'info'
  | 'contact';

export function ClientProjectExperiencePage({
  projectId,
  onNavigate,
}: ClientProjectExperiencePageProps) {
  const { user, profile, session, theme, toggleTheme } = useAuth();
  const [payload, setPayload] = useState<ClientProjectExperiencePayload | null>(null);
  const [downloadHistory, setDownloadHistory] = useState<DownloadRecordItem[]>([]);
  const [tab, setTab] = useState<ProjectTab>('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const trackedProjectRef = useRef<string | null>(null);

  const accessToken = session?.access_token ?? '';
  const currentUserId = user?.id ?? '';
  const currentUserName = profile?.full_name || user?.email || 'Client';

  const loadProject = useCallback(
    async (silent = false) => {
      if (!accessToken) return;
      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }
      const [res, statusRes] = await Promise.all([
        fetchClientProjectDetail(accessToken, projectId),
        fetchClientDeliveryStatus(accessToken, projectId),
      ]);
      if (!silent) setLoading(false);
      if (res.error || !res.data) {
        if (!silent) setErrorMsg(res.error || 'Project access unavailable.');
        return;
      }
      setPayload(res.data);
      if (statusRes.data?.downloadHistory) {
        setDownloadHistory(statusRes.data.downloadHistory);
      }
      if (trackedProjectRef.current !== res.data.project.id) {
        trackedProjectRef.current = res.data.project.id;
        void trackAnalyticsEvent(
          { projectId: res.data.project.id, eventType: 'client_portal_view' },
          accessToken
        );
      }
    },
    [accessToken, projectId]
  );

  useEffect(() => {
    void loadProject(false);
  }, [loadProject]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6 sm:p-10">
        <div className="mx-auto max-w-[1320px]">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-4 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em]">
            Project Access Unavailable
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
            {errorMsg || 'You do not currently have active access to this project.'}
          </p>
          <Button onClick={() => onNavigate('/client')}>Back to Client Portal</Button>
        </div>
      </div>
    );
  }

  const { project, studio, website, deliverables } = payload;
  const safeExternalUrl =
    studio.website_url &&
    (studio.website_url.startsWith('https://') || studio.website_url.startsWith('http://'))
      ? studio.website_url
      : null;
  const progress = computeProjectProgress(project.status);

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* Client Project Header */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/client')}
              className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Client Portal</span>
            </button>
            <span className="text-[#E7E5DF] dark:text-white/20">/</span>
            {studio.logo_url && (
              <div className="w-6 h-6 rounded-md bg-[#24262B] overflow-hidden shrink-0">
                <img
                  src={studio.logo_url}
                  alt={studio.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <span className="text-[0.875rem] font-semibold leading-[1.25] text-[#24262B] dark:text-[#F6F3ED] truncate">
              {studio.name}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:inline-flex">
              <StatusIndicator
                label={getStatusLabel(project.status)}
                tone={getStatusTone(project.status)}
                icon={getStatusIcon(project.status)}
              />
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Client Project Navigation Tabs */}
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 flex items-center gap-1.5 overflow-x-auto border-t border-[#E7E5DF]/80 dark:border-white/10">
          {[
            { id: 'overview', label: 'Overview', icon: Layers },
            { id: 'presentation', label: 'Presentation', icon: Globe },
            {
              id: 'deliverables',
              label: `Deliverables (${deliverables.length})`,
              icon: FileCheck2,
            },
            { id: 'messages', label: 'Messages', icon: MessageSquare },
            { id: 'feedback', label: 'File Feedback', icon: Crosshair },
            { id: 'revisions', label: 'Revisions', icon: RotateCcw },
            { id: 'approvals', label: 'Approvals', icon: CheckCircle2 },
            { id: 'activity', label: 'Activity', icon: Activity },
            { id: 'info', label: 'Project Information', icon: Info },
            { id: 'contact', label: 'Contact Creator', icon: Mail },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as ProjectTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-[0.875rem] leading-[1.25] border-b-2 studio-transition whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'border-[#315BDB] dark:border-[#7D9CF4] text-[#315BDB] dark:text-[#7D9CF4] font-semibold'
                    : 'border-transparent text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {tab === 'presentation' ? (
        website ? (
          <ProjectWebsiteRenderer
            payload={website}
            onCreovioClick={() => onNavigate('/')}
          />
        ) : (
          <main className="mx-auto max-w-[960px] px-5 sm:px-8 py-16">
            <EmptyState
              icon={<Globe className="w-5 h-5" />}
              title="Presentation Website Being Prepared"
              description={`${studio.name} has not published the custom presentation website for this project yet. You can browse available deliverables and project scope directly in the other tabs.`}
              action={
                <Button onClick={() => setTab('deliverables')}>View Shared Deliverables</Button>
              }
            />
          </main>
        )
      ) : (
        <main className="mx-auto max-w-[1440px] p-5 sm:p-8 space-y-8">
          {tab === 'overview' && (
            <div className="space-y-8">
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#24262B] overflow-hidden min-h-[260px] flex items-center justify-center">
                  {project.cover_image_url ? (
                    <img
                      src={project.cover_image_url}
                      alt={project.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover max-h-[440px]"
                    />
                  ) : (
                    <span className="text-[1.3125rem] font-semibold leading-[1.3] text-[#DCE5F8]">
                      {studio.name}
                    </span>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-7 flex flex-col justify-between gap-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                  <div className="space-y-3">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      {studio.name} &middot; {getCategoryLabel(project.template_category)}
                    </div>
                    <h1 className="font-editorial text-[2rem] sm:text-[2.25rem] font-normal leading-[1.15] tracking-[-0.015em]">
                      {project.title}
                    </h1>
                    {project.description && (
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                        {project.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                      <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        <span>Delivery Progress</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#315BDB]"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                      <div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                          Deliverables
                        </div>
                        <div className="text-[1rem] font-semibold leading-[1.35] mt-0.5 tabular-nums">
                          {deliverables.length} Available
                        </div>
                      </div>
                      <div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                          Target Date
                        </div>
                        <div className="text-[1rem] font-semibold leading-[1.35] mt-0.5 tabular-nums">
                          {formatDateShort(project.deadline)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {website && (
                        <Button onClick={() => setTab('presentation')}>
                          Open Project Presentation
                        </Button>
                      )}
                      <Button variant="outline" onClick={() => setTab('deliverables')}>
                        Browse Deliverables
                      </Button>
                      <Button variant="outline" onClick={() => setTab('messages')}>
                        Collaborate &amp; Approve
                      </Button>
                    </div>
                  </div>
                </div>
              </section>

              {(project.client_scope_summary || project.client_instructions) && (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {project.client_scope_summary && (
                    <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-2 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                      <h2 className="text-[1rem] font-semibold leading-[1.35]">Project Scope Summary</h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                        {project.client_scope_summary}
                      </p>
                    </div>
                  )}
                  {project.client_instructions && (
                    <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-2 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                      <h2 className="text-[1rem] font-semibold leading-[1.35]">Review Instructions</h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                        {project.client_instructions}
                      </p>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {tab === 'deliverables' && (
            <ClientDeliverablesLibrary
              deliverables={deliverables}
              deliverySummary={payload.deliverySummary}
              downloadHistory={downloadHistory}
              onPreviewFile={async (file) => {
                const res = await getClientDeliverablePreviewUrl(accessToken, project.id, file.id);
                if (res.error) return { previewable: false, error: res.error };
                return res.data ?? { previewable: false };
              }}
              onTrackPreview={(file) => {
                void trackAnalyticsEvent(
                  {
                    projectId: project.id,
                    eventType: 'file_preview_view',
                    resourceType: 'project_file',
                    resourceId: file.id,
                  },
                  accessToken
                );
              }}
              onDownloadOriginal={async (file) => {
                const res = await getClientDeliverableDownloadUrl(accessToken, project.id, file.id);
                if (res.error || !res.data) {
                  return { error: res.error || 'Could not authorize file download.' };
                }
                void loadProject(true);
                return {
                  url: res.data.url,
                  originalFilename: res.data.originalFilename,
                };
              }}
              onDownloadZip={async (fileIds) => {
                const res = await downloadClientSelectedZip(accessToken, project.id, fileIds);
                if (res.ok) void loadProject(true);
                return res;
              }}
            />
          )}

          {(tab === 'messages' ||
            tab === 'feedback' ||
            tab === 'revisions' ||
            tab === 'approvals' ||
            tab === 'activity') && (
            <ProjectCollaborationHub
              projectId={project.id}
              projectTitle={project.title}
              accessToken={accessToken}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              actorRole="client"
              canManage={false}
              hideSubTabs={true}
              activeTabOverride={tab as CollaborationHubTab}
              onProjectUpdated={() => {
                void loadProject(true);
              }}
            />
          )}

          {tab === 'info' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 space-y-6">
                <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                  <h2 className="text-[1rem] font-semibold leading-[1.35]">Project Scope Summary</h2>
                  <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                    {project.client_scope_summary?.trim() ||
                      project.description ||
                      'No scope summary shared yet.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                  <h2 className="text-[1rem] font-semibold leading-[1.35]">Client Instructions</h2>
                  <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                    {project.client_instructions?.trim() ||
                      'Explore the presentation website and deliverables library to preview or download authorized files.'}
                  </p>
                </div>

                {project.client_visible_notes && (
                  <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                    <h2 className="text-[1rem] font-semibold leading-[1.35]">Notes from {studio.name}</h2>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                      {project.client_visible_notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 h-fit shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                <h2 className="text-[1rem] font-semibold leading-[1.35]">Timeline &amp; Details</h2>
                <div className="space-y-3">
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      Creative Discipline
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] mt-0.5">
                      {getCategoryLabel(project.template_category)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Start Date</span>
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] mt-0.5 tabular-nums">
                      {formatDateShort(project.start_date)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Delivery Target</span>
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] mt-0.5 tabular-nums">
                      {formatDateShort(project.deadline)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      Last Updated
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] mt-0.5 tabular-nums">
                      {formatDateShort(project.updated_at)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'contact' && (
            <div className="max-w-2xl rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-7 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
              <div className="space-y-1">
                <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">{studio.name}</h2>
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                  Reach out directly to the creative studio regarding deliverables, scheduling, or project questions.
                </p>
              </div>

              <div className="space-y-3 text-[0.9375rem] font-normal leading-[1.6]">
                {studio.contact_email && (
                  <a
                    href={`mailto:${studio.contact_email}?subject=${encodeURIComponent(
                      `Project: ${project.title}`
                    )}`}
                    className="flex items-center justify-between rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 hover:border-[#315BDB] studio-transition"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <Mail className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                      <span>{studio.contact_email}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-60" />
                  </a>
                )}

                {studio.contact_phone && (
                  <a
                    href={`tel:${studio.contact_phone}`}
                    className="flex items-center justify-between rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 hover:border-[#315BDB] studio-transition"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium tabular-nums">
                      <Phone className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                      <span>{studio.contact_phone}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-60" />
                  </a>
                )}

                {safeExternalUrl && (
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 hover:border-[#315BDB] studio-transition"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium truncate">
                      <Globe className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4] shrink-0" />
                      <span className="truncate">{safeExternalUrl}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-60 shrink-0" />
                  </a>
                )}

                {!studio.contact_email && !studio.contact_phone && !safeExternalUrl && (
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                    This studio has not listed public contact channels in its workspace profile.
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                Project Reference: {project.id}
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
