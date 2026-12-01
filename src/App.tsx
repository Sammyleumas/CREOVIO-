import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar, type AppRoute } from './components/layout/Navbar';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WorkspaceShellPage } from './pages/WorkspaceShellPage';
import { GuestWorkspacePage } from './pages/GuestWorkspacePage';
import { GuestProjectPage } from './pages/GuestProjectPage';
import { ClientPortalPage } from './pages/ClientPortalPage';
import { ClientProjectExperiencePage } from './pages/ClientProjectExperiencePage';
import { InvitationAcceptPage } from './pages/InvitationAcceptPage';
import { TeamInviteAcceptPage } from './pages/TeamInviteAcceptPage';
import { TokenGuestAccessPage } from './pages/TokenGuestAccessPage';
import { SetupSchemaModal } from './components/modals/SetupSchemaModal';
import { Preloader } from './components/common/Preloader';

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/auth')) return '/auth';
  if (pathname.startsWith('/onboarding')) return '/onboarding';
  if (pathname.startsWith('/workspace')) return '/workspace';
  if (pathname.startsWith('/client/projects/')) {
    const projectId = pathname.slice('/client/projects/'.length).split('/')[0];
    if (projectId) return `/client/projects/${projectId}`;
  }
  if (pathname === '/client' || pathname.startsWith('/client/')) return '/client';
  if (pathname.startsWith('/invite/')) {
    const token = pathname.slice('/invite/'.length).split('/')[0];
    if (token) return `/invite/${token}`;
  }
  if (pathname.startsWith('/team-invite/')) {
    const token = pathname.slice('/team-invite/'.length).split('/')[0];
    if (token) return `/team-invite/${token}`;
  }
  if (pathname.startsWith('/guest/')) {
    const token = pathname.slice('/guest/'.length).split('/')[0];
    if (token) return `/guest/${token}`;
  }
  if (pathname.startsWith('/guest')) return '/guest';
  if (pathname.startsWith('/p/')) {
    const slug = pathname.slice(3).split('/')[0] || 'lumina-editorial';
    return `/p/${slug}`;
  }
  return '/';
}

function CreovioRouter() {
  const { user, profile, workspace, configStatus, loading } = useAuth();
  const [preloaderDone, setPreloaderDone] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? resolveRouteFromPath(window.location.pathname) : '/'
  );
  const [setupOpen, setSetupOpen] = useState(false);

  const navigate = useCallback((nextRoute: AppRoute, hash?: string) => {
    setRoute(nextRoute);
    if (typeof window !== 'undefined') {
      const targetUrl = hash ? `${nextRoute}${hash}` : nextRoute;
      window.history.pushState({}, '', targetUrl);
      if (hash) {
        setTimeout(() => {
          const id = hash.replace('#', '');
          document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Redirect authenticated users cleanly between client portal, onboarding, and creator workspace
  useEffect(() => {
    if (loading) return;

    const isClientArea = route === '/client' || route.startsWith('/client/projects/');
    const isCreatorArea = route === '/workspace' || route === '/onboarding';
    const isClientOnlyUser = profile?.role === 'client' && !workspace;

    if ((isCreatorArea || isClientArea) && !user) {
      navigate('/auth');
      return;
    }

    if (isCreatorArea && user && isClientOnlyUser) {
      navigate('/client');
      return;
    }

    if (route === '/workspace' && user && profile && !profile.onboarding_completed && !workspace) {
      navigate('/onboarding');
      return;
    }

    if (route === '/auth' && user) {
      const searchParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const isPasswordResetFlow = searchParams?.get('mode') === 'reset';
      if (isPasswordResetFlow) {
        return;
      }
      const redirectParam = searchParams?.get('redirect');
      if (
        redirectParam &&
        (redirectParam.startsWith('/team-invite/') ||
          redirectParam.startsWith('/invite/') ||
          redirectParam.startsWith('/client') ||
          redirectParam.startsWith('/workspace'))
      ) {
        navigate(redirectParam as AppRoute);
        return;
      }
      if (isClientOnlyUser) {
        navigate('/client');
      } else if (profile?.onboarding_completed || workspace) {
        navigate('/workspace');
      } else {
        navigate('/onboarding');
      }
    }
  }, [loading, navigate, profile, route, user, workspace]);

  const publicProjectSlug = route.startsWith('/p/') ? route.slice(3) : null;
  const clientProjectId = route.startsWith('/client/projects/')
    ? route.slice('/client/projects/'.length)
    : null;
  const inviteToken = route.startsWith('/invite/') ? route.slice('/invite/'.length) : null;
  const teamInviteToken = route.startsWith('/team-invite/')
    ? route.slice('/team-invite/'.length)
    : null;
  const guestAccessToken = route.startsWith('/guest/') ? route.slice('/guest/'.length) : null;

  return (
    <>
      {!preloaderDone && (
        <Preloader
          durationMs={4000}
          authReady={!loading}
          onFinish={() => setPreloaderDone(true)}
        />
      )}

      {!loading && (
        <>
          {route === '/' && (
            <>
              <Navbar
                onNavigate={navigate}
                isAuthenticated={Boolean(user)}
                userRole={profile?.role ?? null}
              />
              <LandingPage
                onNavigate={navigate}
                onOpenSetupGuide={() => setSetupOpen(true)}
                isAuthenticated={Boolean(user)}
              />
            </>
          )}

          {route === '/auth' && <AuthPage onNavigate={navigate} />}

          {route === '/onboarding' && <OnboardingPage onNavigate={navigate} />}

          {route === '/workspace' && (
            <WorkspaceShellPage
              onNavigate={navigate}
              onOpenSetupGuide={() => setSetupOpen(true)}
            />
          )}

          {route === '/client' && <ClientPortalPage onNavigate={navigate} />}

          {clientProjectId && (
            <ClientProjectExperiencePage projectId={clientProjectId} onNavigate={navigate} />
          )}

          {inviteToken && <InvitationAcceptPage token={inviteToken} onNavigate={navigate} />}

          {teamInviteToken && (
            <TeamInviteAcceptPage token={teamInviteToken} onNavigate={navigate} />
          )}

          {guestAccessToken && (
            <TokenGuestAccessPage token={guestAccessToken} onNavigate={navigate} />
          )}

          {route === '/guest' && <GuestWorkspacePage onNavigate={navigate} />}

          {publicProjectSlug && (
            <GuestProjectPage slug={publicProjectSlug} onNavigate={navigate} />
          )}

          <SetupSchemaModal
            isOpen={setupOpen}
            onClose={() => setSetupOpen(false)}
            configStatus={configStatus}
          />
        </>
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CreovioRouter />
    </AuthProvider>
  );
}
