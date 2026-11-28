import { useCallback, useEffect, useState } from 'react';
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
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
import {
  ProjectCollaborationHub,
  type CollaborationHubTab,
} from '../components/collaboration/ProjectCollaborationHub';
import {
  formatDateShort,
  getCategoryLabel,
  getStatusDotColor,
  getStatusLabel,
} from '../components/workspace/helpers';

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
  const [tab, setTab] = useState<ProjectTab>('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
      const res = await fetchClientProjectDetail(accessToken, projectId);
      if (!silent) setLoading(false);
      if (res.error || !res.data) {
        if (!silent) setErrorMsg(res.error || 'Project access unavailable.');
        return;
      }
      setPayload(res.data);
    },
    [accessToken, projectId]
  );

  useEffect(() => {
    void loadProject(false);
  }, [loadProject]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4]">
        <div className="text-sm text-[#6C706C] dark:text-[#9CA19C]">
          Loading project experience...
        </div>
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-4 text-center">
          <h1 className="font-display text-xl font-bold">Project Access Unavailable</h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
            {errorMsg || 'You do not currently have active access to this project.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/client')}
            className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-sm font-semibold text-[#171918]"
          >
            Back to Client Portal
          </button>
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

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* Client Project Header */}
      <header className="sticky top-0 z-30 border-b border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4]/95 dark:bg-[#171918]/95">
        <div className="mx-auto max-w-[1320px] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/client')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Client Portal</span>
            </button>
            <span className="text-[#DCDDDA] dark:text-white/20">/</span>
            {studio.logo_url && (
              <img
                src={studio.logo_url}
                alt={studio.name}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded object-cover shrink-0"
              />
            )}
            <span className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C] truncate">
              {studio.name}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium">
              <span className={`w-2 h-2 rounded-full ${getStatusDotColor(project.status)}`} />
              <span>{getStatusLabel(project.status)}</span>
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Client Project Navigation Tabs */}
        <div className="mx-auto max-w-[1320px] px-6 flex items-center gap-2 overflow-x-auto border-t border-[#DCDDDA]/60 dark:border-white/5">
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
                className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#171918] dark:border-[#B7D96C] text-[#171918] dark:text-[#B7D96C]'
                    : 'border-transparent text-[#6C706C] dark:text-[#9CA19C] hover:text-[#171918] dark:hover:text-white'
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
          <main className="mx-auto max-w-[960px] px-6 py-16">
            <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center space-y-3">
              <h2 className="font-display text-xl font-bold">
                Presentation Website Being Prepared
              </h2>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] max-w-md mx-auto">
                {studio.name} has not published the custom presentation website for this project
                yet. You can browse available deliverables and project scope directly in the other
                tabs.
              </p>
              <button
                type="button"
                onClick={() => setTab('deliverables')}
                className="rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918]"
              >
                View Shared Deliverables
              </button>
            </div>
          </main>
        )
      ) : (
        <main className="mx-auto max-w-[1320px] px-6 py-10 space-y-8">
          {tab === 'overview' && (
            <div className="space-y-8">
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-[#171918] overflow-hidden min-h-[260px] flex items-center justify-center">
                  {project.cover_image_url ? (
                    <img
                      src={project.cover_image_url}
                      alt={project.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover max-h-[420px]"
                    />
                  ) : (
                    <span className="font-display text-xl font-bold text-[#B7D96C]">
                      {studio.name}
                    </span>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                      {studio.name} &middot; {getCategoryLabel(project.template_category)}
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                      {project.title}
                    </h1>
                    {project.description && (
                      <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                        {project.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#DCDDDA] dark:border-white/10 text-xs">
                      <div>
                        <div className="text-[#6C706C] dark:text-[#9CA19C]">Deliverables</div>
                        <div className="font-mono font-bold text-sm mt-0.5 tabular-nums">
                          {deliverables.length} Available
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6C706C] dark:text-[#9CA19C]">Target Date</div>
                        <div className="font-semibold text-sm mt-0.5">
                          {formatDateShort(project.deadline)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {website && (
                        <button
                          type="button"
                          onClick={() => setTab('presentation')}
                          className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A]"
                        >
                          Open Project Presentation
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTab('deliverables')}
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        Browse Deliverables
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('messages')}
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        Collaborate &amp; Approve
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {(project.client_scope_summary || project.client_instructions) && (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {project.client_scope_summary && (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-2">
                      <h2 className="font-display text-base font-bold">Project Scope Summary</h2>
                      <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                        {project.client_scope_summary}
                      </p>
                    </div>
                  )}
                  {project.client_instructions && (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-2">
                      <h2 className="font-display text-base font-bold">Review Instructions</h2>
                      <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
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
              onPreviewFile={async (file) => {
                const res = await getClientDeliverablePreviewUrl(accessToken, project.id, file.id);
                if (res.error) return { previewable: false, error: res.error };
                return res.data ?? { previewable: false };
              }}
              onDownloadOriginal={async (file) => {
                const res = await getClientDeliverableDownloadUrl(accessToken, project.id, file.id);
                if (res.error || !res.data) {
                  return { error: res.error || 'Could not authorize file download.' };
                }
                return {
                  url: res.data.url,
                  originalFilename: res.data.originalFilename,
                };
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
                <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                  <h2 className="font-display text-base font-bold">Project Scope Summary</h2>
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                    {project.client_scope_summary?.trim() ||
                      project.description ||
                      'No scope summary shared yet.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                  <h2 className="font-display text-base font-bold">Client Instructions</h2>
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                    {project.client_instructions?.trim() ||
                      'Explore the presentation website and deliverables library to preview or download authorized files.'}
                  </p>
                </div>

                {project.client_visible_notes && (
                  <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                    <h2 className="font-display text-base font-bold">Notes from {studio.name}</h2>
                    <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                      {project.client_visible_notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4 h-fit text-xs">
                <h2 className="font-display text-base font-bold">Timeline &amp; Details</h2>
                <div className="space-y-3">
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Creative Discipline</div>
                    <div className="font-semibold mt-0.5">
                      {getCategoryLabel(project.template_category)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Start Date</span>
                    </div>
                    <div className="font-semibold mt-0.5">{formatDateShort(project.start_date)}</div>
                  </div>
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Delivery Target</span>
                    </div>
                    <div className="font-semibold mt-0.5">{formatDateShort(project.deadline)}</div>
                  </div>
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Last Updated</div>
                    <div className="font-semibold mt-0.5">{formatDateShort(project.updated_at)}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'contact' && (
            <div className="max-w-2xl rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-7 space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold">{studio.name}</h2>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                  Reach out directly to the creative studio regarding deliverables, scheduling, or project questions.
                </p>
              </div>

              <div className="space-y-3 text-sm">
                {studio.contact_email && (
                  <a
                    href={`mailto:${studio.contact_email}?subject=${encodeURIComponent(
                      `Project: ${project.title}`
                    )}`}
                    className="flex items-center justify-between rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 hover:border-[#B7D96C] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <Mail className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                      <span>{studio.contact_email}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-60" />
                  </a>
                )}

                {studio.contact_phone && (
                  <a
                    href={`tel:${studio.contact_phone}`}
                    className="flex items-center justify-between rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 hover:border-[#B7D96C] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <Phone className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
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
                    className="flex items-center justify-between rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 hover:border-[#B7D96C] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium truncate">
                      <Globe className="w-4 h-4 text-[#567617] dark:text-[#B7D96C] shrink-0" />
                      <span className="truncate">{safeExternalUrl}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-60 shrink-0" />
                  </a>
                )}

                {!studio.contact_email && !studio.contact_phone && !safeExternalUrl && (
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    This studio has not listed public contact channels in its workspace profile.
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[#DCDDDA] dark:border-white/10 text-xs text-[#6C706C] dark:text-[#9CA19C] font-mono">
                Project Reference: {project.id}
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
