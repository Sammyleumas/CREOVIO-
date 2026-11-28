import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  Heart,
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
import type { PublicWebsitePayload } from '../types/websiteBuilder';
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';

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

  useEffect(() => {
    let mounted = true;
    async function loadProject() {
      setLoading(true);
      setErrorMsg(null);
      setPublishedSite(null);
      setData(null);
      try {
        // 1. Check Phase 4 Published Project Website Registry first
        if (!activePasscode) {
          const siteRes = await fetchPublicPublishedWebsite(slug);
          if (siteRes.status === 200 && siteRes.data && mounted) {
            setPublishedSite(siteRes.data);
            return;
          }
        }

        // 2. Fallback to existing guest deliverable share / demo showcases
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

  // Dynamically apply published website SEO page title and OpenGraph meta tags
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

  const handleUnlockCheck = () => {
    if (!data) return;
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
    setNoteBanner(
      'Downloads are unlocked. With Supabase Storage (creovio-files) connected, this issues a signed bit-identical original download URL.'
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4]">
        <div className="text-sm text-[#6C706C] dark:text-[#9CA19C]">
          Loading project presentation...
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
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-4 text-center">
          <h1 className="font-display text-xl font-bold">Project link unavailable</h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">{errorMsg}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-sm font-semibold text-[#171918]"
          >
            Return to CREOVIO
          </button>
        </div>
      </div>
    );
  }

  if (data.requiresPasscode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActivePasscode(passcodeInput);
          }}
          className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#171918] text-[#B7D96C] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">{data.studio.name}</p>
            <h1 className="font-display text-xl font-bold">{data.project.title}</h1>
            <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
              Enter the project passcode to access deliverables as a guest.
            </p>
          </div>
          <input
            type="password"
            required
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Project passcode"
            className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-[#B7D96C] py-2.5 px-4 text-sm font-semibold text-[#171918]"
          >
            Unlock Guest Access
          </button>
        </form>
      </div>
    );
  }

  const downloadsUnlocked =
    data.downloadPolicy.allow_all_downloads &&
    (!data.downloadPolicy.require_client_approval || data.downloadPolicy.is_approved) &&
    (!data.downloadPolicy.require_verified_payment || data.downloadPolicy.is_paid);

  const favoriteCount = Object.values(favorites).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* Guest Client Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4]/95 dark:bg-[#171918]/95">
        <div className="mx-auto max-w-[1320px] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/guest')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Guest Hub</span>
            </button>
            <span className="text-[#DCDDDA] dark:text-white/20">/</span>
            <span className="font-display font-bold text-sm truncate">{data.studio.name}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1 p-1 rounded-lg border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#252925]">
              {[
                { s: 'lumina-editorial', label: 'Photography' },
                { s: 'studio-nova-brand', label: 'Brand Kit' },
                { s: 'northlight-cinema', label: 'Cinema' },
              ].map((item) => (
                <button
                  key={item.s}
                  type="button"
                  onClick={() => onNavigate(`/p/${item.s}` as AppRoute)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    slug === item.s
                      ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                      : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925]"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleUnlockCheck}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] whitespace-nowrap"
            >
              {downloadsUnlocked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>{downloadsUnlocked ? 'Download Originals' : 'Delivery Status'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-6 py-10 space-y-10">
        {/* Presentation Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-[#DCDDDA] dark:border-white/10 bg-[#171918] min-h-[280px] lg:min-h-[400px]">
            <img
              src={selectedFile?.preview_url || data.project.cover_image_url}
              alt={data.project.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                Guest Presentation &middot; Client: {data.project.client_name} &middot;{' '}
                {data.project.status.replace(/_/g, ' ')}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
                {data.project.title}
              </h1>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                {data.project.description}
              </p>

              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#DCDDDA] dark:border-white/10 text-xs">
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C]">Deliverables</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 tabular-nums">
                    {data.files.length} Original Files
                  </div>
                </div>
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C]">Revision Rounds</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 tabular-nums">
                    {data.project.revisions_used} / {data.project.revision_limit} Used
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                  <span>Zero-Loss Download Policy</span>
                </span>
                <span className="font-mono">
                  {downloadsUnlocked ? 'Unlocked' : 'Policy Locked'}
                </span>
              </div>
              <p className="text-[#4F544F] dark:text-[#9CA19C]">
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
          <div className="rounded-xl border border-[#DCDDDA] dark:border-[#B7D96C]/40 bg-white dark:bg-[#252925] px-5 py-3.5 text-sm flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#567617] dark:text-[#B7D96C] shrink-0" />
              <span>{noteBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setNoteBanner(null)}
              className="text-xs text-[#6C706C] hover:text-[#171918] dark:hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Deliverables Gallery + Guest Feedback Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Original Deliverables</h2>
              <span className="text-xs text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                {favoriteCount} selected as favorite
              </span>
            </div>

            <div className="space-y-4">
              {data.files.map((file) => {
                const isSelected = selectedFile?.id === file.id;
                const isFav = Boolean(favorites[file.id]);
                return (
                  <div
                    key={file.id}
                    className={`rounded-xl border p-4 flex flex-col sm:flex-row gap-4 transition-colors ${
                      isSelected
                        ? 'border-[#171918] dark:border-[#B7D96C] bg-white dark:bg-[#1E211F]'
                        : 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedFile(file)}
                      className="w-full sm:w-36 h-24 rounded-lg overflow-hidden bg-[#171918] shrink-0 text-left"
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
                            onClick={() => setSelectedFile(file)}
                            className="font-mono text-xs font-semibold truncate hover:underline text-left"
                          >
                            {file.original_filename}
                          </button>
                          <span className="font-mono text-xs text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                            V{file.current_version}
                          </span>
                        </div>
                        <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] mt-1">
                          {file.caption}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DCDDDA] dark:border-white/10 text-xs">
                        <div className="font-mono text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                          {file.file_extension} &middot; {formatBytes(file.file_size_bytes)} &middot;{' '}
                          <span title={file.sha256_checksum}>
                            SHA-256: {file.sha256_checksum.slice(0, 10)}…
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleFavorite(file.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                              isFav
                                ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                                : 'border-[#DCDDDA] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <Heart className="w-3.5 h-3.5" />
                            <span>{isFav ? 'Selected' : 'Favorite'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleUnlockCheck}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DCDDDA] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Original</span>
                          </button>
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
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              <span>Guest Review Notes</span>
            </h2>

            <form
              onSubmit={handleGuestComment}
              className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 space-y-3"
            >
              <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                Commenting on:{' '}
                <span className="font-mono text-[#171918] dark:text-[#F7F7F4]">
                  {selectedFile?.original_filename || data.project.title}
                </span>
              </div>
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your name (no login required)"
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-sm focus:outline-none"
              />
              <textarea
                required
                rows={3}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Leave revision feedback or approval notes..."
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-sm focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingNote}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#171918] dark:bg-[#B7D96C] py-2.5 px-4 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] hover:opacity-90 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingNote ? 'Posting...' : 'Post Guest Comment'}</span>
              </button>
            </form>

            <div className="space-y-3">
              {feedbackList.map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{note.author_name}</span>
                    <span className="font-mono text-[#6C706C] dark:text-[#9CA19C]">
                      {note.video_timestamp_seconds !== null
                        ? `@00:${String(note.video_timestamp_seconds).padStart(2, '0')} · `
                        : ''}
                      {note.status}
                    </span>
                  </div>
                  <p className="text-sm text-[#4F544F] dark:text-[#DCDDDA] leading-relaxed">
                    {note.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#252925] p-4 flex items-center justify-between gap-3 text-xs">
              <div className="inline-flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                <span>Want to create your own client portals?</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/auth')}
                className="inline-flex items-center gap-1 font-semibold underline whitespace-nowrap"
              >
                <span>Create Studio</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
