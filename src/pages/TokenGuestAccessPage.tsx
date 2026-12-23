import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import type { GuestAccessVerifyPayload } from '../types/clientPortal';
import {
  getGuestDeliverableDownloadUrl,
  verifyGuestAccessToken,
} from '../lib/clientPortalApi';
import { downloadGuestSelectedZip } from '../lib/deliveryApi';
import { trackAnalyticsEvent } from '../lib/phase8Api';
import { useClientProofing } from '../hooks/useClientProofing';
import { ClientDeliverablesLibrary } from '../components/client/ClientDeliverablesLibrary';
import {
  formatDateShort,
  getStatusLabel,
  getStatusTone,
} from '../components/workspace/helpers';
import {
  Button,
  FormField,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  StatusIndicator,
  getStatusIcon,
} from '../components/ui';

interface TokenGuestAccessPageProps {
  token: string;
  onNavigate?: (route: AppRoute) => void;
}

export function TokenGuestAccessPage({ token }: TokenGuestAccessPageProps) {
  const { theme, toggleTheme } = useAuth();
  const [payload, setPayload] = useState<GuestAccessVerifyPayload | null>(null);
  const [guestSessionToken, setGuestSessionToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const trackedGuestRef = useRef<string | null>(null);

  const proofing = useClientProofing({
    mode: 'guest_token',
    identifier: token,
    secret: guestSessionToken || null,
    active: payload?.status === 'ok',
  });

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
        <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-3 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <div className="w-11 h-11 rounded-xl bg-[#D77B60]/15 text-[#9A4229] dark:text-[#FAD2C5] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.015em]">
            {payload?.status === 'expired'
              ? 'Deliverables Link Expired'
              : payload?.status === 'revoked'
                ? 'Deliverables Access Revoked'
                : payload?.status === 'unpublished'
                  ? 'Project Deliverables Unavailable'
                  : 'Deliverables Link Unavailable'}
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
            {payload?.error || 'This link cannot be opened. Please ask the studio that sent it for an updated link.'}
          </p>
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
              {payload.studio?.name || 'Creative Studio'}
            </p>
            <h1 className="text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.015em]">
              Open Protected Deliverables
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Enter the access verification set by the studio to view and download this project&apos;s deliverables. No account sign-in is required.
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
            <FormField label="Project Passcode" htmlFor="guest-verify-pass" required>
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
            {busy ? 'Unlocking...' : 'View Deliverables'}
          </Button>
        </form>
      </div>
    );
  }

  const { project, studio, deliverables = [] } = payload;
  if (!project || !studio) return null;

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/78 dark:bg-[#16181C]/78 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[0.875rem] font-medium text-[#5B5F68] dark:text-[#9397A1] truncate">
              {studio.name}
            </span>
            <span aria-hidden="true" className="text-[#E7E5DF] dark:text-white/20">
              /
            </span>
            <span className="text-[1rem] font-semibold leading-[1.35] truncate">
              {project.title}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {payload.expiresAt && (
              <span className="hidden sm:inline text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                Expires {formatDateShort(payload.expiresAt)}
              </span>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition focus-visible:outline-2 focus-visible:outline-[#315BDB]"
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
                {studio.name} &middot; Project Deliverables
              </span>
              <StatusIndicator
                label={getStatusLabel(project.status)}
                tone={getStatusTone(project.status)}
                icon={getStatusIcon(project.status)}
              />
            </div>
            <h1 className="font-editorial text-[1.875rem] sm:text-[2.25rem] font-normal leading-[1.15] tracking-[-0.015em]">
              {project.title}
            </h1>
            {project.description && (
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-2xl">
                {project.description}
              </p>
            )}
            {(project.client_instructions || project.client_visible_notes) && (
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] pt-1 max-w-2xl whitespace-pre-line">
                {project.client_instructions || project.client_visible_notes}
              </p>
            )}
          </div>
        </section>

        <ClientDeliverablesLibrary
          deliverables={deliverables}
          deliverySummary={payload.deliverySummary}
          proofing={proofing}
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
      </main>
    </div>
  );
}
