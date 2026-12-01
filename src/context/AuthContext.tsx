import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  ensureSupabaseClient,
  getSupabaseClient,
  isSupabaseClientConfigured,
} from '../lib/supabase';
import type { Profile, ServiceConfigStatus, Workspace, WorkspaceBootstrapData } from '../types/database';

export type ThemeMode = 'light' | 'dark';

interface AuthActionResult {
  error?: string;
  needsEmailVerification?: boolean;
  existingAccount?: boolean;
  info?: string;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  workspace: Workspace | null;
  bootstrap: WorkspaceBootstrapData | null;
  configStatus: ServiceConfigStatus;
  loading: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  signUpWithEmail: (
    fullName: string,
    email: string,
    password: string,
    role?: 'creator' | 'client'
  ) => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  resendVerificationEmail: (
    email: string,
    role?: 'creator' | 'client'
  ) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const DEFAULT_CONFIG: ServiceConfigStatus = {
  supabaseConfigured: isSupabaseClientConfigured(),
  supabaseAdminConfigured: false,
  storageConfigured: false,
  paystackConfigured: false,
  appUrl: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000',
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrapData | null>(null);
  const [configStatus, setConfigStatus] = useState<ServiceConfigStatus>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('creovio-theme');
      if (saved === 'light' || saved === 'dark') {
        document.documentElement.classList.toggle('dark', saved === 'dark');
        return saved;
      }
      document.documentElement.classList.add('dark');
    }
    return 'dark';
  });

  const applyTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', mode === 'dark');
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('creovio-theme', mode);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [applyTheme, theme]);

  const hydratePublicClient = useCallback(async () => {
    if (isSupabaseClientConfigured()) {
      return getSupabaseClient();
    }
    try {
      const pubRes = await fetch('/api/config/public');
      const ct = pubRes.headers.get('content-type') || '';
      if (pubRes.ok && ct.includes('application/json')) {
        const pub = (await pubRes.json()) as {
          supabaseUrl?: string | null;
          supabasePublishableKey?: string | null;
        };
        const hydrated = ensureSupabaseClient(pub.supabaseUrl, pub.supabasePublishableKey);
        if (hydrated) {
          setConfigStatus((prev) => ({
            ...prev,
            supabaseConfigured: true,
            supabaseUrl: pub.supabaseUrl ?? prev.supabaseUrl,
          }));
        }
        return hydrated;
      }
    } catch {
      // Fallback API unavailable
    }
    return getSupabaseClient();
  }, []);

  const loadConfigStatus = useCallback(async () => {
    let statusData: ServiceConfigStatus | null = null;
    try {
      const res = await fetch('/api/config/status');
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        statusData = (await res.json()) as ServiceConfigStatus;
      }
    } catch {
      // Server status unavailable during initial boot; still attempt /api/config/public hydration
    }

    if (!isSupabaseClientConfigured()) {
      await hydratePublicClient();
    }

    if (statusData) {
      setConfigStatus({
        ...statusData,
        supabaseConfigured: statusData.supabaseConfigured || isSupabaseClientConfigured(),
      });
    }
  }, [hydratePublicClient]);

  const loadWorkspaceData = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setBootstrap(null);
      return;
    }

    // Attempt server-verified bootstrap first
    try {
      const res = await fetch('/api/workspace/bootstrap', {
        headers: {
          Authorization: `Bearer ${activeSession.access_token}`,
        },
      });

      if (res.ok) {
        const payload = (await res.json()) as WorkspaceBootstrapData;
        setBootstrap(payload);
        return;
      }
    } catch {
      // Fall back to direct RLS-enforced client query if server API is unreachable
    }

    const client = getSupabaseClient();
    if (client) {
      const [{ data: profileData }, { data: wsData }] = await Promise.all([
        client.from('profiles').select('*').eq('id', activeSession.user.id).maybeSingle(),
        client.from('workspaces').select('*').eq('owner_id', activeSession.user.id).maybeSingle(),
      ]);

      setBootstrap({
        profile: (profileData as Profile) ?? {
          id: activeSession.user.id,
          email: activeSession.user.email ?? '',
          full_name: (activeSession.user.user_metadata?.full_name as string) ?? '',
          role: activeSession.user.user_metadata?.role === 'client' ? 'client' : 'creator',
          creative_profession: null,
          avatar_url: null,
          phone: null,
          onboarding_completed: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        workspace: (wsData as Workspace) ?? null,
        subscription: null,
        stats: {
          totalProjects: 0,
          activeProjects: 0,
          awaitingClientReview: 0,
          awaitingApproval: 0,
          completedProjects: 0,
          pendingRevisionsCount: 0,
          storageUsedBytes: 0,
          totalClients: 0,
        },
      });
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function init() {
      await loadConfigStatus();
      const client = getSupabaseClient();

      if (!client) {
        if (mounted) setLoading(false);
        return;
      }

      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const tokenHash = searchParams.get('token_hash');
        const otpType = searchParams.get('type');
        if (
          tokenHash &&
          (otpType === 'signup' ||
            otpType === 'email' ||
            otpType === 'recovery' ||
            otpType === 'email_change')
        ) {
          const { error: otpError } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });
          if (!otpError) {
            searchParams.delete('token_hash');
            searchParams.delete('type');
            const remaining = searchParams.toString();
            const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}`;
            window.history.replaceState({}, '', cleanUrl);
          }
        }
      }

      const { data } = await client.auth.getSession();
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      await loadWorkspaceData(data.session);
      if (mounted) setLoading(false);
    }

    init();

    return () => {
      mounted = false;
    };
  }, [loadConfigStatus, loadWorkspaceData]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    const { data: authListener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      void loadWorkspaceData(nextSession);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [configStatus.supabaseConfigured, loadWorkspaceData]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const client = getSupabaseClient() ?? (await hydratePublicClient());
      if (!client) {
        return {
          error:
            'Supabase client is not configured for this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment variables.',
        };
      }
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return { error: error.message };
      if (data.session) {
        setSession(data.session);
        setUser(data.user ?? data.session.user ?? null);
        await loadWorkspaceData(data.session);
      }
      return {};
    },
    [hydratePublicClient, loadWorkspaceData]
  );

  const signUpWithEmail = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
      role: 'creator' | 'client' = 'creator'
    ): Promise<AuthActionResult> => {
      const client = getSupabaseClient() ?? (await hydratePublicClient());
      if (!client) {
        return {
          error:
            'Supabase client is not configured for this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment variables.',
        };
      }
      const cleanEmail = email.trim();
      const emailRedirectTo =
        role === 'client' ? `${window.location.origin}/client` : `${window.location.origin}/auth`;

      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: fullName.trim(), role },
          emailRedirectTo,
        },
      });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('rate limit') || lower.includes('email rate limit')) {
          return {
            error:
              'Supabase email rate limit reached (default built-in SMTP allows 2 verification emails/hour). Configure Custom SMTP in Supabase Dashboard → Project Settings → Auth, or wait before retrying.',
          };
        }
        return { error: error.message };
      }

      if (data.session) {
        setSession(data.session);
        setUser(data.user ?? data.session.user ?? null);
        await loadWorkspaceData(data.session);
        return { needsEmailVerification: false };
      }

      // Supabase returns identities: [] when the email already exists in auth.users and silently skips sending an email.
      const isExistingAccount = Boolean(
        data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0
      );

      if (isExistingAccount) {
        const { error: resendErr } = await client.auth.resend({
          type: 'signup',
          email: cleanEmail,
          options: { emailRedirectTo },
        });
        if (resendErr) {
          const lower = resendErr.message.toLowerCase();
          if (lower.includes('rate limit') || lower.includes('email rate limit')) {
            return {
              existingAccount: true,
              error:
                'An account with this email already exists, and the Supabase email rate limit (2/hour on default SMTP) prevented sending another verification link. Try signing in or wait before resending.',
            };
          }
          return {
            existingAccount: true,
            error: `An account with this email already exists (${resendErr.message}). Try signing in or resetting your password.`,
          };
        }
        return {
          existingAccount: true,
          needsEmailVerification: true,
          info: 'An account already exists for this email. If it is not verified yet, a fresh verification email was requested (check Inbox and Spam). If it is already verified, return to Sign In.',
        };
      }

      const needsVerification = Boolean(data.user && !data.session);
      return { needsEmailVerification: needsVerification };
    },
    [hydratePublicClient, loadWorkspaceData]
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    const client = getSupabaseClient() ?? (await hydratePublicClient());
    if (!client) {
      return {
        error:
          'Supabase client is not configured for this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment variables.',
      };
    }
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/workspace`,
      },
    });
    if (error) return { error: error.message };
    return {};
  }, [hydratePublicClient]);

  const sendPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      const client = getSupabaseClient() ?? (await hydratePublicClient());
      if (!client) {
        return {
          error:
            'Supabase client is not configured for this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment variables.',
        };
      }
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth?mode=reset`,
      });
      if (error) return { error: error.message };
      return {};
    },
    [hydratePublicClient]
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      const client = getSupabaseClient() ?? (await hydratePublicClient());
      if (!client) {
        return { error: 'Supabase client unavailable.' };
      }
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message };
      return {};
    },
    [hydratePublicClient]
  );

  const resendVerificationEmail = useCallback(
    async (email: string, role: 'creator' | 'client' = 'creator'): Promise<AuthActionResult> => {
      const cleanEmail = email.trim();
      if (!cleanEmail) {
        return { error: 'Please enter your email address before resending verification.' };
      }
      const client = getSupabaseClient() ?? (await hydratePublicClient());
      if (!client) {
        return {
          error:
            'Supabase client is not configured for this deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment variables.',
        };
      }
      const emailRedirectTo =
        role === 'client' ? `${window.location.origin}/client` : `${window.location.origin}/auth`;
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo },
      });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('rate limit') || lower.includes('email rate limit')) {
          return {
            error:
              'Email rate limit reached. Supabase default built-in mailer only sends 2 emails/hour — configure Custom SMTP (e.g. Resend) in Supabase Auth Settings or wait before retrying.',
          };
        }
        return { error: error.message };
      }
      return {};
    },
    [hydratePublicClient]
  );

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setBootstrap(null);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    await loadWorkspaceData(session);
  }, [loadWorkspaceData, session]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile: bootstrap?.profile ?? null,
        workspace: bootstrap?.workspace ?? null,
        bootstrap,
        configStatus,
        loading,
        theme,
        toggleTheme,
        setTheme: applyTheme,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        sendPasswordReset,
        updatePassword,
        resendVerificationEmail,
        signOut,
        refreshWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
