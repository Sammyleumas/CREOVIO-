import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileCheck2,
  Grid,
  Heart,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  Unlock,
} from 'lucide-react';
import {
  PUBLIC_SHOWCASES,
  type PublicDeliverableFile,
  type PublicFeedbackNote,
  type PublicProjectPayload,
} from '../data/publicShowcases';
import { fetchPublicPublishedWebsite } from '../lib/websiteApi';
import { trackAnalyticsEvent } from '../lib/phase8Api';
import type { PublicWebsitePayload } from '../types/websiteBuilder';
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { FannedCoverFlowDeck } from '../components/websites/templates/SignatureShowcaseDecks';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import {
  Button,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  StatusIndicator,
  Textarea,
  getStatusIcon,
} from '../components/ui';
import { getStatusLabel, getStatusTone } from '../components/workspace/helpers';
import type { ProjectStatus } from '../types/database';

interface GuestProjectPageProps {
  slug: string;
  onNavigate: (route: AppRoute) => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function GuestProjectPage({ slug, onNavigate }: GuestProjectPageProps) {
  const { theme, toggleTheme } = useAuth();
  const [publishedSite, setPublishedSite] = useState<PublicWebsitePayload | null>(null);
  const [data, setData] = useState<PublicProjectPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<PublicDeliverableFile | null>(null);
  const [deliverablesView, setDeliverablesView] = useState<'deck' | 'list'>('deck');
  const [collectionFilter, setCollectionFilter] = useState<string>('All');
  const [deckIdx, setDeckIdx] = useState(0);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [feedbackList, setFeedbackList] = useState<PublicFeedbackNote[]>([]);

  // Passcode gate state for protected Supabase share links
  const [passcodeInput, setPasscodeInput] = useState('');
  const [activePasscode, setActivePasscode] = useState('');

  // Guest comment form state
  const [guestName, setGuestName] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [noteBanner, setNoteBanner] = useState<string | null>(null);
  const trackedSlugRef = useRef<string | null>(null);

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
          const fallback = PUBLIC_SHOWCASES[slug];
          if (fallback && mounted) {
            setData(fallback);
            setSelectedFile(fallback.files[0] ?? null);
            setFeedbackList(fallback.feedback);
            return;
          }
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          if (mounted) {
            setErrorMsg(err.error || 'Project website not found or currently unpublished.');
          }
          return;
        }
        const payload = (await res.json()) as PublicProjectPayload;
        if (mounted) {
          setData(payload);
          setSelectedFile(payload.files?.[0] ?? null);
          setFeedbackList(payload.feedback ?? []);
        }
      } catch {
        const fallback = PUBLIC_SHOWCASES[slug];
        if (fallback && mounted) {
          setData(fallback);
          setSelectedFile(fallback.files[0] ?? null);
          setFeedbackList(fallback.feedback);
        } else if (mounted) {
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

  const handleSelectFile = (file: PublicDeliverableFile) => {
    setSelectedFile(file);
    void trackAnalyticsEvent({
      slug,
      projectId: data?.project?.id,
      eventType: 'file_preview_view',
      resourceType: 'project_file',
      resourceId: file.id,
    });
  };

  const toggleFavorite = (fileId: string) => {
    setFavorites((prev) => ({ ...prev, [fileId]: !prev[fileId] }));
  };

  const handleGuestComment = async (e: FormEvent) => {
    e.preventDefault();
    setNoteBanner(null);
    if (!data) return;
    setSubmittingNote(true);
    try {
      const res = await fetch(`/api/public/projects/${encodeURIComponent(data.slug)}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: guestName,
          body: commentBody,
          fileId: selectedFile?.id ?? null,
        }),
      });
      const json = (await res.json()) as {
        comment?: PublicFeedbackNote;
        persisted?: boolean;
        error?: string;
      };
      if (!res.ok || !json.comment) {
        setNoteBanner(json.error || 'Could not submit guest note.');
        return;
      }
      setFeedbackList((prev) => [json.comment!, ...prev]);
      setCommentBody('');
      setNoteBanner(
        json.persisted
          ? 'Feedback saved to project record.'
          : 'Guest note added to this session preview.'
      );
    } finally {
      setSubmittingNote(false);
    }
  };

  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);

  const handleDownloadOriginal = async (file: PublicDeliverableFile) => {
    if (!data) return;
    setNoteBanner(null);

    if (data.isDemoShowcase) {
      setNoteBanner('Sample showcase file — upload your own project deliverables in Studio to test signed downloads.');
      return;
    }

    const { downloadPolicy } = data;
    if (!downloadPolicy.allow_all_downloads) {
      setNoteBanner('Creator has paused downloads for this project.');
      return;
    }
    if (downloadPolicy.require_client_approval && !downloadPolicy.is_approved) {
      setNoteBanner(
        'Original file downloads unlock automatically once client approval is verified.'
      );
      return;
    }
    if (downloadPolicy.require_verified_payment && !downloadPolicy.is_paid) {
      setNoteBanner(
        'Original file downloads unlock after Paystack payment verification.'
      );
      return;
    }

    setDownloadingFileId(file.id);
    try {
      const res = await fetch(
        `/api/public/projects/${encodeURIComponent(data.slug)}/files/${encodeURIComponent(file.id)}/download`,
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
        setNoteBanner(json.error || 'Could not authorize original file download.');
        return;
      }

      const anchor = document.createElement('a');
      anchor.href = json.url;
      anchor.download = json.originalFilename || file.original_filename;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setNoteBanner(`Downloading ${json.originalFilename || file.original_filename}...`);
    } catch {
      setNoteBanner('Network error while preparing original file download.');
    } finally {
      setDownloadingFileId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6 sm:p-10">
        <div className="mx-auto max-w-[1320px]">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (publishedSite) {
    return (
      <ProjectWebsiteRenderer
        payload={publishedSite}
        onCreovioClick={() => onNavigate('/')}
      />
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-4 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em]">
            Project link unavailable
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
            {errorMsg}
          </p>
          <Button onClick={() => onNavigate('/')}>Return to CREOVIO</Button>
        </div>
      </div>
    );
  }

  if (data.requiresPasscode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActivePasscode(passcodeInput);
          }}
          className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
        >
          <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              {data.studio.name}
            </p>
            <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em]">
              {data.project.title}
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Enter the project passcode to access deliverables as a guest.
            </p>
          </div>
          <Input
            type="password"
            required
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Project passcode"
          />
          <Button type="submit" className="w-full">
            Unlock Guest Access
          </Button>
        </form>
      </div>
    );
  }

  const downloadsUnlocked =
    data.downloadPolicy.allow_all_downloads &&
    (!data.downloadPolicy.require_client_approval || data.downloadPolicy.is_approved) &&
    (!data.downloadPolicy.require_verified_payment || data.downloadPolicy.is_paid);

  const favoriteCount = Object.values(favorites).filter(Boolean).length;
  const projStatus = data.project.status as ProjectStatus;

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* Guest Client Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/78 dark:bg-[#16181C]/78 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/guest')}
              className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Guest Hub</span>
            </button>
            <span className="text-[#E7E5DF] dark:text-white/20">/</span>
            <span className="text-[1rem] font-semibold leading-[1.35] truncate">{data.studio.name}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-1 p-1 rounded-[10px] border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025]">
              {[
                { s: 'lumina-editorial', label: 'Photography' },
                { s: 'studio-nova-brand', label: 'Brand Kit' },
                { s: 'northlight-cinema', label: 'Cinema' },
              ].map((item) => (
                <button
                  key={item.s}
                  type="button"
                  onClick={() => onNavigate(`/p/${item.s}` as AppRoute)}
                  className={`px-3 py-1 rounded-[7px] text-[0.875rem] font-medium leading-[1.25] studio-transition whitespace-nowrap ${
                    slug === item.s
                      ? 'bg-[#315BDB] text-white'
                      : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Button
              size="sm"
              disabled={downloadingFileId !== null}
              onClick={() => {
                const target = selectedFile || data.files[0];
                if (target) void handleDownloadOriginal(target);
              }}
            >
              {downloadsUnlocked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>
                {downloadingFileId
                  ? 'Preparing...'
                  : downloadsUnlocked
                    ? 'Download Original'
                    : 'Delivery Status'}
              </span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] p-5 sm:p-8 space-y-10">
        {/* Presentation Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-[#E7E5DF] dark:border-white/10 bg-[#24262B] min-h-[280px] lg:min-h-[420px] max-h-[600px] p-3 sm:p-4 flex items-center justify-center">
            {selectedFile?.preview_url || data.project.cover_image_url ? (
              <img
                src={selectedFile?.preview_url || data.project.cover_image_url}
                alt={data.project.title}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[540px] object-contain rounded-xl"
              />
            ) : (
              <span className="text-[1.25rem] font-semibold text-[#DCE5F8]">
                {data.studio.name}
              </span>
            )}
          </div>

          <div className="lg:col-span-5 creovio-glass rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Guest Presentation &middot; Client: {data.project.client_name}
                </span>
                <StatusIndicator
                  label={getStatusLabel(projStatus)}
                  tone={getStatusTone(projStatus)}
                  icon={getStatusIcon(projStatus)}
                />
              </div>
              <h1 className="font-editorial text-[2rem] sm:text-[2.25rem] font-normal leading-[1.15] tracking-[-0.015em]">
                {data.project.title}
              </h1>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                {data.project.description}
              </p>

              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                    Deliverables
                  </div>
                  <div className="text-[1rem] font-semibold leading-[1.35] mt-0.5 tabular-nums">
                    {data.files.length} Original Files
                  </div>
                </div>
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                    Revision Rounds
                  </div>
                  <div className="text-[1rem] font-semibold leading-[1.35] mt-0.5 tabular-nums">
                    {data.project.revisions_used} / {data.project.revision_limit} Used
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-2">
              <div className="flex items-center justify-between text-[0.875rem] font-semibold leading-[1.2]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      downloadsUnlocked ? 'text-[#657F70]' : 'text-[#D77B60]'
                    }`}
                  />
                  <span>Zero-Loss Download Policy</span>
                </span>
                <StatusIndicator
                  label={downloadsUnlocked ? 'Unlocked' : 'Policy Locked'}
                  tone={downloadsUnlocked ? 'sage' : 'clay'}
                />
              </div>
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                {downloadsUnlocked
                  ? 'All requirements verified. Original binaries are authorized for download.'
                  : `Requires ${[
                      data.downloadPolicy.require_client_approval && !data.downloadPolicy.is_approved
                        ? 'client approval'
                        : null,
                      data.downloadPolicy.require_verified_payment && !data.downloadPolicy.is_paid
                        ? 'Paystack payment verification'
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' & ')}.`}
              </p>
            </div>
          </div>
        </section>

        {noteBanner && (
          <NotificationBanner
            tone="info"
            message={noteBanner}
            onDismiss={() => setNoteBanner(null)}
          />
        )}

        {/* Deliverables Showcase Deck + Guest Feedback Split */}
        {(() => {
          const collections = [
            'All',
            ...Array.from(new Set(data.files.map((f) => f.collection_name).filter(Boolean))),
          ];
          const visibleFiles =
            collectionFilter === 'All'
              ? data.files
              : data.files.filter((f) => f.collection_name === collectionFilter);

          return (
            <section className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                    Original Deliverables ({visibleFiles.length})
                  </h2>
                  <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                    {favoriteCount} selected as favorite &middot; Click any deliverable card to inspect or comment
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {collections.map((col) => {
                      const active = collectionFilter === col;
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => {
                            setCollectionFilter(col);
                            setDeckIdx(0);
                          }}
                          className={`min-h-[36px] px-3.5 py-1 rounded-full text-[0.8125rem] font-medium whitespace-nowrap studio-transition ${
                            active
                              ? 'bg-[#315BDB] text-white'
                              : 'border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#5B5F68] dark:text-[#C5C8CE] hover:border-[#315BDB]'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>

                  <div className="inline-flex items-center p-1 rounded-full border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025]">
                    <button
                      type="button"
                      onClick={() => setDeliverablesView('deck')}
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[0.75rem] font-semibold whitespace-nowrap ${
                        deliverablesView === 'deck'
                          ? 'bg-[#24262B] dark:bg-[#315BDB] text-white'
                          : 'text-[#5B5F68] dark:text-[#9397A1]'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Deck</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliverablesView('list')}
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[0.75rem] font-semibold whitespace-nowrap ${
                        deliverablesView === 'list'
                          ? 'bg-[#24262B] dark:bg-[#315BDB] text-white'
                          : 'text-[#5B5F68] dark:text-[#9397A1]'
                      }`}
                    >
                      <Grid className="w-3.5 h-3.5" />
                      <span>List</span>
                    </button>
                  </div>
                </div>
              </div>

              {deliverablesView === 'deck' && visibleFiles.length > 0 && (
                <div className="rounded-2xl bg-[#16181C] border border-white/10 p-5 sm:p-8">
                  <FannedCoverFlowDeck
                    items={visibleFiles.map((file) => ({
                      id: file.id,
                      url: file.preview_url,
                      title: file.original_filename,
                      subtitle: file.collection_name,
                      caption: file.caption,
                      badge: downloadsUnlocked ? 'Download Original' : 'Policy Gated',
                      isVideo: file.mime_type.startsWith('video/'),
                      metrics: [
                        { label: 'Format', value: file.file_extension },
                        { label: 'Size', value: formatBytes(file.file_size_bytes) },
                        { label: 'Ver', value: `V${file.current_version}` },
                      ],
                    }))}
                    activeIndex={deckIdx}
                    onChangeIndex={(nextIdx) => {
                      setDeckIdx(nextIdx);
                      const chosen = visibleFiles[nextIdx];
                      if (chosen) handleSelectFile(chosen);
                    }}
                    onOpenItem={(item) => {
                      const target = visibleFiles.find((f) => f.id === item.id);
                      if (target) void handleDownloadOriginal(target);
                    }}
                    variant="detail"
                    accentColor="#315BDB"
                    ctaLabel={downloadsUnlocked ? 'Download Original' : 'Inspect Status'}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7 space-y-4">
                  <div className="space-y-4">
                    {visibleFiles.map((file) => {
                const isSelected = selectedFile?.id === file.id;
                const isFav = Boolean(favorites[file.id]);
                return (
                  <div
                    key={file.id}
                    className={`creovio-glass-subtle rounded-2xl p-4 flex flex-col sm:flex-row gap-4 studio-transition ${
                      isSelected
                        ? 'border-[#315BDB] ring-1 ring-[#315BDB]/20'
                        : 'hover:border-[#315BDB]/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectFile(file)}
                      className="w-full sm:w-36 h-24 rounded-xl overflow-hidden bg-[#24262B] shrink-0 text-left"
                    >
                      <img
                        src={file.preview_url}
                        alt={file.original_filename}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectFile(file)}
                            className="text-[1rem] font-semibold leading-[1.35] truncate hover:text-[#315BDB] dark:hover:text-[#7D9CF4] text-left"
                          >
                            {file.original_filename}
                          </button>
                          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                            V{file.current_version}
                          </span>
                        </div>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
                          {file.caption}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                          {file.file_extension} &middot; {formatBytes(file.file_size_bytes)} &middot;{' '}
                          <span title={file.sha256_checksum}>
                            SHA-256: <code className="font-mono">{file.sha256_checksum.slice(0, 10)}…</code>
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant={isFav ? 'primary' : 'outline'}
                            onClick={() => toggleFavorite(file.id)}
                          >
                            <Heart className="w-3.5 h-3.5" />
                            <span>{isFav ? 'Selected' : 'Favorite'}</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={downloadingFileId === file.id}
                            onClick={() => void handleDownloadOriginal(file)}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{downloadingFileId === file.id ? 'Preparing...' : 'Original'}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Guest Feedback & Review Panel */}
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Guest Review Notes</span>
            </h2>

            <form
              onSubmit={handleGuestComment}
              className="creovio-glass rounded-2xl p-5 space-y-3"
            >
              <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                Commenting on:{' '}
                <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  {selectedFile?.original_filename || data.project.title}
                </span>
              </div>
              <Input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your name (no login required)"
              />
              <Textarea
                required
                rows={3}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Leave revision feedback or approval notes..."
              />
              <Button type="submit" disabled={submittingNote} className="w-full">
                <Send className="w-3.5 h-3.5" />
                <span>{submittingNote ? 'Posting...' : 'Post Guest Comment'}</span>
              </Button>
            </form>

            <div className="space-y-3">
              {feedbackList.map((note) => (
                <div
                  key={note.id}
                  className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 space-y-1.5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                >
                  <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35]">
                    <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                      {note.author_name}
                    </span>
                    <span className="text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                      {note.video_timestamp_seconds !== null
                        ? `@00:${String(note.video_timestamp_seconds).padStart(2, '0')} · `
                        : ''}
                      {note.status}
                    </span>
                  </div>
                  <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                    {note.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
              <div className="inline-flex items-center gap-2 text-[0.8125rem] font-normal leading-[1.5]">
                <FileCheck2 className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Want to create your own client portals?</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/auth')}
                className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
              >
                <span>Create Studio</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
                </div>
              </div>
            </section>
          );
        })()}
      </main>
    </div>
  );
}
