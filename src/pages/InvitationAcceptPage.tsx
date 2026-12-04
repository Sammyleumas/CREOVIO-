import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/BrandLogo';
import type { AppRoute } from '../components/layout/Navbar';
import type { InvitationInspectionPayload } from '../types/clientPortal';
import {
  declineInvitationToken,
  inspectInvitationToken,
  openInvitationAsGuest,
} from '../lib/clientPortalApi';
import { formatDateShort, getCategoryLabel } from '../components/workspace/helpers';
import { Button, NotificationBanner } from '../components/ui';

interface InvitationAcceptPageProps {
  token: string;
  onNavigate: (route: AppRoute) => void;
}

export function InvitationAcceptPage({ token, onNavigate }: InvitationAcceptPageProps) {
  const { theme, toggleTheme } = useAuth();

  const [payload, setPayload] = useState<InvitationInspectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    inspectInvitationToken(token).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.data) {
        setPayload({
          status: 'invalid',
          error: res.error || 'Invitation link is invalid or unavailable.',
        });
        return;
      }
      setPayload(res.data);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const handleDecline = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await declineInvitationToken(token);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setPayload((prev) => (prev ? { ...prev, status: 'declined' } : prev));
      setInfoMsg('Invitation declined.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenWithoutSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await openInvitationAsGuest(token);
      if (res.error || !res.data?.guestToken) {
        setErrorMsg(res.error || 'Could not open deliverables directly.');
        return;
      }
      onNavigate(`/guest/${res.data.guestToken}` as AppRoute);
    } finally {
      setBusy(false);
    }
  };

  const inv = payload?.invitation;

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition flex flex-col">
      <header className="border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <div className="inline-flex items-center">
            <BrandLogo size="sm" />
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-5 sm:p-8">
        {loading ? (
          <div className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#9397A1]">
            Loading project deliverables invitation...
          </div>
        ) : !payload || payload.status !== 'pending' || !inv ? (
          <div className="max-w-md w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-4 text-center shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center mx-auto ${
                payload?.status === 'accepted'
                  ? 'bg-[#657F70]/15 text-[#2E5440] dark:text-[#A9CBB7]'
                  : 'bg-[#D77B60]/15 text-[#9A4229] dark:text-[#FAD2C5]'
              }`}
            >
              {payload?.status === 'accepted' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <XCircle className="w-5 h-5" />
              )}
            </div>
            <h1 className="text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.015em] capitalize">
              Invitation {payload?.status || 'Unavailable'}
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              {payload?.status === 'accepted'
                ? 'This invitation link has already been opened. Ask the studio for a fresh shareable link if you need access again.'
                : payload?.status === 'expired'
                  ? 'This invitation link has expired. Ask the studio to send a new link.'
                  : payload?.status === 'revoked'
                    ? 'The studio has revoked this invitation link.'
                    : payload?.error || 'This invitation link is invalid or could not be verified.'}
            </p>
          </div>
        ) : (
          <div className="max-w-xl w-full rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-hidden shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
            {inv.cover_image_url && (
              <div className="h-44 bg-[#24262B] overflow-hidden">
                <img
                  src={inv.cover_image_url}
                  alt={inv.project_title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-7 sm:p-8 space-y-6">
              <div className="space-y-2">
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <span>
                    Shared by{' '}
                    <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                      {inv.studio_name}
                    </strong>{' '}
                    &middot; {getCategoryLabel(inv.template_category)}
                  </span>
                </div>
                <h1 className="font-editorial text-[2rem] font-normal leading-[1.15] tracking-[-0.015em]">
                  {inv.project_title}
                </h1>
                {inv.project_description && (
                  <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                    {inv.project_description}
                  </p>
                )}
                {inv.message && (
                  <blockquote className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] italic">
                    &ldquo;{inv.message}&rdquo;
                  </blockquote>
                )}
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                  Prepared for{' '}
                  <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    {inv.recipient_name || inv.recipient_email}
                  </strong>{' '}
                  &middot; Expires {formatDateShort(inv.expires_at)}
                </div>
              </div>

              {errorMsg && <NotificationBanner tone="error" message={errorMsg} />}

              {infoMsg && <NotificationBanner tone="success" message={infoMsg} />}

              <div className="pt-4 border-t border-[#E7E5DF] dark:border-white/10 flex flex-wrap items-center gap-3">
                <Button
                  disabled={busy}
                  onClick={() => void handleOpenWithoutSignIn()}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{busy ? 'Opening...' : 'View Project Deliverables'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDecline()}
                >
                  Decline
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
