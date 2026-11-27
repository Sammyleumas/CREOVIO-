import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar, type AppRoute } from './components/layout/Navbar';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WorkspaceShellPage } from './pages/WorkspaceShellPage';
import { GuestWorkspacePage } from './pages/GuestWorkspacePage';
import { GuestProjectPage } from './pages/GuestProjectPage';
import { SetupSchemaModal } from './components/modals/SetupSchemaModal';
import { Preloader } from './components/common/Preloader';

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/auth')) return '/auth';
  if (pathname.startsWith('/onboarding')) return '/onboarding';
  if (pathname.startsWith('/workspace')) return '/workspace';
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

  // Redirect authenticated users cleanly between onboarding and workspace
  useEffect(() => {
    if (loading) return;
    if ((route === '/workspace' || route === '/onboarding') && !user) {
      navigate('/auth');
      return;
    }
    if (route === '/workspace' && user && profile && !profile.onboarding_completed && !workspace) {
      navigate('/onboarding');
      return;
    }
    if (route === '/auth' && user) {
      if (profile?.onboarding_completed || workspace) {
        navigate('/workspace');
      } else {
        navigate('/onboarding');
      }
    }
  }, [loading, navigate, profile, route, user, workspace]);

  const publicProjectSlug = route.startsWith('/p/') ? route.slice(3) : null;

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
              <Navbar onNavigate={navigate} isAuthenticated={Boolean(user)} />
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
