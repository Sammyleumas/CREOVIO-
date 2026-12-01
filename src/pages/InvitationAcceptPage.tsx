import { useEffect, useState, type FormEvent } from 'react';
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
  acceptInvitationToken,
  declineInvitationToken,
  inspectInvitationToken,
  openInvitationAsGuest,
} from '../lib/clientPortalApi';
import { formatDateShort, getCategoryLabel } from '../components/workspace/helpers';
import { Button, FormField, Input, NotificationBanner } from '../components/ui';

interface InvitationAcceptPageProps {
  token: string;
  onNavigate: (route: AppRoute) => void;
}

export function InvitationAcceptPage({ token, onNavigate }: InvitationAcceptPageProps) {
  const {
    user,
    session,
    theme,
    toggleTheme,
    signInWithEmail,
    signUpWithEmail,
    signOut,
    refreshWorkspace,
  } = useAuth();

  const [payload, setPayload] = useState<InvitationInspectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [authTab, setAuthTab] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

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
      if (res.data.invitation) {
        setEmail(res.data.invitation.recipient_email);
        setFullName(res.data.invitation.recipient_name || '');
      }
    });
    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!session?.access_token) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await acceptInvitationToken(session.access_token, token);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not accept invitation.');
        return;
      }
      await refreshWorkspace();
      onNavigate(`/client/projects/${res.data.projectId}` as AppRoute);
    } finally {
      setBusy(false);
    }
  };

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
        setErrorMsg(res.error || 'Could not open project directly.');
        return;
      }
      onNavigate(`/guest/${res.data.guestToken}` as AppRoute);
    } finally {
      setBusy(false);
    }
  };

  const handleInlineAuth = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (authTab === 'signin') {
        const res = await signInWithEmail(email, password);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setInfoMsg('Signed in. Click "Accept & Open Project" below to continue.');
      } else {
        if (fullName.trim().length < 2) {
          setErrorMsg('Please enter your full name.');
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          return;
        }
        const res = await signUpWithEmail(fullName, email, password, 'client');
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        if (res.needsEmailVerification) {
          setInfoMsg(
            'Account created. Please confirm your email verification link, then return to this invitation URL to accept access.'
          );
          return;
        }
        setInfoMsg('Client account ready. Click "Accept & Open Project" below to continue.');
      }
    } finally {
      setBusy(false);
    }
  };

  const inv = payload?.invitation;
  const emailMismatch =
    Boolean(user && inv) &&
    user!.email?.toLowerCase() !== inv!.recipient_email.toLowerCase();

  return (
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition flex flex-col">
      <header className="border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8 h-[64px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="CREOVIO Home"
            className="inline-flex items-center"
          >
            <BrandLogo size="sm" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-5 sm:p-8">
        {loading ? (
          <div className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#9397A1]">
            Verifying project invitation...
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
            <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.015em] capitalize">
              Invitation {payload?.status || 'Unavailable'}
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              {payload?.status === 'accepted'
                ? 'This single-use invitation has already been accepted. Open your Client Portal to view your project.'
                : payload?.status === 'expired'
                  ? 'This invitation link has expired. Ask the studio to resend a fresh invitation.'
                  : payload?.status === 'revoked'
                    ? 'The studio has revoked this invitation link.'
                    : payload?.error || 'This invitation link is invalid or could not be verified.'}
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              {user && (
                <Button onClick={() => onNavigate('/client')} className="w-full">
                  Go to Client Portal
                </Button>
              )}
              <Button variant="outline" onClick={() => onNavigate('/')} className="w-full">
                Return to Home
              </Button>
            </div>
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
                    Invitation from{' '}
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
                  Invited email:{' '}
                  <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    {inv.recipient_email}
                  </strong>{' '}
                  &middot; Expires {formatDateShort(inv.expires_at)}
                </div>
              </div>

              {errorMsg && <NotificationBanner tone="error" message={errorMsg} />}

              {infoMsg && <NotificationBanner tone="success" message={infoMsg} />}

              {user ? (
                <div className="space-y-4 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                  {emailMismatch ? (
                    <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 p-4 text-[0.8125rem] font-normal leading-[1.5] space-y-3">
                      <p>
                        You are signed in as <strong className="font-semibold">{user.email}</strong>, whereas this invitation was issued to{' '}
                        <strong className="font-semibold">{inv.recipient_email}</strong>.
                      </p>
                      <Button size="sm" variant="secondary" onClick={() => void signOut()}>
                        Sign Out &amp; Switch Account
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button disabled={busy} onClick={() => void handleAccept()}>
                        <ShieldCheck className="w-4 h-4" />
                        <span>{busy ? 'Accepting...' : 'Accept & Open Project'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Button>
                      <Button variant="outline" disabled={busy} onClick={() => void handleDecline()}>
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4 pt-4 border-t border-[#E7E5DF] dark:border-white/10">
                  <div className="rounded-xl border border-[#B8CAEE] dark:border-[#315BDB]/40 bg-[#DCE5F8]/35 dark:bg-[#315BDB]/15 p-4 space-y-3">
                    <div className="space-y-1">
                      <p className="text-[0.875rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
                        No account or sign-in required
                      </p>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                        Open your project presentation and authorized deliverables directly as a
                        client without creating an account.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button disabled={busy} onClick={() => void handleOpenWithoutSignIn()}>
                        <ShieldCheck className="w-4 h-4" />
                        <span>{busy ? 'Opening...' : 'View Project Now (No Sign-In)'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleDecline()}
                      >
                        Decline Invitation
                      </Button>
                    </div>
                  </div>

                  {inv.invitation_type === 'authenticated' && (
                    <details className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/60 dark:bg-[#16181C]/60 p-4">
                      <summary className="cursor-pointer text-[0.8125rem] font-semibold text-[#5B5F68] dark:text-[#C5C8CE]">
                        Optional: Sign in with an existing account ({authTab === 'signin' ? 'Sign In' : 'Register'})
                      </summary>
                      <div className="space-y-3 pt-4">
                        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-1">
                          <button
                            type="button"
                            onClick={() => setAuthTab('signin')}
                            className={`rounded-lg py-2 text-[0.875rem] font-semibold leading-[1.2] studio-transition ${
                              authTab === 'signin'
                                ? 'bg-[#315BDB] text-white'
                                : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                            }`}
                          >
                            Sign In
                          </button>
                          <button
                            type="button"
                            onClick={() => setAuthTab('signup')}
                            className={`rounded-lg py-2 text-[0.875rem] font-semibold leading-[1.2] studio-transition ${
                              authTab === 'signup'
                                ? 'bg-[#315BDB] text-white'
                                : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                            }`}
                          >
                            Register
                          </button>
                        </div>

                        <form onSubmit={handleInlineAuth} className="space-y-3">
                          {authTab === 'signup' && (
                            <FormField label="Your Full Name" htmlFor="inv-name" required>
                              <Input
                                id="inv-name"
                                type="text"
                                required
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder="Ama Mensah"
                              />
                            </FormField>
                          )}
                          <FormField label="Invited Email Address" htmlFor="inv-email" required>
                            <Input
                              id="inv-email"
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                            />
                          </FormField>
                          <FormField label="Password" htmlFor="inv-pw" required>
                            <Input
                              id="inv-pw"
                              type="password"
                              required
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Minimum 6 characters"
                            />
                          </FormField>
                          <Button type="submit" disabled={busy}>
                            {busy
                              ? 'Please wait...'
                              : authTab === 'signup'
                                ? 'Register & Continue'
                                : 'Sign In & Continue'}
                          </Button>
                        </form>
                      </div>
                    </details>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
