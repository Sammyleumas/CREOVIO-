import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Moon, Sun, Users } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import type { AppRoute } from '../components/layout/Navbar';
import { useAuth } from '../context/AuthContext';
import { acceptTeamInvite, fetchPublicTeamInvite } from '../lib/phase8Api';
import type { PublicTeamInvitePayload } from '../types/phase8';
import { Button, LoadingSkeleton, NotificationBanner } from '../components/ui';
import { formatDateShort } from '../components/workspace/helpers';

interface TeamInviteAcceptPageProps {
  token: string;
  onNavigate: (route: AppRoute) => void;
}

export function TeamInviteAcceptPage({ token, onNavigate }: TeamInviteAcceptPageProps) {
  const { user, session, theme, toggleTheme, refreshWorkspace } = useAuth();
  const [payload, setPayload] = useState<PublicTeamInvitePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedRole, setAcceptedRole] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetchPublicTeamInvite(token);
      if (!mounted) return;
      setLoading(false);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'This team invitation link is unavailable.');
        return;
      }
      setPayload(res.data);
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!session?.access_token) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await acceptTeamInvite(session.access_token, token);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not accept team invitation.');
        return;
      }
      setAcceptedRole(res.data.role);
      await refreshWorkspace();
      onNavigate('/workspace');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      <header className="border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur">
        <div className="mx-auto max-w-[1080px] px-6 h-[68px] flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center"
            aria-label="CREOVIO Home"
          >
            <BrandLogo size="sm" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-6 py-14">
        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : !payload ? (
          <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#D77B60]/15 text-[#9A4229] dark:text-[#FAD2C5] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-[1.5rem] font-semibold leading-[1.2]">
              Invitation Unavailable
            </h1>
            <p className="text-[0.9375rem] text-[#5B5F68] dark:text-[#C5C8CE]">
              {errorMsg || 'This workspace team invitation is invalid or no longer active.'}
            </p>
            <Button onClick={() => onNavigate('/')}>Return to Home</Button>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#24262B] text-[#DCE5F8] flex items-center justify-center overflow-hidden shrink-0">
                {payload.workspace?.logo_url ? (
                  <img
                    src={payload.workspace.logo_url}
                    alt={payload.workspace.studio_name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                  Workspace Team Invitation
                </div>
                <h1 className="text-[1.375rem] font-semibold leading-[1.25]">
                  {payload.workspace?.studio_name || 'Creative Studio'}
                </h1>
              </div>
            </div>

            {errorMsg && (
              <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
            )}

            {acceptedRole && (
              <NotificationBanner
                tone="success"
                message={`Joined workspace as ${acceptedRole}. Redirecting...`}
              />
            )}

            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-2 text-[0.875rem]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5B5F68] dark:text-[#9397A1]">Assigned Role</span>
                <span className="font-semibold">{payload.invitation.assigned_role_label}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5B5F68] dark:text-[#9397A1]">Invited Email</span>
                <span className="font-medium">{payload.invitation.masked_email}</span>
              </div>
              <div className="flex items-center justify-between gap-2 tabular-nums">
                <span className="text-[#5B5F68] dark:text-[#9397A1]">Assigned Projects</span>
                <span className="font-medium">{payload.invitation.assigned_project_count}</span>
              </div>
              <div className="flex items-center justify-between gap-2 tabular-nums">
                <span className="text-[#5B5F68] dark:text-[#9397A1]">Expires</span>
                <span className="font-medium">{formatDateShort(payload.invitation.expires_at)}</span>
              </div>
            </div>

            {payload.invitation.invitation_message && (
              <p className="text-[0.875rem] italic text-[#5B5F68] dark:text-[#C5C8CE] border-l-2 border-[#315BDB] pl-3">
                &ldquo;{payload.invitation.invitation_message}&rdquo;
              </p>
            )}

            {payload.invitation.status !== 'pending' ? (
              <div className="space-y-3">
                <NotificationBanner
                  tone={payload.invitation.status === 'accepted' ? 'success' : 'error'}
                  message={
                    payload.invitation.status === 'accepted'
                      ? 'This team invitation has already been accepted.'
                      : payload.invitation.status === 'expired'
                        ? 'This invitation has expired. Ask the studio owner or admin to resend a fresh link.'
                        : 'This invitation has been revoked by the studio administrator.'
                  }
                />
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => onNavigate(user ? '/workspace' : '/')}
                >
                  {user ? 'Open Workspace' : 'Return Home'}
                </Button>
              </div>
            ) : !user ? (
              <div className="space-y-3">
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                  Sign in with{' '}
                  <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    {payload.invitation.masked_email}
                  </strong>{' '}
                  to accept this workspace invitation.
                </p>
                <Button
                  className="w-full"
                  onClick={() =>
                    onNavigate(
                      `/auth?redirect=${encodeURIComponent(`/team-invite/${token}`)}&email=${encodeURIComponent(
                        payload.invitation.invited_email
                      )}` as AppRoute
                    )
                  }
                >
                  <span>Sign In to Accept Invitation</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() =>
                    onNavigate(
                      `/auth?mode=signup&redirect=${encodeURIComponent(
                        `/team-invite/${token}`
                      )}&email=${encodeURIComponent(payload.invitation.invited_email)}` as AppRoute
                    )
                  }
                >
                  Create CREOVIO Account First
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                  Signed in as{' '}
                  <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    {user.email}
                  </strong>
                  .
                </p>
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleAccept()}
                  icon={<CheckCircle2 className="w-4 h-4" />}
                >
                  {busy ? 'Joining Workspace...' : 'Accept Invitation & Open Workspace'}
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
