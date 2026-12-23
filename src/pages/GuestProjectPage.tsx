import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Moon, Sun } from 'lucide-react';
import type { PublicProjectPayload } from '../data/publicShowcases';
import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from '../types/clientPortal';
import type { PublicWebsitePayload } from '../types/websiteBuilder';
import { downloadPublicProjectZip, fetchPublicPublishedWebsite } from '../lib/websiteApi';
import { trackAnalyticsEvent } from '../lib/phase8Api';
import { useClientProofing } from '../hooks/useClientProofing';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
import {
  Button,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  StatusIndicator,
  getStatusIcon,
} from '../components/ui';
import { getStatusLabel, getStatusTone } from '../components/workspace/helpers';
import type { ProjectStatus } from '../types/database';

interface GuestProjectPageProps {
  slug: string;
  onNavigate?: (route: AppRoute) => void;
}

export function GuestProjectPage({ slug }: GuestProjectPageProps) {
  const { theme, toggleTheme } = useAuth();
  const [publishedSite, setPublishedSite] = useState<PublicWebsitePayload | null>(null);
  const [data, setData] = useState<PublicProjectPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Passcode gate state for protected share links
  const [passcodeInput, setPasscodeInput] = useState('');
  const [activePasscode, setActivePasscode] = useState('');
  const [passcodeAttempted, setPasscodeAttempted] = useState(false);

  const trackedSlugRef = useRef<string | null>(null);

  const proofingActive = Boolean(publishedSite || (data && !data.requiresPasscode));
  const proofing = useClientProofing({
    mode: 'slug',
    identifier: slug,
    secret: activePasscode || null,
    active: proofingActive,
  });

  useEffect(() => {
    let mounted = true;
    async function loadProject() {
      setLoading(true);
      setErrorMsg(null);
      setPublishedSite(null);
      setData(null);
      try {
        if (!activePasscode) {
          const siteRes = await fetchPublicPublishedWebsite(slug);
          if (siteRes.status === 200 && siteRes.data && mounted) {
            setPublishedSite(siteRes.data);
            return;
          }
        }

        const res = await fetch(`/api/public/projects/${encodeURIComponent(slug)}`, {
          headers: activePasscode ? { 'x-share-passcode': activePasscode } : undefined,
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          if (mounted) {
            setErrorMsg(err.error || 'Project deliverables not found or currently unavailable.');
          }
          return;
        }
        const payload = (await res.json()) as PublicProjectPayload;
        if (mounted) {
          setData(payload);
        }
      } catch {
        if (mounted) {
          setErrorMsg('Unable to connect to project delivery server.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadProject();
    return () => {
      mounted = false;
    };
  }, [slug, activePasscode]);

  useEffect(() => {
    const viewKey = publishedSite ? publishedSite.slug : !data?.requiresPasscode ? data?.project?.id : null;
    if (!viewKey) return;
    const dedupeKey = `${slug}:${viewKey}`;
    if (trackedSlugRef.current === dedupeKey) return;
    trackedSlugRef.current = dedupeKey;
    void trackAnalyticsEvent({
      slug,
      projectId: data?.project?.id,
      eventType: 'project_website_view',
    });
  }, [slug, publishedSite, data]);

  useEffect(() => {
    if (!publishedSite || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const seo = publishedSite.seo_settings;
    document.title = seo.pageTitle || `${publishedSite.website_title} — ${publishedSite.studio.name}`;

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el && content) el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', seo.metaDescription || publishedSite.website_description);
    setMeta('meta[property="og:title"]', seo.ogTitle || publishedSite.website_title);
    setMeta('meta[property="og:description"]', seo.ogDescription || seo.metaDescription);

    return () => {
      document.title = prevTitle;
    };
  }, [publishedSite]);

  const resolvedView = useMemo<{
    projectTitle: string;
    projectDescription: string;
    projectId?: string;
    projectStatus?: ProjectStatus;
    studioName: string;
    deliverables: ClientDeliverableItem[];
    deliverySummary?: ClientProjectDeliverySummary;
  } | null>(() => {
    if (publishedSite) {
      return {
        projectTitle: publishedSite.website_title || publishedSite.project.title,
        projectDescription: publishedSite.website_description || publishedSite.project.description || '',
        projectId: publishedSite.project.id,
        projectStatus: (publishedSite.project.status as ProjectStatus | undefined) ?? undefined,
        studioName: publishedSite.brand_profile?.studioName || publishedSite.studio.name,
        deliverables: publishedSite.deliverables ?? [],
        deliverySummary: publishedSite.deliverySummary,
      };
    }

    if (data && !data.requiresPasscode) {
      const hydrated = data.deliverables ?? [];
      return {
        projectTitle: data.project.title,
        projectDescription: data.project.description || '',
        projectId: data.project.id,
        projectStatus: data.project.status as ProjectStatus,
        studioName: data.studio.name,
        deliverables: hydrated,
        deliverySummary: data.deliverySummary ?? {
          zipDownloadEnabled: Boolean(
            data.downloadPolicy.allow_zip_download && data.downloadPolicy.allow_all_downloads
          ),
          defaultExpiration: null,
          deliveryInstructions: null,
        },
      };
    }

    return null;
  }, [data, publishedSite]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6 sm:p-10">
        <div className="mx-auto max-w-[1320px]">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (data?.requiresPasscode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPasscodeAttempted(true);
            setActivePasscode(passcodeInput);
          }}
          className="creovio-glass max-w-md w-full rounded-2xl p-8 space-y-5"
        >
          <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              {data.studio.name}
            </p>
            <h1 className="text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.015em]">
              {data.project.title}
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Enter the project passcode to access your deliverables. No account sign-in is required.
            </p>
          </div>
          {passcodeAttempted && (
            <NotificationBanner tone="error" message="Incorrect project passcode. Please try again." />
          )}
          <Input
            type="password"
            required
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Project passcode"
            aria-label="Project passcode"
          />
          <Button type="submit" className="w-full">
            View Deliverables
          </Button>
        </form>
      </div>
    );
  }

  if (errorMsg || !resolvedView) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-3 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <div className="w-11 h-11 rounded-xl bg-[#D77B60]/15 text-[#9A4229] dark:text-[#FAD2C5] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.015em]">
            Deliverables Link Unavailable
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
            {errorMsg || 'This project deliverables link is no longer active. Please contact the studio that shared it.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/78 dark:bg-[#16181C]/78 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[0.875rem] font-medium text-[#5B5F68] dark:text-[#9397A1] truncate">
              {resolvedView.studioName}
            </span>
            <span aria-hidden="true" className="text-[#E7E5DF] dark:text-white/20">
              /
            </span>
            <span className="text-[1rem] font-semibold leading-[1.35] truncate">
              {resolvedView.projectTitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition focus-visible:outline-2 focus-visible:outline-[#315BDB]"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] p-5 sm:p-8 space-y-6">
        <section className="creovio-glass rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                {resolvedView.studioName} &middot; Project Deliverables
              </span>
              {resolvedView.projectStatus && (
                <StatusIndicator
                  label={getStatusLabel(resolvedView.projectStatus)}
                  tone={getStatusTone(resolvedView.projectStatus)}
                  icon={getStatusIcon(resolvedView.projectStatus)}
                />
              )}
            </div>
            <h1 className="font-editorial text-[1.875rem] sm:text-[2.25rem] font-normal leading-[1.15] tracking-[-0.015em]">
              {resolvedView.projectTitle}
            </h1>
            {resolvedView.projectDescription && (
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-2xl">
                {resolvedView.projectDescription}
              </p>
            )}
          </div>
        </section>

        <ClientDeliverablesLibrary
          deliverables={resolvedView.deliverables}
          deliverySummary={resolvedView.deliverySummary}
          proofing={proofing}
          onTrackPreview={(file) => {
            void trackAnalyticsEvent({
              slug,
              projectId: resolvedView.projectId,
              eventType: 'file_preview_view',
              resourceType: 'project_file',
              resourceId: file.id,
            });
          }}
          onDownloadOriginal={async (file) => {
            try {
              const res = await fetch(
                `/api/public/projects/${encodeURIComponent(slug)}/files/${encodeURIComponent(file.id)}/download`,
                {
                  headers: activePasscode ? { 'x-share-passcode': activePasscode } : undefined,
                }
              );
              const json = (await res.json().catch(() => ({}))) as {
                url?: string;
                originalFilename?: string;
                error?: string;
              };
              if (!res.ok || !json.url) {
                return {
                  error: json.error || 'Unable to authorize original file download.',
                };
              }
              return {
                url: json.url,
                originalFilename: json.originalFilename || file.original_filename,
              };
            } catch {
              return { error: 'Network error while requesting file download.' };
            }
          }}
          onDownloadZip={(fileIds) => downloadPublicProjectZip(slug, fileIds, activePasscode)}
        />
      </main>
    </div>
  );
}
