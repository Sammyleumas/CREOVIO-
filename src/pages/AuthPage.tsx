import { useState, type FormEvent } from 'react';
import { ArrowLeft, AlertCircle, CheckCircle2, Mail, Moon, Sun } from 'lucide-react';
import { Auth3DSculpture } from '../components/three/Auth3DSculpture';
import { BrandLogo } from '../components/common/BrandLogo';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';

interface AuthPageProps {
  onNavigate: (route: AppRoute) => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot' | 'verify';

export function AuthPage({ onNavigate }: AuthPageProps) {
  const {
    configStatus,
    theme,
    toggleTheme,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [needsConfirmationHint, setNeedsConfirmationHint] = useState(false);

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
        const res = await signUpWithEmail(fullName, email, password);
        if (res.error) {
          setErrorMsg(res.error);
        } else if (res.needsEmailVerification) {
          setMode('verify');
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
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication request failed. Please try again.');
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
    setBusy(true);
    try {
      const res = await resendVerificationEmail(email);
      if (res.error) setErrorMsg(res.error);
      else setInfoMsg('A fresh verification link was sent to your inbox.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* Left 3D Sculpture Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#171918] text-[#F7F7F4] p-10 border-r border-white/10 relative overflow-hidden">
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
            className="inline-flex items-center gap-1.5 text-xs text-[#DCDDDA] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
        </div>

        <div className="relative z-10 flex-1 my-6">
          <Auth3DSculpture />
        </div>

        <div className="relative z-10 space-y-2 border-t border-white/10 pt-6">
          <p className="font-display text-lg font-semibold text-[#F7F7F4]">
            Zero-loss studio delivery
          </p>
          <p className="text-xs text-[#9CA19C] leading-relaxed max-w-sm">
            Present work through bespoke project websites, verify approvals, and release original
            masters safely.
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
                className="inline-flex items-center gap-1 text-xs text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925] px-3 py-1.5 text-xs font-medium text-[#171918] dark:text-[#F7F7F4] hover:opacity-90 transition-opacity"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>

          {mode === 'verify' ? (
            <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-5">
              <div className="w-11 h-11 rounded-xl bg-[#171918] dark:bg-[#252925] text-[#B7D96C] flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-[#171918] dark:text-[#F7F7F4]">
                  Check your email inbox
                </h1>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                  We sent a verification link to{' '}
                  <strong className="text-[#171918] dark:text-[#F7F7F4]">{email}</strong>. Confirm
                  your address to activate your studio workspace.
                </p>
              </div>
              {errorMsg && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                  {infoMsg}
                </div>
              )}
              <div className="flex flex-col gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResendVerification}
                  className="w-full rounded-lg bg-[#171918] dark:bg-[#B7D96C] py-2.5 px-4 text-sm font-semibold text-[#F7F7F4] dark:text-[#171918] hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? 'Sending...' : 'Resend Verification Email'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 py-2.5 px-4 text-sm font-medium text-[#171918] dark:text-[#F7F7F4] hover:bg-[#F7F7F4] dark:hover:bg-white/5"
                >
                  Return to Sign In
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 space-y-6">
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]">
                  {mode === 'signin'
                    ? 'Welcome back'
                    : mode === 'signup'
                      ? 'Create your studio account'
                      : 'Reset your password'}
                </h1>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                  {mode === 'signin'
                    ? 'Sign in to access your projects, uploads, and client deliveries.'
                    : mode === 'signup'
                      ? 'Start presenting creative deliverables with zero-loss storage.'
                      : 'Enter your account email and we will send a secure reset link.'}
                </p>
              </div>

              {mode !== 'forgot' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] py-2.5 px-4 text-sm font-medium text-[#171918] dark:text-[#F7F7F4] hover:bg-[#ECECE7] dark:hover:bg-[#252925] transition-colors disabled:opacity-50"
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
                    <div className="flex-grow border-t border-[#DCDDDA] dark:border-white/10" />
                    <span className="mx-3 text-xs text-[#6C706C] dark:text-[#9CA19C]">
                      or with email
                    </span>
                    <div className="flex-grow border-t border-[#DCDDDA] dark:border-white/10" />
                  </div>
                </>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  {needsConfirmationHint && email.trim() && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleResendVerification}
                      className="inline-flex items-center font-semibold underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                    >
                      Resend verification email to {email.trim()}
                    </button>
                  )}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-[#171918] dark:text-[#F7F7F4]"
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
                      className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm text-[#171918] dark:text-[#F7F7F4] focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-[#171918] dark:text-[#F7F7F4]"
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
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm text-[#171918] dark:text-[#F7F7F4] focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-[#171918] dark:text-[#F7F7F4]"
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
                          className="text-xs text-[#4F544F] dark:text-[#B8BCB8] hover:text-[#171918] dark:hover:text-white underline underline-offset-2"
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
                      className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm text-[#171918] dark:text-[#F7F7F4] focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#B7D96C] py-3 px-4 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors disabled:opacity-50"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                </button>
              </form>

              <div className="pt-3 border-t border-[#DCDDDA] dark:border-white/10 space-y-3 text-center text-xs text-[#4F544F] dark:text-[#B8BCB8]">
                <div>
                  {mode === 'signin' ? (
                    <>
                      New to CREOVIO?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setErrorMsg(null);
                          setInfoMsg(null);
                        }}
                        className="font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
                      >
                        Create an account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signin');
                          setErrorMsg(null);
                          setInfoMsg(null);
                        }}
                        className="font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('/guest')}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] py-2.5 px-4 text-xs font-semibold text-[#171918] dark:text-[#F7F7F4] hover:bg-[#ECECE7] dark:hover:bg-[#252925] transition-colors"
                >
                  Continue as Guest (No Sign-In Required)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
