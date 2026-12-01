import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Mail,
  Moon,
  Sun,
} from 'lucide-react';
import { Auth3DSculpture } from '../components/three/Auth3DSculpture';
import { BrandLogo } from '../components/common/BrandLogo';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';

interface AuthPageProps {
  onNavigate: (route: AppRoute) => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot' | 'verify' | 'reset';

function readInitialAuthState(): {
  mode: AuthMode;
  redirectTarget: AppRoute | null;
  initialEmail: string;
  initialError: string | null;
  initialConfirmationHint: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      mode: 'signin',
      redirectTarget: null,
      initialEmail: '',
      initialError: null,
      initialConfirmationHint: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const modeParam = params.get('mode');
  const redirectParam = params.get('redirect');
  const emailParam = params.get('email') || '';

  const errorCode = hashParams.get('error_code') || params.get('error_code');
  const errorDesc = hashParams.get('error_description') || params.get('error_description');

  let initialError: string | null = null;
  let initialConfirmationHint = false;
  if (errorCode === 'otp_expired') {
    initialError =
      'Your email verification link expired or was already used. Enter your email below and resend a fresh verification link.';
    initialConfirmationHint = true;
  } else if (errorDesc) {
    initialError = errorDesc.replace(/\+/g, ' ');
    initialConfirmationHint =
      initialError.toLowerCase().includes('confirm') ||
      initialError.toLowerCase().includes('email');
  }

  let mode: AuthMode = 'signin';
  if (modeParam === 'reset') mode = 'reset';
  else if (modeParam === 'signup') mode = 'signup';
  else if (modeParam === 'forgot') mode = 'forgot';
  else if (modeParam === 'verify') mode = 'verify';

  const redirectTarget =
    redirectParam &&
    (redirectParam.startsWith('/invite/') ||
      redirectParam.startsWith('/team-invite/') ||
      redirectParam.startsWith('/client') ||
      redirectParam.startsWith('/workspace'))
      ? (redirectParam as AppRoute)
      : null;

  return {
    mode,
    redirectTarget,
    initialEmail: emailParam,
    initialError,
    initialConfirmationHint,
  };
}

export function AuthPage({ onNavigate }: AuthPageProps) {
  const {
    theme,
    toggleTheme,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    updatePassword,
    resendVerificationEmail,
  } = useAuth();

  const initial = readInitialAuthState();
  const [mode, setMode] = useState<AuthMode>(initial.mode);
  const [redirectTarget] = useState<AppRoute | null>(initial.redirectTarget);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(initial.initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initial.initialError);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [needsConfirmationHint, setNeedsConfirmationHint] = useState(
    initial.initialConfirmationHint
  );
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash.includes('error') || window.location.search.includes('error_')) {
      const params = new URLSearchParams(window.location.search);
      params.delete('error');
      params.delete('error_code');
      params.delete('error_description');
      const remaining = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${remaining ? `?${remaining}` : ''}`
      );
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setNeedsConfirmationHint(false);
    setBusy(true);

    try {
      if (mode === 'signin') {
        const res = await signInWithEmail(email, password);
        if (res.error) {
          setErrorMsg(res.error);
          if (res.error.toLowerCase().includes('confirm')) {
            setNeedsConfirmationHint(true);
          }
        } else if (redirectTarget) {
          onNavigate(redirectTarget);
        } else {
          onNavigate('/workspace');
        }
      } else if (mode === 'signup') {
        if (fullName.trim().length < 2) {
          setErrorMsg('Please enter your full name.');
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          return;
        }
        const res = await signUpWithEmail(fullName, email, password, 'creator');
        if (res.error) {
          setErrorMsg(res.error);
          if (res.existingAccount) {
            setNeedsConfirmationHint(true);
          }
        } else if (res.needsEmailVerification) {
          if (res.info) setInfoMsg(res.info);
          setResendCooldown(60);
          setMode('verify');
        } else if (redirectTarget) {
          onNavigate(redirectTarget);
        } else {
          onNavigate('/onboarding');
        }
      } else if (mode === 'forgot') {
        const res = await sendPasswordReset(email);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setInfoMsg('Password reset instructions have been sent to your email.');
        }
      } else if (mode === 'reset') {
        if (password.length < 6) {
          setErrorMsg('New password must be at least 6 characters.');
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          return;
        }
        const res = await updatePassword(password);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setInfoMsg('Password updated successfully. You can now continue into your account.');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Authentication request failed. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) setErrorMsg(res.error);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your account email address first.');
      return;
    }
    setBusy(true);
    try {
      const res = await resendVerificationEmail(email, 'creator');
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setInfoMsg(
          `A fresh verification link was requested for ${email.trim()}. Check Inbox and Spam/Promotions.`
        );
        setResendCooldown(60);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* Left 3D Sculpture Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#24262B] text-[#F6F3ED] p-10 border-r border-white/10 relative overflow-hidden">
        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="CREOVIO Home"
            className="inline-flex items-center"
          >
            <BrandLogo size="md" surface="dark" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#C5C8CE] hover:text-white studio-transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
        </div>

        <div className="relative z-10 flex-1 my-6">
          <Auth3DSculpture />
        </div>

        <div className="relative z-10 space-y-2 border-t border-white/10 pt-6">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#F6F3ED]">
            Create boldly. Collaborate clearly. Deliver exceptionally.
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE] max-w-sm">
            Creators manage bespoke project websites and original storage vaults. Clients view and
            download shared work directly via their studio link—no sign-in required.
          </p>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-7 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-20">
        <div className="mx-auto w-full max-w-md space-y-8">
          <div className="flex items-center justify-between">
            <div className="flex lg:hidden items-center gap-4">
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
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="ml-auto inline-flex items-center gap-1.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB]/50 studio-transition"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>

          {mode === 'verify' ? (
            <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
              <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div className="space-y-2">
                <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
                  Check your email inbox
                </h1>
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                  We requested a verification link for{' '}
                  <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    {email || 'your email address'}
                  </strong>
                  . Confirm your address to activate your studio workspace.
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="verify-email"
                  className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
                >
                  Verification Email Address
                </label>
                <input
                  id="verify-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="studio@example.com"
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                />
              </div>
              {errorMsg && (
                <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5]">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="rounded-xl border border-[#657F70]/35 bg-[#657F70]/12 dark:bg-[#657F70]/25 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#CBE0D3]">
                  {infoMsg}
                </div>
              )}
              <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-3.5 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] space-y-1">
                <p className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  Did not receive the email?
                </p>
                <p>
                  Check Spam or Promotions. If using Supabase&apos;s default email sender, delivery
                  is limited to 2 emails/hour unless Custom SMTP (such as Resend) and your app
                  Redirect URLs are configured in Supabase Auth Settings.
                </p>
              </div>
              <div className="flex flex-col gap-3 pt-1">
                <button
                  type="button"
                  disabled={busy || resendCooldown > 0}
                  onClick={handleResendVerification}
                  className="w-full rounded-[10px] bg-[#315BDB] py-2.5 px-4 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition disabled:opacity-50"
                >
                  {busy
                    ? 'Sending...'
                    : resendCooldown > 0
                      ? `Resend Verification Email (${resendCooldown}s)`
                      : 'Resend Verification Email'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setMode('signin');
                  }}
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 py-2.5 px-4 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5 studio-transition"
                >
                  Return to Sign In
                </button>
              </div>
            </div>
          ) : mode === 'reset' ? (
            <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
              <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                  Set a new password
                </h1>
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                  Choose a password of at least 6 characters for your CREOVIO account.
                </p>
              </div>
              {errorMsg && (
                <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {infoMsg && (
                <div className="rounded-xl border border-[#657F70]/35 bg-[#657F70]/12 dark:bg-[#657F70]/25 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#CBE0D3] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reset-password" className="block text-[0.75rem] font-medium leading-[1.35]">
                    New Password
                  </label>
                  <input
                    id="reset-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters or digits"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="reset-password-confirm" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Confirm New Password
                  </label>
                  <input
                    id="reset-password-confirm"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-[10px] bg-[#315BDB] py-3 px-4 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition disabled:opacity-50"
                >
                  {busy ? 'Updating...' : 'Update Password'}
                </button>
              </form>
              <button
                type="button"
                onClick={() => onNavigate('/workspace')}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 py-2.5 px-4 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#F6F3ED] dark:hover:bg-white/5"
              >
                Continue to Workspace
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
              <div className="space-y-1.5">
                <p className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF]">
                  Creator Studio Account
                </p>
                <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
                  {mode === 'signin'
                    ? 'Welcome back'
                    : mode === 'signup'
                      ? 'Create your studio account'
                      : 'Reset your password'}
                </h1>
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                  {mode === 'signin'
                    ? 'Sign in to access your projects, uploads, and client deliveries.'
                    : mode === 'signup'
                      ? 'Start presenting creative deliverables with zero-loss storage. Only creators need an account.'
                      : 'Enter your account email and we will send a secure reset link.'}
                </p>
              </div>

              {mode !== 'forgot' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className="w-full flex items-center justify-center gap-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] py-2.5 px-4 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#DCE5F8]/45 dark:hover:bg-[#24262B] studio-transition disabled:opacity-50"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[#E7E5DF] dark:border-white/10" />
                    <span className="mx-3 text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                      or with email
                    </span>
                    <div className="flex-grow border-t border-[#E7E5DF] dark:border-white/10" />
                  </div>
                </>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5] space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  {needsConfirmationHint && email.trim() && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleResendVerification}
                      className="inline-flex items-center text-[0.875rem] font-semibold leading-[1.2] underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                    >
                      Resend verification email to {email.trim()}
                    </button>
                  )}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-xl border border-[#657F70]/35 bg-[#657F70]/12 dark:bg-[#657F70]/25 p-3 text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#CBE0D3] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-fullname"
                      className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="David Osei"
                      className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@example.com"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
                      >
                        Password
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setErrorMsg(null);
                            setInfoMsg(null);
                          }}
                          className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#315BDB] dark:hover:text-white underline underline-offset-2"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters or digits"
                      className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-[10px] bg-[#315BDB] py-3 px-4 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition disabled:opacity-50"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Studio Account'
                        : 'Send Reset Link'}
                </button>
              </form>

              <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 space-y-3 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                <div>
                  {mode === 'signin' ? (
                    <>
                      New creator on CREOVIO?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setErrorMsg(null);
                          setInfoMsg(null);
                        }}
                        className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
                      >
                        Create a studio account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have a creator account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signin');
                          setErrorMsg(null);
                          setInfoMsg(null);
                        }}
                        className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  <p className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                    Are you a client checking your work? Clients do not need an account.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/guest')}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] py-2.5 px-4 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#DCE5F8]/50 dark:hover:bg-[#24262B] studio-transition"
                  >
                    Open Client Project Link (No Sign-In Required)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
