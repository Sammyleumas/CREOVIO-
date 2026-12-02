import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowLeft,
  Calendar,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Info,
  Layers,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import type { GuestAccessVerifyPayload } from '../types/clientPortal';
import {
  getGuestDeliverableDownloadUrl,
  verifyGuestAccessToken,
} from '../lib/clientPortalApi';
import { downloadGuestSelectedZip } from '../lib/deliveryApi';
import { trackAnalyticsEvent } from '../lib/phase8Api';
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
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
  FormField,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  StatusIndicator,
  getStatusIcon,
} from '../components/ui';

interface TokenGuestAccessPageProps {
  token: string;
  onNavigate: (route: AppRoute) => void;
}

type GuestTab = 'overview' | 'presentation' | 'deliverables' | 'info';

export function TokenGuestAccessPage({ token, onNavigate }: TokenGuestAccessPageProps) {
  const { theme, toggleTheme } = useAuth();
  const [payload, setPayload] = useState<GuestAccessVerifyPayload | null>(null);
  const [guestSessionToken, setGuestSessionToken] = useState('');
  const [tab, setTab] = useState<GuestTab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [overviewZipBusy, setOverviewZipBusy] = useState(false);
  const [overviewDownloadError, setOverviewDownloadError] = useState<string | null>(null);
  const trackedGuestRef = useRef<string | null>(null);

  const verify = useCallback(
    async (factors?: { password?: string; email?: string; guestSessionToken?: string }) => {
      setBusy(true);
      const res = await verifyGuestAccessToken(token, factors);
      setBusy(false);
      setLoading(false);
      if (res.data) {
        setPayload(res.data);
        if (res.data.guestSessionToken) {
          setGuestSessionToken(res.data.guestSessionToken);
        }
        if (res.data.status === 'ok' && res.data.project?.id) {
          const pid = res.data.project.id;
          if (trackedGuestRef.current !== pid) {
            trackedGuestRef.current = pid;
            void trackAnalyticsEvent({ projectId: pid, eventType: 'guest_portal_view' });
          }
        }
        return;
      }
      setPayload({
        status: 'invalid',
        error: res.error || 'Unable to verify guest link.',
      });
    },
    [token]
  );

  useEffect(() => {
    setLoading(true);
    void verify();
  }, [verify]);

  const handleFactorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await verify({
      password: passwordInput || undefined,
      email: emailInput || undefined,
    });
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

  if (
    !payload ||
    payload.status === 'invalid' ||
    payload.status === 'expired' ||
    payload.status === 'revoked' ||
    payload.status === 'unpublished'
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-4 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <div className="w-11 h-11 rounded-xl bg-[#D77B60]/15 text-[#9A4229] dark:text-[#FAD2C5] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em]">
            {payload?.status === 'expired'
              ? 'Guest Link Expired'
              : payload?.status === 'revoked'
                ? 'Guest Access Revoked'
                : payload?.status === 'unpublished'
                  ? 'Project Currently Unpublished'
                  : 'Guest Link Unavailable'}
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
            {payload?.error || 'This tokenized guest link cannot be opened.'}
          </p>
          <Button onClick={() => onNavigate('/guest')}>Back to Guest Access Hub</Button>
        </div>
      </div>
    );
  }

  if (payload.status === 'requires_auth_factors') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] p-6">
        <form
          onSubmit={handleFactorSubmit}
          className="creovio-glass max-w-md w-full rounded-2xl p-8 space-y-5"
        >
          <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              {payload.studio?.name || 'Creative Studio'} &middot; {payload.label || 'Guest Access'}
            </p>
            <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em]">
              Verify Guest Access
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Complete the verification below to view this protected project presentation.
            </p>
          </div>

          {payload.error && <NotificationBanner tone="error" message={payload.error} />}

          {payload.requiresEmailVerification && (
            <FormField
              label={`Authorized Email Address ${payload.guestEmailHint ? `(${payload.guestEmailHint})` : ''}`}
              htmlFor="guest-verify-email"
              required
            >
              <Input
                id="guest-verify-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@company.com"
              />
            </FormField>
          )}

          {payload.requiresPassword && (
            <FormField label="Guest Access Passcode" htmlFor="guest-verify-pass" required>
              <Input
                id="guest-verify-pass"
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter passcode"
              />
            </FormField>
          )}

          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Verifying...' : 'Unlock Project Presentation'}
          </Button>
        </form>
      </div>
    );
  }

  const { project, studio, website, deliverables = [] } = payload;
  if (!project || !studio) return null;

  const downloadableFiles = deliverables.filter((d) =>
    d.download_evaluation ? d.download_evaluation.canDownload : d.visibility_status === 'downloadable'
  );
  const canQuickZip =
    downloadableFiles.length > 0 && payload.deliverySummary?.zipDownloadEnabled !== false;

  const handleOverviewDownloadAll = async () => {
    if (!canQuickZip) {
      setTab('deliverables');
      return;
    }
    setOverviewDownloadError(null);
    setOverviewZipBusy(true);
    try {
      const res = await downloadGuestSelectedZip(
        token,
        guestSessionToken,
        downloadableFiles.map((f) => f.id)
      );
      if (!res.ok) {
        setOverviewDownloadError(res.error || 'Could not download deliverables archive.');
      }
    } finally {
      setOverviewZipBusy(false);
    }
  };

  const safeExternalUrl =
    studio.website_url &&
    (studio.website_url.startsWith('https://') || studio.website_url.startsWith('http://'))
      ? studio.website_url
      : null;
  const progress = computeProjectProgress(project.status);

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/78 dark:bg-[#16181C]/78 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/guest')}
              className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Guest Hub</span>
            </button>
            <span className="text-[#E7E5DF] dark:text-white/20">/</span>
            <span className="text-[1rem] font-semibold leading-[1.35] truncate">{studio.name}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {payload.expiresAt && (
              <span className="hidden sm:inline text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                Link expires {formatDateShort(payload.expiresAt)}
              </span>
            )}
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

        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 flex items-center gap-1.5 overflow-x-auto border-t border-[#E7E5DF]/80 dark:border-white/10">
          {[
            { id: 'overview', label: 'Overview', icon: Layers },
            { id: 'presentation', label: 'Presentation', icon: Globe },
            {
              id: 'deliverables',
              label: `Deliverables (${deliverables.length})`,
              icon: FileCheck2,
            },
            { id: 'info', label: 'Project Information', icon: Info },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as GuestTab)}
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
              title="Standard Guest Overview"
              description="A custom presentation website is not published on this project. View deliverables and project information using the tabs above."
            />
          </main>
        )
      ) : (
        <main className="mx-auto max-w-[1440px] p-5 sm:p-8 space-y-8">
          {tab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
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

              <div className="lg:col-span-5 creovio-glass rounded-2xl p-7 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      {studio.name}
                    </span>
                    <StatusIndicator
                      label={getStatusLabel(project.status)}
                      tone={getStatusTone(project.status)}
                      icon={getStatusIcon(project.status)}
                    />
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
                  <div className="space-y-1.5 pt-3 border-t border-[#E7E5DF]/70 dark:border-white/10">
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
                  {overviewDownloadError && (
                    <NotificationBanner
                      tone="error"
                      message={overviewDownloadError}
                      onDismiss={() => setOverviewDownloadError(null)}
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-2.5">
                    {canQuickZip && (
                      <Button
                        onClick={() => void handleOverviewDownloadAll()}
                        disabled={overviewZipBusy}
                        icon={<Archive className="w-4 h-4" />}
                      >
                        {overviewZipBusy
                          ? 'Preparing ZIP...'
                          : `Download All (${downloadableFiles.length})`}
                      </Button>
                    )}
                    {website && (
                      <Button
                        variant={canQuickZip ? 'outline' : 'primary'}
                        onClick={() => setTab('presentation')}
                      >
                        Open Presentation
                      </Button>
                    )}
                    <Button variant="outline" onClick={() => setTab('deliverables')}>
                      <Download className="w-3.5 h-3.5" />
                      <span>Deliverables ({deliverables.length})</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'deliverables' && (
            <ClientDeliverablesLibrary
              deliverables={deliverables}
              deliverySummary={payload.deliverySummary}
              onTrackPreview={(file) => {
                void trackAnalyticsEvent({
                  projectId: project.id,
                  eventType: 'file_preview_view',
                  resourceType: 'project_file',
                  resourceId: file.id,
                });
              }}
              onDownloadOriginal={async (file) => {
                const res = await getGuestDeliverableDownloadUrl(
                  token,
                  file.id,
                  guestSessionToken
                );
                if (res.error || !res.data) {
                  return { error: res.error || 'Download authorization failed.' };
                }
                return {
                  url: res.data.url,
                  originalFilename: res.data.originalFilename,
                };
              }}
              onDownloadZip={async (fileIds) => {
                return downloadGuestSelectedZip(token, guestSessionToken, fileIds);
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
                      'No scope summary published.'}
                  </p>
                </div>

                {project.client_instructions && (
                  <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                    <h2 className="text-[1rem] font-semibold leading-[1.35]">Guest Instructions</h2>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                      {project.client_instructions}
                    </p>
                  </div>
                )}

                {project.client_visible_notes && (
                  <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                    <h2 className="text-[1rem] font-semibold leading-[1.35]">
                      Notes from {studio.name}
                    </h2>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                      {project.client_visible_notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 h-fit shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                <h2 className="text-[1rem] font-semibold leading-[1.35]">Studio &amp; Timeline</h2>
                <div className="space-y-2.5">
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      Discipline
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] mt-0.5">
                      {getCategoryLabel(project.template_category)}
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
                  {studio.contact_email && (
                    <a
                      href={`mailto:${studio.contact_email}`}
                      className="flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#315BDB] dark:text-[#7D9CF4] hover:underline pt-1"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{studio.contact_email}</span>
                    </a>
                  )}
                  {studio.contact_phone && (
                    <a
                      href={`tel:${studio.contact_phone}`}
                      className="flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#315BDB] dark:text-[#7D9CF4] hover:underline tabular-nums"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{studio.contact_phone}</span>
                    </a>
                  )}
                  {safeExternalUrl && (
                    <a
                      href={safeExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span className="truncate">{safeExternalUrl}</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
