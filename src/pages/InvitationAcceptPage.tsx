import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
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
} from '../lib/clientPortalApi';
import { formatDateShort, getCategoryLabel } from '../components/workspace/helpers';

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
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors flex flex-col">
      <header className="border-b border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1C1F1D]">
        <div className="mx-auto max-w-[960px] px-6 py-4 flex items-center justify-between gap-4">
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
            className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#252925]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        {loading ? (
          <div className="text-sm text-[#6C706C] dark:text-[#9CA19C]">
            Verifying project invitation...
          </div>
        ) : !payload || payload.status !== 'pending' || !inv ? (
          <div className="max-w-md w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-4 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#171918] dark:bg-[#252925] text-[#B7D96C] flex items-center justify-center mx-auto">
              {payload?.status === 'accepted' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <XCircle className="w-5 h-5" />
              )}
            </div>
            <h1 className="font-display text-xl font-bold capitalize">
              Invitation {payload?.status || 'Unavailable'}
            </h1>
            <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
              {payload?.status === 'accepted'
                ? 'This single-use invitation has already been accepted. Open your Client Portal to view your project.'
                : payload?.status === 'expired'
                  ? 'This invitation link has expired. Ask the studio to resend a fresh invitation.'
                  : payload?.status === 'revoked'
                    ? 'The studio has revoked this invitation link.'
                    : payload?.error || 'This invitation link is invalid or could not be verified.'}
            </p>
            <div className="flex flex-col gap-2 pt-2">
              {user && (
                <button
                  type="button"
                  onClick={() => onNavigate('/client')}
                  className="w-full rounded-lg bg-[#B7D96C] py-2.5 px-4 text-xs font-semibold text-[#171918]"
                >
                  Go to Client Portal
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 py-2.5 px-4 text-xs font-semibold"
              >
                Return to Home
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-xl w-full rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden">
            {inv.cover_image_url && (
              <div className="h-44 bg-[#171918] overflow-hidden">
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
                <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#567617] dark:text-[#B7D96C]" />
                  <span>
                    Invitation from <strong className="text-[#171918] dark:text-[#F7F7F4]">{inv.studio_name}</strong> &middot;{' '}
                    {getCategoryLabel(inv.template_category)}
                  </span>
                </div>
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  {inv.project_title}
                </h1>
                {inv.project_description && (
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                    {inv.project_description}
                  </p>
                )}
                {inv.message && (
                  <blockquote className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-4 text-xs text-[#4F544F] dark:text-[#DCDDDA] italic">
                    &ldquo;{inv.message}&rdquo;
                  </blockquote>
                )}
                <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                  Invited email: <strong className="text-[#171918] dark:text-[#F7F7F4]">{inv.recipient_email}</strong> &middot; Expires {formatDateShort(inv.expires_at)}
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {user ? (
                <div className="space-y-4 pt-2 border-t border-[#DCDDDA] dark:border-white/10">
                  {emailMismatch ? (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs space-y-2.5">
                      <p>
                        You are signed in as <strong>{user.email}</strong>, whereas this invitation was issued to <strong>{inv.recipient_email}</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={() => void signOut()}
                        className="rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#F7F7F4] dark:text-[#171918]"
                      >
                        Sign Out &amp; Switch Account
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAccept()}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-5 py-2.5 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{busy ? 'Accepting...' : 'Accept & Open Project'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecline()}
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4 pt-4 border-t border-[#DCDDDA] dark:border-white/10">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-1">
                    <button
                      type="button"
                      onClick={() => setAuthTab('signup')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                        authTab === 'signup'
                          ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                          : 'text-[#4F544F] dark:text-[#B8BCB8]'
                      }`}
                    >
                      Create Client Account
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthTab('signin')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                        authTab === 'signin'
                          ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                          : 'text-[#4F544F] dark:text-[#B8BCB8]'
                      }`}
                    >
                      Sign In
                    </button>
                  </div>

                  <form onSubmit={handleInlineAuth} className="space-y-3">
                    {authTab === 'signup' && (
                      <div className="space-y-1">
                        <label htmlFor="inv-name" className="block text-xs font-medium">
                          Your Full Name
                        </label>
                        <input
                          id="inv-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Ama Mensah"
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-sm focus:outline-none"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label htmlFor="inv-email" className="block text-xs font-medium">
                        Invited Email Address
                      </label>
                      <input
                        id="inv-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-sm focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="inv-pw" className="block text-xs font-medium">
                        Password
                      </label>
                      <input
                        id="inv-pw"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-sm focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#B7D96C] px-5 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                      >
                        {busy
                          ? 'Please wait...'
                          : authTab === 'signup'
                            ? 'Register & Continue'
                            : 'Sign In & Continue'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecline()}
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2.5 text-xs font-medium"
                      >
                        Decline Invitation
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
