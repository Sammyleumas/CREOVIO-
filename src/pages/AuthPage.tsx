import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Mail, Moon, Sun } from 'lucide-react';
import posterCampaignShowcase from '../assets/images/poster_campaign_showcase_1796375888583.jpg';
import brandIdentityStationery from '../assets/images/brand_identity_stationery_1796375889886.jpg';
import {
  BackgroundCarousel,
  BackgroundCarouselControls,
  type BackgroundCarouselSlide,
} from '../components/common/BackgroundCarousel';
import { BrandLogo } from '../components/common/BrandLogo';
import {
  Button,
  NotificationBanner,
  SpotlightField,
  SpotlightFormStage,
  SpotlightInput,
  type SpotlightFormStatus,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { CREATIVE_STUDIO_TYPOGRAPHY } from '../styles/tokens';
import type { AppRoute } from '../components/layout/Navbar';

interface AuthPageProps {
  onNavigate: (route: AppRoute) => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot' | 'verify' | 'reset';

const AUTH_BACKGROUND_SLIDES: readonly BackgroundCarouselSlide[] = [
  {
    id: 'slide-photography-arch',
    src: '/assets/aistudio/49940f1070f586f072dfe219aa6953f4_b368b529.jpg',
    alt: 'Blue-hour desert moonrise framed inside canyon arch and juniper',
    label: 'Photography · Canyon Moonrise Plate',
  },
  {
    id: 'slide-graphic-posters',
    src: posterCampaignShowcase,
    alt: 'Swiss-modernist cobalt and cream exhibition posters mounted on architectural gallery wall',
    label: 'Graphic Design · Exhibition Poster Wall',
  },
  {
    id: 'slide-videography-stage',
    src: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
    alt: 'Cinema camera monitor displaying live stage screening cut',
    label: 'Videography · Cinema Screening Cut',
  },
  {
    id: 'slide-brand-identity',
    src: brandIdentityStationery,
    alt: 'Charcoal brand book, cobalt foil business cards, and brass seal on travertine stone',
    label: 'Brand Identity · Studio Stationery Suite',
  },
  {
    id: 'slide-editorial-lens',
    src: '/assets/aistudio/d22830be4d01473b3e235bb7b7e3f790_e1fb90eb.jpg',
    alt: 'Monochrome telephoto portrait capture with directional strobe lighting',
    label: 'Photography · Monochrome Editorial Lens',
  },
  {
    id: 'slide-web-showcase',
    src: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
    alt: 'Laptop presenting interactive 3D web design landing experience',
    label: 'Web Design · Interactive Showcase',
  },
];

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
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);
  const [errorTrigger, setErrorTrigger] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  const reportError = useCallback((message: string) => {
    setErrorMsg(message);
    setErrorTrigger((n) => n + 1);
  }, []);

  const switchMode = useCallback((nextMode: AuthMode) => {
    setMode(nextMode);
    setActiveFieldKey(null);
    setErrorMsg(null);
    setInfoMsg(null);
    setNeedsConfirmationHint(false);
  }, []);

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

  const isFormReady = useMemo(() => {
    const validEmail = email.trim().includes('@') && email.trim().includes('.');
    if (mode === 'signin') return validEmail && password.length >= 6;
    if (mode === 'signup') return fullName.trim().length >= 2 && validEmail && password.length >= 6;
    if (mode === 'forgot') return validEmail;
    if (mode === 'reset') return password.length >= 6 && confirmPassword === password;
    if (mode === 'verify') return validEmail && resendCooldown === 0;
    return false;
  }, [confirmPassword, email, fullName, mode, password, resendCooldown]);

  const formStatus: SpotlightFormStatus = useMemo(() => {
    if (busy) return 'submitting';
    if (errorMsg) return 'error';
    if (infoMsg) return 'success';
    if (activeFieldKey) return 'focused';
    return 'idle';
  }, [activeFieldKey, busy, errorMsg, infoMsg]);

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
          reportError(res.error);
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
          reportError('Please enter your full name.');
          return;
        }
        if (password.length < 6) {
          reportError('Password must be at least 6 characters.');
          return;
        }
        const res = await signUpWithEmail(fullName, email, password, 'creator');
        if (res.error) {
          reportError(res.error);
          if (res.existingAccount) {
            setNeedsConfirmationHint(true);
          }
        } else if (res.needsEmailVerification) {
          if (res.info) setInfoMsg(res.info);
          setResendCooldown(60);
          setActiveFieldKey(null);
          setMode('verify');
        } else if (redirectTarget) {
          onNavigate(redirectTarget);
        } else {
          onNavigate('/onboarding');
        }
      } else if (mode === 'forgot') {
        const res = await sendPasswordReset(email);
        if (res.error) {
          reportError(res.error);
        } else {
          setInfoMsg('Password reset instructions have been sent to your email.');
        }
      } else if (mode === 'reset') {
        if (password.length < 6) {
          reportError('New password must be at least 6 characters.');
          return;
        }
        if (password !== confirmPassword) {
          reportError('Passwords do not match.');
          return;
        }
        const res = await updatePassword(password);
        if (res.error) {
          reportError(res.error);
        } else {
          setInfoMsg('Password updated successfully. You can now continue into your account.');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err) {
      reportError(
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
      if (res.error) reportError(res.error);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async (e?: FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      reportError('Enter your account email address first.');
      return;
    }
    setBusy(true);
    try {
      const res = await resendVerificationEmail(email, 'creator');
      if (res.error) {
        reportError(res.error);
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

  const feedbackBanner = (
    <>
      {errorMsg && (
        <div className="space-y-2">
          <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
          {needsConfirmationHint && email.trim() && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResendVerification()}
              className="inline-flex items-center min-h-[44px] px-1 text-[0.875rem] font-semibold leading-[1.2] text-[#7F301B] dark:text-[#FAD2C5] underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
            >
              Resend verification email to {email.trim()}
            </button>
          )}
        </div>
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}
    </>
  );

  return (
    <div className="min-h-screen relative flex flex-col justify-between overflow-x-hidden bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED]">
      {/* Full-bleed background photography & creative showcase carousel */}
      <BackgroundCarousel
        slides={AUTH_BACKGROUND_SLIDES}
        activeIndex={slideIndex}
        paused={carouselPaused}
        intervalMs={6000}
        onIndexChange={setSlideIndex}
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 pt-4 sm:px-8 sm:pt-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="CREOVIO Home"
            className="inline-flex items-center min-h-[44px] shrink-0"
          >
            <BrandLogo size="md" surface="dark" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 min-h-[44px] rounded-[10px] border border-white/18 bg-[#24262B]/60 px-3 py-2 text-[0.875rem] font-medium leading-[1.25] text-[#F6F3ED] hover:bg-[#24262B]/88 backdrop-blur-md studio-transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Back to Home</span>
            <span className="sm:hidden">Home</span>
          </button>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-1.5 min-h-[44px] rounded-[10px] border border-white/18 bg-[#24262B]/60 px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#F6F3ED] hover:bg-[#24262B]/88 backdrop-blur-md studio-transition shrink-0"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      {/* Centered Spotlight Authentication Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="w-full max-w-md">
          {mode === 'verify' ? (
            <SpotlightFormStage
              status={formStatus}
              activeFieldKey={activeFieldKey}
              onActiveFieldChange={setActiveFieldKey}
              isReady={isFormReady}
              errorTrigger={errorTrigger}
              onSubmit={handleResendVerification}
              ariaLabel="Verify your email address"
              cardClassName="shadow-[0_24px_64px_rgba(16,18,22,0.42)]"
              header={
                <div className="space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                    <Mail className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-2">
                    <h1
                      className={`${CREATIVE_STUDIO_TYPOGRAPHY.pageTitle} text-[#24262B] dark:text-[#F6F3ED]`}
                    >
                      Check your email inbox
                    </h1>
                    <p
                      className={`${CREATIVE_STUDIO_TYPOGRAPHY.bodyText} text-[#5B5F68] dark:text-[#C5C8CE]`}
                    >
                      We requested a verification link for{' '}
                      <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                        {email || 'your email address'}
                      </strong>
                      . Confirm your address to activate your studio workspace.
                    </p>
                  </div>
                </div>
              }
              feedbackSlot={errorMsg || infoMsg ? feedbackBanner : undefined}
              submitSlot={
                <div className="flex flex-col gap-3">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={busy}
                    disabled={busy || resendCooldown > 0}
                    className="w-full"
                  >
                    {busy
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend Verification Email (${resendCooldown}s)`
                        : 'Resend Verification Email'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => switchMode('signin')}
                    className="w-full"
                  >
                    Return to Sign In
                  </Button>
                </div>
              }
              footer={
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
              }
            >
              <SpotlightField
                fieldKey="verify-email"
                label="Verification Email Address"
                htmlFor="verify-email"
                required
              >
                <SpotlightInput
                  id="verify-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="studio@example.com"
                />
              </SpotlightField>
            </SpotlightFormStage>
          ) : mode === 'reset' ? (
            <SpotlightFormStage
              status={formStatus}
              activeFieldKey={activeFieldKey}
              onActiveFieldChange={setActiveFieldKey}
              isReady={isFormReady}
              errorTrigger={errorTrigger}
              onSubmit={handleSubmit}
              ariaLabel="Set a new password"
              cardClassName="shadow-[0_24px_64px_rgba(16,18,22,0.42)]"
              header={
                <div className="space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                    <KeyRound className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h1
                      className={`${CREATIVE_STUDIO_TYPOGRAPHY.pageTitle} text-[#24262B] dark:text-[#F6F3ED]`}
                    >
                      Set a new password
                    </h1>
                    <p
                      className={`${CREATIVE_STUDIO_TYPOGRAPHY.bodyText} text-[#5B5F68] dark:text-[#C5C8CE]`}
                    >
                      Choose a password of at least 6 characters for your CREOVIO account.
                    </p>
                  </div>
                </div>
              }
              feedbackSlot={errorMsg || infoMsg ? feedbackBanner : undefined}
              submitSlot={
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={busy}
                  className="w-full"
                >
                  {busy ? 'Updating...' : 'Update Password'}
                </Button>
              }
              footer={
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => onNavigate('/workspace')}
                  className="w-full"
                >
                  Continue to Workspace
                </Button>
              }
            >
              <SpotlightField
                fieldKey="reset-password"
                label="New Password"
                htmlFor="reset-password"
                required
              >
                <SpotlightInput
                  id="reset-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  showPasswordToggle
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters or digits"
                />
              </SpotlightField>

              <SpotlightField
                fieldKey="reset-password-confirm"
                label="Confirm New Password"
                htmlFor="reset-password-confirm"
                required
              >
                <SpotlightInput
                  id="reset-password-confirm"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  showPasswordToggle
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                />
              </SpotlightField>
            </SpotlightFormStage>
          ) : (
            <SpotlightFormStage
              status={formStatus}
              activeFieldKey={activeFieldKey}
              onActiveFieldChange={setActiveFieldKey}
              isReady={isFormReady}
              errorTrigger={errorTrigger}
              onSubmit={handleSubmit}
              cardClassName="shadow-[0_24px_64px_rgba(16,18,22,0.42)]"
              ariaLabel={
                mode === 'signin'
                  ? 'Sign in to CREOVIO'
                  : mode === 'signup'
                    ? 'Create a CREOVIO studio account'
                    : 'Reset your CREOVIO password'
              }
              header={
                <div className="space-y-1.5">
                  <p className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF]">
                    Creator Studio Account
                  </p>
                  <h1
                    className={`${CREATIVE_STUDIO_TYPOGRAPHY.pageTitle} text-[#24262B] dark:text-[#F6F3ED]`}
                  >
                    {mode === 'signin'
                      ? 'Welcome back'
                      : mode === 'signup'
                        ? 'Create your studio account'
                        : 'Reset your password'}
                  </h1>
                  <p
                    className={`${CREATIVE_STUDIO_TYPOGRAPHY.bodyText} text-[#5B5F68] dark:text-[#C5C8CE]`}
                  >
                    {mode === 'signin'
                      ? 'Sign in to access your projects, uploads, and client deliveries.'
                      : mode === 'signup'
                        ? 'Start presenting creative deliverables with zero-loss storage. Only creators need an account.'
                        : 'Enter your account email and we will send a secure reset link.'}
                  </p>
                </div>
              }
              topSlot={
                mode !== 'forgot' ? (
                  <div className="space-y-5">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      disabled={busy}
                      onClick={handleGoogleSignIn}
                      className="w-full bg-[#F6F3ED] dark:bg-[#16181C] hover:bg-[#DCE5F8]/45 dark:hover:bg-[#24262B]"
                      icon={
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                          />
                        </svg>
                      }
                    >
                      Continue with Google
                    </Button>

                    <div className="relative flex items-center">
                      <div className="flex-grow border-t border-[#E7E5DF] dark:border-white/10" />
                      <span className="mx-3 text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                        or with email
                      </span>
                      <div className="flex-grow border-t border-[#E7E5DF] dark:border-white/10" />
                    </div>
                  </div>
                ) : undefined
              }
              feedbackSlot={errorMsg || infoMsg ? feedbackBanner : undefined}
              submitSlot={
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={busy}
                  className="w-full"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Studio Account'
                        : 'Send Reset Link'}
                </Button>
              }
              footer={
                <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 space-y-3 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                  <div className="flex flex-wrap items-center justify-center gap-x-1.5">
                    {mode === 'signin' ? (
                      <>
                        <span>New creator on CREOVIO?</span>
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="inline-flex items-center min-h-[44px] px-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
                        >
                          Create a studio account
                        </button>
                      </>
                    ) : (
                      <>
                        <span>Already have a creator account?</span>
                        <button
                          type="button"
                          onClick={() => switchMode('signin')}
                          className="inline-flex items-center min-h-[44px] px-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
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
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => onNavigate('/guest')}
                      className="w-full bg-[#F6F3ED] dark:bg-[#16181C] hover:bg-[#DCE5F8]/50 dark:hover:bg-[#24262B] whitespace-normal text-center"
                    >
                      Open Client Project Link (No Sign-In Required)
                    </Button>
                  </div>
                </div>
              }
            >
              {mode === 'signup' && (
                <SpotlightField
                  fieldKey="auth-fullname"
                  label="Full Name"
                  htmlFor="auth-fullname"
                  required
                >
                  <SpotlightInput
                    id="auth-fullname"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                  />
                </SpotlightField>
              )}

              <SpotlightField
                fieldKey="auth-email"
                label="Email Address"
                htmlFor="auth-email"
                required
              >
                <SpotlightInput
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="studio@example.com"
                />
              </SpotlightField>

              {mode !== 'forgot' && (
                <SpotlightField
                  fieldKey="auth-password"
                  label="Password"
                  htmlFor="auth-password"
                  required
                  labelRightSlot={
                    mode === 'signin' ? (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="inline-flex items-center min-h-[44px] -my-2.5 px-1 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#315BDB] dark:hover:text-white underline underline-offset-2"
                      >
                        Forgot password?
                      </button>
                    ) : undefined
                  }
                >
                  <SpotlightInput
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    showPasswordToggle
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters or digits"
                  />
                </SpotlightField>
              )}
            </SpotlightFormStage>
          )}
        </div>
      </main>

      {/* Bottom Background Slideshow Controls */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-4 pb-4 sm:px-8 sm:pb-6">
        <BackgroundCarouselControls
          slides={AUTH_BACKGROUND_SLIDES}
          activeIndex={slideIndex}
          paused={carouselPaused}
          onSelect={(idx) => setSlideIndex(idx)}
          onPrev={() =>
            setSlideIndex(
              (prev) => (prev - 1 + AUTH_BACKGROUND_SLIDES.length) % AUTH_BACKGROUND_SLIDES.length
            )
          }
          onNext={() => setSlideIndex((prev) => (prev + 1) % AUTH_BACKGROUND_SLIDES.length)}
          onTogglePause={() => setCarouselPaused((prev) => !prev)}
        />
      </footer>
    </div>
  );
}
