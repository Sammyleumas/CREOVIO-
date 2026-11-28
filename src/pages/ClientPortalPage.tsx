import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/BrandLogo';
import type { AppRoute } from '../components/layout/Navbar';
import type { ClientPortalOverviewData } from '../types/clientPortal';
import {
  acceptClientPortalInvitation,
  declineClientPortalInvitation,
  fetchClientPortalOverview,
  markAllClientNotificationsRead,
  markClientNotificationRead,
  updateClientProfile,
} from '../lib/clientPortalApi';
import { getSupabaseClient } from '../lib/supabase';
import { processProfileOrLogoFile } from '../lib/imageUploadHelper';
import { formatDateShort, formatRelativeTime, getCategoryLabel, getStatusDotColor, getStatusLabel } from '../components/workspace/helpers';

interface ClientPortalPageProps {
  onNavigate: (route: AppRoute) => void;
}

type ClientPortalSection =
  | 'overview'
  | 'projects'
  | 'invitations'
  | 'notifications'
  | 'profile'
  | 'settings';

export function ClientPortalPage({ onNavigate }: ClientPortalPageProps) {
  const { user, session, theme, toggleTheme, signOut, updatePassword, sendPasswordReset } =
    useAuth();

  const [section, setSection] = useState<ClientPortalSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portalData, setPortalData] = useState<ClientPortalOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [projectSearch, setProjectSearch] = useState('');

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [portalDensity, setPortalDensity] = useState<'editorial' | 'compact'>('editorial');

  // Password settings form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const accessToken = session?.access_token ?? '';

  const loadPortal = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    const res = await fetchClientPortalOverview(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load your Client Portal.');
      return;
    }
    setPortalData(res.data);
    setFullName(res.data.clientProfile.full_name || '');
    setCompanyName(res.data.clientProfile.company_name || '');
    setPhone(res.data.clientProfile.phone || '');
    setAvatarUrl(res.data.clientProfile.avatar_url || '');
    setEmailNotifications(res.data.clientProfile.preferences_json?.emailNotifications ?? true);
    setPortalDensity(res.data.clientProfile.preferences_json?.portalDensity ?? 'editorial');
  }, [accessToken]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const uid = user?.id;
    if (!supabase || !uid || !accessToken) return;
    const channel = supabase
      .channel(`client-portal-notifications-${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'client_notifications',
          filter: `user_id=eq.${uid}`,
        },
        () => {
          void loadPortal();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, accessToken, loadPortal]);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await processProfileOrLogoFile(file, { allowSvg: false });
    if (res.error || !res.dataUrl) {
      setErrorMsg(res.error || 'Profile image upload must be under 5 MB.');
      return;
    }
    setAvatarUrl(res.dataUrl);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateClientProfile(accessToken, {
        fullName: fullName.trim(),
        companyName: companyName.trim() || null,
        phone: phone.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
        preferences: {
          emailNotifications,
          portalDensity,
        },
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Your client profile has been saved.');
      await loadPortal();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNotificationPreference = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateClientProfile(accessToken, {
        fullName: fullName.trim() || portalData?.clientProfile.full_name || 'Client',
        companyName: companyName.trim() || null,
        phone: phone.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
        preferences: {
          emailNotifications,
          portalDensity,
        },
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Account notification preferences updated.');
      await loadPortal();
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setInfoMsg('Password updated successfully.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendPasswordResetEmail = async () => {
    if (!user?.email) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await sendPasswordReset(user.email);
      if (res.error) setErrorMsg(res.error);
      else setInfoMsg(`Password reset email sent to ${user.email}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (invitationId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await acceptClientPortalInvitation(accessToken, invitationId);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not accept invitation.');
        return;
      }
      setInfoMsg('Invitation accepted. Opening project presentation...');
      await loadPortal();
      onNavigate(`/client/projects/${res.data.projectId}` as AppRoute);
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineInvite = async (invitationId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await declineClientPortalInvitation(accessToken, invitationId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Invitation declined.');
      await loadPortal();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    await markClientNotificationRead(accessToken, id);
    await loadPortal();
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await markAllClientNotificationsRead(accessToken);
      await loadPortal();
    } finally {
      setBusy(false);
    }
  };

  const pendingInvitations = (portalData?.invitations ?? []).filter(
    (inv) => inv.invitationStatus === 'pending'
  );
  const filteredProjects = (portalData?.projects ?? []).filter((p) => {
    if (!projectSearch.trim()) return true;
    const q = projectSearch.trim().toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.studioName.toLowerCase().includes(q) ||
      p.templateCategory.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{
    id: ClientPortalSection;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'My Projects', icon: FolderKanban, count: portalData?.projects.length },
    {
      id: 'invitations',
      label: 'Invitations',
      icon: Mail,
      count: pendingInvitations.length || undefined,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: portalData?.unreadCount || undefined,
    },
    { id: 'profile', label: 'My Profile', icon: User },
    { id: 'settings', label: 'Account Settings', icon: Settings },
  ];

  const handleSelectSection = (id: ClientPortalSection) => {
    setSection(id);
    setMobileMenuOpen(false);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  return (
    <div className="min-h-screen flex bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* Independent Client Sidebar (Zero Creator Controls) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1C1F1D] shrink-0">
        <div className="p-6 border-b border-[#DCDDDA] dark:border-white/10 space-y-3">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="CREOVIO Home"
            className="inline-flex items-center"
          >
            <BrandLogo size="sm" />
          </button>
          <div>
            <div className="text-xs font-semibold text-[#171918] dark:text-[#F7F7F4]">
              Client Portal
            </div>
            <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] truncate">
              {portalData?.clientProfile.full_name || user?.email}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:bg-[#F7F7F4] dark:hover:bg-white/5'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-85">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#DCDDDA] dark:border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#4F544F] dark:text-[#DCDDDA] hover:bg-[#F7F7F4] dark:hover:bg-white/5"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              onNavigate('/');
            }}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4]/95 dark:bg-[#171918]/95 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
              className="lg:hidden p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight">
                {navItems.find((n) => n.id === section)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSelectSection('notifications')}
              aria-label="Open notifications"
              className="relative p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925]"
            >
              <Bell className="w-4 h-4" />
              {(portalData?.unreadCount ?? 0) > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#B7D96C] border border-[#171918]" />
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] px-6 py-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-xs font-semibold ${
                    section === item.id
                      ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                      : 'text-[#4F544F] dark:text-[#DCDDDA]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">{item.count}</span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={async () => {
                await signOut();
                onNavigate('/');
              }}
              className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        <main className="flex-1 mx-auto w-full max-w-[1200px] px-6 py-8 space-y-8">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {loading && !portalData ? (
            <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
              Loading your client workspace...
            </div>
          ) : (
            <>
              {/* OVERVIEW SECTION */}
              {section === 'overview' && portalData && (
                <div className="space-y-8">
                  <div className="rounded-2xl bg-[#171918] dark:bg-[#252925] text-[#F7F7F4] p-7 sm:p-9 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="space-y-2 max-w-xl">
                      <p className="text-xs font-medium text-[#B7D96C]">
                        Client Workspace &middot; {portalData.clientProfile.email}
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                        Welcome, {portalData.clientProfile.full_name}
                      </h2>
                      <p className="text-sm text-[#DCDDDA] leading-relaxed">
                        Review creative presentations, explore project details, and download
                        authorized zero-loss deliverables across every studio collaborating with you.
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-4 border-t md:border-t-0 md:border-l border-white/15 pt-4 md:pt-0 md:pl-8 text-left">
                      <div>
                        <div className="text-[11px] text-[#9CA19C]">Projects</div>
                        <div className="font-mono text-2xl font-bold tabular-nums mt-0.5">
                          {portalData.projects.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#9CA19C]">Pending Invites</div>
                        <div className="font-mono text-2xl font-bold tabular-nums mt-0.5">
                          {pendingInvitations.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#9CA19C]">Unread Alerts</div>
                        <div className="font-mono text-2xl font-bold tabular-nums mt-0.5">
                          {portalData.unreadCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pending Invitations Quick Action */}
                  {pendingInvitations.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-base font-bold">
                          Pending Project Invitations
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('invitations')}
                          className="text-xs font-semibold underline underline-offset-2"
                        >
                          View all invitations
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {pendingInvitations.slice(0, 4).map((inv) => (
                          <div
                            key={inv.id}
                            className="rounded-2xl border border-[#B7D96C]/60 bg-white dark:bg-[#1E211F] p-5 space-y-3"
                          >
                            <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                              {inv.studioName} &middot; {getCategoryLabel(inv.templateCategory)}
                            </div>
                            <h4 className="font-display text-base font-bold">{inv.projectTitle}</h4>
                            {inv.message && (
                              <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] italic">
                                &ldquo;{inv.message}&rdquo;
                              </p>
                            )}
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAcceptInvite(inv.id)}
                                className="rounded-lg bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                              >
                                Accept &amp; Open
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeclineInvite(inv.id)}
                                className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Active Projects Snapshot */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold">Your Shared Projects</h3>
                      {portalData.projects.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectSection('projects')}
                          className="text-xs font-semibold underline underline-offset-2"
                        >
                          Open project directory
                        </button>
                      )}
                    </div>

                    {portalData.projects.length === 0 ? (
                      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center space-y-2">
                        <p className="font-display text-base font-semibold">
                          No assigned projects yet
                        </p>
                        <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] max-w-md mx-auto">
                          When a creative studio invites your email ({portalData.clientProfile.email}) or you accept an invitation link, projects from any studio appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {portalData.projects.slice(0, 6).map((proj) => (
                          <div
                            key={proj.accessId}
                            className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden flex flex-col justify-between"
                          >
                            <div>
                              <div className="aspect-video bg-[#171918] overflow-hidden flex items-center justify-center">
                                {proj.coverImageUrl ? (
                                  <img
                                    src={proj.coverImageUrl}
                                    alt={proj.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="font-display text-sm font-semibold text-[#B7D96C]">
                                    {proj.studioName}
                                  </span>
                                )}
                              </div>
                              <div className="p-5 space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs text-[#6C706C] dark:text-[#9CA19C]">
                                  <span className="truncate font-medium">{proj.studioName}</span>
                                  <span className="inline-flex items-center gap-1.5 shrink-0">
                                    <span
                                      className={`w-2 h-2 rounded-full ${getStatusDotColor(proj.status)}`}
                                    />
                                    <span>{getStatusLabel(proj.status)}</span>
                                  </span>
                                </div>
                                <h4 className="font-display text-base font-bold leading-snug">
                                  {proj.title}
                                </h4>
                                <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                                  {getCategoryLabel(proj.templateCategory)} &middot;{' '}
                                  {proj.deliverablesCount} shared deliverables
                                </div>
                              </div>
                            </div>
                            <div className="px-5 pb-5 pt-3 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(`/client/projects/${proj.projectId}` as AppRoute)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#171918] hover:bg-[#A6CA5A]"
                              >
                                <span>Open Project</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              {proj.isWebsitePublished && proj.websiteSlug && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigate(`/p/${proj.websiteSlug}` as AppRoute)
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                                >
                                  <span>Website</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* MY PROJECTS SECTION */}
              {section === 'projects' && portalData && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                      All active projects shared with your account across studios.
                    </p>
                    <div className="relative w-full sm:w-72">
                      <Search className="w-4 h-4 text-[#6C706C] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={projectSearch}
                        onChange={(e) => setProjectSearch(e.target.value)}
                        placeholder="Search by project or studio..."
                        aria-label="Search client projects"
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] pl-9 pr-3 py-2 text-xs focus:outline-none"
                      />
                    </div>
                  </div>

                  {filteredProjects.length === 0 ? (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
                      No projects match your current filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredProjects.map((proj) => (
                        <div
                          key={proj.accessId}
                          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden flex flex-col justify-between"
                        >
                          <div>
                            <div className="aspect-video bg-[#171918] overflow-hidden flex items-center justify-center">
                              {proj.coverImageUrl ? (
                                <img
                                  src={proj.coverImageUrl}
                                  alt={proj.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="font-display text-sm font-semibold text-[#B7D96C]">
                                  {proj.studioName}
                                </span>
                              )}
                            </div>
                            <div className="p-5 space-y-2.5">
                              <div className="flex items-center justify-between gap-2 text-xs text-[#6C706C] dark:text-[#9CA19C]">
                                <span className="font-medium truncate">{proj.studioName}</span>
                                <span className="inline-flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`w-2 h-2 rounded-full ${getStatusDotColor(proj.status)}`}
                                  />
                                  <span>{getStatusLabel(proj.status)}</span>
                                </span>
                              </div>
                              <h3 className="font-display text-lg font-bold leading-snug">
                                {proj.title}
                              </h3>
                              {proj.description && (
                                <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] line-clamp-2">
                                  {proj.description}
                                </p>
                              )}
                              <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                                {getCategoryLabel(proj.templateCategory)} &middot;{' '}
                                {proj.deliverablesCount} files &middot; Updated{' '}
                                {formatDateShort(proj.updatedAt)}
                              </div>
                            </div>
                          </div>

                          <div className="px-5 pb-5 pt-3 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(`/client/projects/${proj.projectId}` as AppRoute)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#171918] hover:bg-[#A6CA5A]"
                            >
                              <span>Open Project</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            {proj.isWebsitePublished && proj.websiteSlug && (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/p/${proj.websiteSlug}` as AppRoute)}
                                className="inline-flex items-center gap-1 font-semibold hover:underline"
                              >
                                <span>Open Website</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* INVITATIONS SECTION */}
              {section === 'invitations' && portalData && (
                <div className="space-y-4">
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                    Manage project invitations sent to{' '}
                    <strong className="text-[#171918] dark:text-[#F7F7F4]">
                      {portalData.clientProfile.email}
                    </strong>
                    .
                  </p>

                  {portalData.invitations.length === 0 ? (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
                      No invitations found for your email address.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {portalData.invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                              {inv.studioName} &middot; {getCategoryLabel(inv.templateCategory)}{' '}
                              &middot;{' '}
                              <span className="capitalize font-semibold text-[#171918] dark:text-[#F7F7F4]">
                                {inv.invitationStatus}
                              </span>
                            </div>
                            <h3 className="font-display text-base font-bold">{inv.projectTitle}</h3>
                            {inv.message && (
                              <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8]">
                                {inv.message}
                              </p>
                            )}
                            <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                              Sent {formatDateShort(inv.createdAt)} &middot; Expires{' '}
                              {formatDateShort(inv.expiresAt)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {inv.invitationStatus === 'pending' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleAcceptInvite(inv.id)}
                                  className="rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                                >
                                  Accept Invitation
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeclineInvite(inv.id)}
                                  className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
                                >
                                  Decline
                                </button>
                              </>
                            ) : inv.invitationStatus === 'accepted' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(`/client/projects/${inv.projectId}` as AppRoute)
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3.5 py-2 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                              >
                                <span>Open Project</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* NOTIFICATIONS SECTION */}
              {section === 'notifications' && portalData && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                      Updates when studios invite you, share presentations, or release deliverables.
                    </p>
                    {portalData.unreadCount > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark All Read</span>
                      </button>
                    )}
                  </div>

                  {portalData.notifications.length === 0 ? (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
                      No notifications yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {portalData.notifications.map((notif) => (
                        <div
                          key={notif.id}
                          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            notif.is_read
                              ? 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] opacity-80'
                              : 'border-[#B7D96C]/70 bg-white dark:bg-[#1E211F]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs">
                              {!notif.is_read && (
                                <span className="w-2 h-2 rounded-full bg-[#B7D96C]" />
                              )}
                              <span className="font-semibold">{notif.title}</span>
                              <span className="text-[#6C706C] dark:text-[#9CA19C]">
                                &middot; {formatRelativeTime(notif.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8]">
                              {notif.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {notif.project_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(`/client/projects/${notif.project_id}` as AppRoute)
                                }
                                className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                              >
                                View
                              </button>
                            )}
                            {!notif.is_read && (
                              <button
                                type="button"
                                onClick={() => void handleMarkNotificationRead(notif.id)}
                                className="text-xs font-semibold underline underline-offset-2"
                              >
                                Mark Read
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* MY PROFILE SECTION */}
              {section === 'profile' && portalData && (
                <form
                  onSubmit={handleSaveProfile}
                  className="max-w-2xl rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 sm:p-8 space-y-6"
                >
                  <div className="flex items-center gap-4 pb-4 border-b border-[#DCDDDA] dark:border-white/10">
                    <div className="w-16 h-16 rounded-2xl bg-[#171918] text-[#B7D96C] overflow-hidden flex items-center justify-center shrink-0">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-7 h-7" />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-lg font-bold">Client Profile</h2>
                      <label className="inline-block cursor-pointer text-xs font-semibold text-[#567617] dark:text-[#B7D96C] hover:underline">
                        Upload avatar photo (max 5 MB)
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleAvatarUpload(e)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="client-prof-name" className="block text-xs font-medium">
                        Full Name
                      </label>
                      <input
                        id="client-prof-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="client-prof-email" className="block text-xs font-medium">
                        Account Email
                      </label>
                      <input
                        id="client-prof-email"
                        type="email"
                        disabled
                        value={portalData.clientProfile.email}
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/10 bg-[#ECECE7] dark:bg-[#171918]/60 px-3.5 py-2.5 text-sm opacity-75"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="client-prof-company" className="block text-xs font-medium">
                        Company / Brand Name
                      </label>
                      <input
                        id="client-prof-company"
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Optional organization name"
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="client-prof-phone" className="block text-xs font-medium">
                        Phone Number
                      </label>
                      <input
                        id="client-prof-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+234 ..."
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-[#B7D96C] px-5 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                  >
                    {busy ? 'Saving...' : 'Save Profile'}
                  </button>
                </form>
              )}

              {/* ACCOUNT SETTINGS SECTION */}
              {section === 'settings' && portalData && (
                <div className="max-w-2xl space-y-6">
                  <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
                    <h2 className="font-display text-base font-bold">Portal &amp; Alert Preferences</h2>
                    <label className="flex items-center justify-between gap-4 text-xs cursor-pointer">
                      <div>
                        <div className="font-semibold">Project Update Alerts</div>
                        <div className="text-[#6C706C] dark:text-[#9CA19C]">
                          Receive notifications when new deliverables or invitations arrive.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={emailNotifications}
                        onChange={(e) => setEmailNotifications(e.target.checked)}
                      />
                    </label>
                    <div className="space-y-1.5">
                      <label htmlFor="portal-density" className="block text-xs font-semibold">
                        Reading Layout Preference
                      </label>
                      <select
                        id="portal-density"
                        value={portalDensity}
                        onChange={(e) =>
                          setPortalDensity(e.target.value as 'editorial' | 'compact')
                        }
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                      >
                        <option value="editorial">Editorial Gallery</option>
                        <option value="compact">Compact Deliverable List</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveNotificationPreference()}
                      className="rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918]"
                    >
                      Save Preferences
                    </button>
                  </div>

                  <form
                    onSubmit={handlePasswordUpdate}
                    className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-base font-bold flex items-center gap-2">
                        <Shield className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                        <span>Password &amp; Security</span>
                      </h2>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSendPasswordResetEmail()}
                        className="text-xs font-semibold underline underline-offset-2"
                      >
                        Email reset link
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="client-new-pw" className="block text-xs font-medium">
                          New Password
                        </label>
                        <input
                          id="client-new-pw"
                          type="password"
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="client-conf-pw" className="block text-xs font-medium">
                          Confirm Password
                        </label>
                        <input
                          id="client-conf-pw"
                          type="password"
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                    >
                      Update Password
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
