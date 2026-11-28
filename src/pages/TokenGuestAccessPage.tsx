import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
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
import { ProjectWebsiteRenderer } from '../components/websites/ProjectWebsiteRenderer';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
import {
  formatDateShort,
  getCategoryLabel,
  getStatusDotColor,
  getStatusLabel,
} from '../components/workspace/helpers';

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
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4]">
        <div className="text-sm text-[#6C706C] dark:text-[#9CA19C]">
          Verifying guest project link...
        </div>
      </div>
    );
  }

  if (!payload || payload.status === 'invalid' || payload.status === 'expired' || payload.status === 'revoked' || payload.status === 'unpublished') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-4 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#171918] dark:bg-[#252925] text-[#B7D96C] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="font-display text-xl font-bold">
            {payload?.status === 'expired'
              ? 'Guest Link Expired'
              : payload?.status === 'revoked'
                ? 'Guest Access Revoked'
                : payload?.status === 'unpublished'
                  ? 'Project Currently Unpublished'
                  : 'Guest Link Unavailable'}
          </h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
            {payload?.error || 'This tokenized guest link cannot be opened.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/guest')}
            className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-sm font-semibold text-[#171918]"
          >
            Back to Guest Access Hub
          </button>
        </div>
      </div>
    );
  }

  if (payload.status === 'requires_auth_factors') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] p-6">
        <form
          onSubmit={handleFactorSubmit}
          className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#171918] text-[#B7D96C] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              {payload.studio?.name || 'Creative Studio'} &middot; {payload.label || 'Guest Access'}
            </p>
            <h1 className="font-display text-xl font-bold">Verify Guest Access</h1>
            <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
              Complete the verification below to view this protected project presentation.
            </p>
          </div>

          {payload.error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{payload.error}</span>
            </div>
          )}

          {payload.requiresEmailVerification && (
            <div className="space-y-1.5">
              <label htmlFor="guest-verify-email" className="block text-xs font-medium">
                Authorized Email Address{' '}
                {payload.guestEmailHint ? `(${payload.guestEmailHint})` : ''}
              </label>
              <input
                id="guest-verify-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>
          )}

          {payload.requiresPassword && (
            <div className="space-y-1.5">
              <label htmlFor="guest-verify-pass" className="block text-xs font-medium">
                Guest Access Passcode
              </label>
              <input
                id="guest-verify-pass"
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter passcode"
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#B7D96C] py-2.5 px-4 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
          >
            {busy ? 'Verifying...' : 'Unlock Project Presentation'}
          </button>
        </form>
      </div>
    );
  }

  const { project, studio, website, deliverables = [] } = payload;
  if (!project || !studio) return null;

  const safeExternalUrl =
    studio.website_url &&
    (studio.website_url.startsWith('https://') || studio.website_url.startsWith('http://'))
      ? studio.website_url
      : null;

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      <header className="sticky top-0 z-30 border-b border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4]/95 dark:bg-[#171918]/95">
        <div className="mx-auto max-w-[1320px] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/guest')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Guest Hub</span>
            </button>
            <span className="text-[#DCDDDA] dark:text-white/20">/</span>
            <span className="font-display font-bold text-sm truncate">{studio.name}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {payload.expiresAt && (
              <span className="hidden sm:inline text-xs text-[#6C706C] dark:text-[#9CA19C]">
                Link expires {formatDateShort(payload.expiresAt)}
              </span>
            )}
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

        <div className="mx-auto max-w-[1320px] px-6 flex items-center gap-2 overflow-x-auto border-t border-[#DCDDDA]/60 dark:border-white/5">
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
              <h2 className="font-display text-xl font-bold">Standard Guest Overview</h2>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                A custom template website is not published on this project. View deliverables and
                information using the tabs above.
              </p>
            </div>
          </main>
        )
      ) : (
        <main className="mx-auto max-w-[1320px] px-6 py-10 space-y-8">
          {tab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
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
                  <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-2">
                    <span>{studio.name}</span>
                    <span>&middot;</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${getStatusDotColor(project.status)}`} />
                      <span>{getStatusLabel(project.status)}</span>
                    </span>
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
                      View Deliverables ({deliverables.length})
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'deliverables' && (
            <ClientDeliverablesLibrary
              deliverables={deliverables}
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
                      'No scope summary published.'}
                  </p>
                </div>

                {project.client_instructions && (
                  <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                    <h2 className="font-display text-base font-bold">Guest Instructions</h2>
                    <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                      {project.client_instructions}
                    </p>
                  </div>
                )}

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
                <h2 className="font-display text-base font-bold">Studio &amp; Timeline</h2>
                <div className="space-y-2.5">
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Discipline</div>
                    <div className="font-semibold mt-0.5">
                      {getCategoryLabel(project.template_category)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Delivery Target</span>
                    </div>
                    <div className="font-semibold mt-0.5">{formatDateShort(project.deadline)}</div>
                  </div>
                  {studio.contact_email && (
                    <a
                      href={`mailto:${studio.contact_email}`}
                      className="flex items-center gap-1.5 font-medium hover:underline pt-1"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{studio.contact_email}</span>
                    </a>
                  )}
                  {studio.contact_phone && (
                    <a
                      href={`tel:${studio.contact_phone}`}
                      className="flex items-center gap-1.5 font-medium hover:underline"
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
                      className="flex items-center gap-1.5 font-medium hover:underline"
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
