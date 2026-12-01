import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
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
  Trash2,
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
import { dismissClientNotification } from '../lib/phase8Api';
import { getSupabaseClient } from '../lib/supabase';
import { processProfileOrLogoFile } from '../lib/imageUploadHelper';
import {
  computeProjectProgress,
  formatDateShort,
  formatRelativeTime,
  getCategoryLabel,
  getStatusLabel,
  getStatusTone,
} from '../components/workspace/helpers';
import {
  Button,
  EmptyState,
  FormField,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  Select,
  StatusIndicator,
  getStatusIcon,
} from '../components/ui';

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
      setErrorMsg(res.error || 'Profile image upload must be under 10 MB.');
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

  const handleDismissNotification = async (id: string) => {
    await dismissClientNotification(accessToken, id);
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
    <div className="min-h-screen flex bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* Studio Ink Client Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:flex-col border-r border-white/10 bg-[#24262B] text-[#F6F3ED] shrink-0">
        <div className="h-[68px] px-5 border-b border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="CREOVIO Home"
            className="inline-flex items-center"
          >
            <BrandLogo size="sm" surface="dark" />
          </button>
        </div>

        <div className="px-5 py-4 border-b border-white/10">
          <div className="text-[0.875rem] font-semibold leading-[1.35] text-white">
            Client Portal
          </div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#C5C8CE] truncate mt-0.5">
            {portalData?.clientProfile.full_name || user?.email}
          </div>
        </div>

        <nav className="flex-1 p-3.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-[10px] px-3.5 py-2.5 text-[0.875rem] font-medium leading-[1.25] studio-transition ${
                  active
                    ? 'bg-[#315BDB] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2)]'
                    : 'text-[#C5C8CE] hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`text-[0.75rem] font-semibold leading-[1.35] tabular-nums ${
                      active ? 'text-white/90' : 'text-[#9397A1]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full flex items-center gap-2.5 rounded-[10px] px-3.5 py-2 text-[0.875rem] font-medium leading-[1.25] text-[#C5C8CE] hover:bg-white/8 hover:text-white studio-transition"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              onNavigate('/');
            }}
            className="w-full flex items-center gap-2.5 rounded-[10px] px-3.5 py-2 text-[0.875rem] font-medium leading-[1.25] text-[#FAD2C5] hover:bg-white/8 studio-transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-[68px] border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur px-5 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
              className="lg:hidden p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025]"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <h1 className="text-[1.25rem] sm:text-[1.5rem] font-semibold leading-[1.2] tracking-[-0.015em] truncate">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectSection('notifications')}
              aria-label="Open notifications"
              className="relative p-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
            >
              <Bell className="w-4 h-4" />
              {(portalData?.unreadCount ?? 0) > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#D77B60] text-white text-[0.625rem] font-semibold leading-4 text-center tabular-nums">
                  {portalData!.unreadCount > 99 ? '99+' : portalData!.unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-white/10 bg-[#24262B] text-[#F6F3ED] px-5 py-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full flex items-center justify-between rounded-[10px] px-3.5 py-2.5 text-[0.875rem] font-medium leading-[1.25] ${
                    section === item.id ? 'bg-[#315BDB] text-white' : 'text-[#C5C8CE]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-[0.75rem] font-semibold leading-[1.35] tabular-nums">
                      {item.count}
                    </span>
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
              className="w-full flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-[0.875rem] font-medium leading-[1.25] text-[#FAD2C5]"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        <main className="flex-1 mx-auto w-full max-w-[1440px] p-5 sm:p-8 space-y-8">
          {errorMsg && (
            <NotificationBanner
              tone="error"
              message={errorMsg}
              onDismiss={() => setErrorMsg(null)}
            />
          )}

          {infoMsg && (
            <NotificationBanner
              tone="success"
              message={infoMsg}
              onDismiss={() => setInfoMsg(null)}
            />
          )}

          {loading && !portalData ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <>
              {/* OVERVIEW SECTION */}
              {section === 'overview' && portalData && (
                <div className="space-y-8">
                  <div className="rounded-2xl bg-[#24262B] dark:bg-[#1E2025] border border-[#24262B] dark:border-white/10 text-[#F6F3ED] p-7 sm:p-9 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="space-y-2 max-w-xl">
                      <p className="text-[0.75rem] font-medium leading-[1.35] text-[#B8CBFF]">
                        Client Workspace &middot; {portalData.clientProfile.email}
                      </p>
                      <h2 className="text-[1.5rem] sm:text-[1.75rem] font-semibold leading-[1.25] tracking-[-0.015em]">
                        Welcome, {portalData.clientProfile.full_name}
                      </h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#C5C8CE]">
                        Review creative presentations, collaborate on revisions, and download
                        authorized zero-loss deliverables across every studio working with you.
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-6 border-t md:border-t-0 md:border-l border-white/12 pt-4 md:pt-0 md:pl-8 text-left">
                      <div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1]">
                          Projects
                        </div>
                        <div className="text-[1.5rem] font-semibold leading-[1.2] tabular-nums mt-1">
                          {portalData.projects.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1]">
                          Pending Invites
                        </div>
                        <div className="text-[1.5rem] font-semibold leading-[1.2] tabular-nums mt-1">
                          {pendingInvitations.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1]">
                          Unread Alerts
                        </div>
                        <div className="text-[1.5rem] font-semibold leading-[1.2] tabular-nums mt-1">
                          {portalData.unreadCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pending Invitations Quick Action */}
                  {pendingInvitations.length > 0 && (
                    <section className="space-y-4">
                      <div className="flex items-center justify-between gap-4">
                        <h3 className="text-[1.3125rem] font-semibold leading-[1.3]">
                          Pending Project Invitations
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('invitations')}
                          className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
                        >
                          View all invitations
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {pendingInvitations.slice(0, 4).map((inv) => (
                          <div
                            key={inv.id}
                            className="rounded-2xl border border-[#B8CAEE] dark:border-[#315BDB]/40 bg-white dark:bg-[#1E2025] p-6 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                          >
                            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                              {inv.studioName} &middot; {getCategoryLabel(inv.templateCategory)}
                            </div>
                            <h4 className="text-[1rem] font-semibold leading-[1.35]">{inv.projectTitle}</h4>
                            {inv.message && (
                              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] italic">
                                &ldquo;{inv.message}&rdquo;
                              </p>
                            )}
                            <div className="flex items-center gap-2.5 pt-1">
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleAcceptInvite(inv.id)}
                              >
                                Accept &amp; Open
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleDeclineInvite(inv.id)}
                              >
                                Decline
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Active Projects Snapshot */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="text-[1.3125rem] font-semibold leading-[1.3]">
                        Your Shared Projects
                      </h3>
                      {portalData.projects.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectSection('projects')}
                          className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
                        >
                          Open project directory
                        </button>
                      )}
                    </div>

                    {portalData.projects.length === 0 ? (
                      <EmptyState
                        icon={<FolderKanban className="w-5 h-5" />}
                        title="No assigned projects yet"
                        description={`When a creative studio invites your email (${portalData.clientProfile.email}) or you accept an invitation link, projects from any studio appear here.`}
                      />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {portalData.projects.slice(0, 6).map((proj) => {
                          const progress = computeProjectProgress(proj.status);
                          return (
                            <div
                              key={proj.accessId}
                              className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-hidden flex flex-col justify-between shadow-[0_1px_2px_rgba(36,38,43,0.04)] hover:border-[#315BDB]/45 studio-transition"
                            >
                              <div>
                                <div className="aspect-video bg-[#24262B] overflow-hidden flex items-center justify-center">
                                  {proj.coverImageUrl ? (
                                    <img
                                      src={proj.coverImageUrl}
                                      alt={proj.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-[1rem] font-semibold leading-[1.35] text-[#DCE5F8]">
                                      {proj.studioName}
                                    </span>
                                  )}
                                </div>
                                <div className="p-5 space-y-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] truncate">
                                      {proj.studioName}
                                    </span>
                                    <StatusIndicator
                                      label={getStatusLabel(proj.status)}
                                      tone={getStatusTone(proj.status)}
                                      icon={getStatusIcon(proj.status)}
                                    />
                                  </div>
                                  <h4 className="text-[1rem] font-semibold leading-[1.35]">
                                    {proj.title}
                                  </h4>
                                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                    {getCategoryLabel(proj.templateCategory)} &middot;{' '}
                                    {proj.deliverablesCount} shared deliverables
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                      <span>Delivery Progress</span>
                                      <span>{progress}%</span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-[#315BDB] studio-transition"
                                        style={{ width: `${progress}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <div className="px-5 pb-5 pt-3 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-2">
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    onNavigate(`/client/projects/${proj.projectId}` as AppRoute)
                                  }
                                >
                                  <span>Open Project</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Button>
                                {proj.isWebsitePublished && proj.websiteSlug && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onNavigate(`/p/${proj.websiteSlug}` as AppRoute)
                                    }
                                    className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
                                  >
                                    <span>Website</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* MY PROJECTS SECTION */}
              {section === 'projects' && portalData && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                      All active projects shared with your account across studios.
                    </p>
                    <div className="relative w-full sm:w-72">
                      <Search className="w-4 h-4 text-[#5B5F68] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        type="search"
                        value={projectSearch}
                        onChange={(e) => setProjectSearch(e.target.value)}
                        placeholder="Search by project or studio..."
                        aria-label="Search client projects"
                        className="pl-10"
                      />
                    </div>
                  </div>

                  {filteredProjects.length === 0 ? (
                    <EmptyState
                      icon={<FolderKanban className="w-5 h-5" />}
                      title="No matching projects"
                      description="No shared projects match your current search filter."
                    />
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredProjects.map((proj) => {
                        const progress = computeProjectProgress(proj.status);
                        return (
                          <div
                            key={proj.accessId}
                            className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-hidden flex flex-col justify-between shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                          >
                            <div>
                              <div className="aspect-video bg-[#24262B] overflow-hidden flex items-center justify-center">
                                {proj.coverImageUrl ? (
                                  <img
                                    src={proj.coverImageUrl}
                                    alt={proj.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[1rem] font-semibold leading-[1.35] text-[#DCE5F8]">
                                    {proj.studioName}
                                  </span>
                                )}
                              </div>
                              <div className="p-5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] truncate">
                                    {proj.studioName}
                                  </span>
                                  <StatusIndicator
                                    label={getStatusLabel(proj.status)}
                                    tone={getStatusTone(proj.status)}
                                    icon={getStatusIcon(proj.status)}
                                  />
                                </div>
                                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                                  {proj.title}
                                </h3>
                                {proj.description && (
                                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] line-clamp-2">
                                    {proj.description}
                                  </p>
                                )}
                                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                  {getCategoryLabel(proj.templateCategory)} &middot;{' '}
                                  {proj.deliverablesCount} files &middot; Updated{' '}
                                  {formatDateShort(proj.updatedAt)}
                                </div>
                                <div className="space-y-1 pt-0.5">
                                  <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                    <span>Progress</span>
                                    <span>{progress}%</span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#315BDB]"
                                      style={{ width: `${progress}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="px-5 pb-5 pt-3 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-2">
                              <Button
                                size="sm"
                                onClick={() =>
                                  onNavigate(`/client/projects/${proj.projectId}` as AppRoute)
                                }
                              >
                                <span>Open Project</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Button>
                              {proj.isWebsitePublished && proj.websiteSlug && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate(`/p/${proj.websiteSlug}` as AppRoute)}
                                  className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
                                >
                                  <span>Open Website</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* INVITATIONS SECTION */}
              {section === 'invitations' && portalData && (
                <div className="space-y-4">
                  <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                    Manage project invitations sent to{' '}
                    <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                      {portalData.clientProfile.email}
                    </strong>
                    .
                  </p>

                  {portalData.invitations.length === 0 ? (
                    <EmptyState
                      icon={<Mail className="w-5 h-5" />}
                      title="No invitations yet"
                      description="Project invitations sent to your email address by creative studios will appear here."
                    />
                  ) : (
                    <div className="space-y-3">
                      {portalData.invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                              <span>{inv.studioName}</span>
                              <span>&middot;</span>
                              <span>{getCategoryLabel(inv.templateCategory)}</span>
                              <StatusIndicator
                                label={inv.invitationStatus}
                                tone={
                                  inv.invitationStatus === 'accepted'
                                    ? 'sage'
                                    : inv.invitationStatus === 'pending'
                                      ? 'cobalt'
                                      : 'neutral'
                                }
                                icon={getStatusIcon(inv.invitationStatus)}
                              />
                            </div>
                            <h3 className="text-[1rem] font-semibold leading-[1.35]">{inv.projectTitle}</h3>
                            {inv.message && (
                              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                                {inv.message}
                              </p>
                            )}
                            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              Sent {formatDateShort(inv.createdAt)} &middot; Expires{' '}
                              {formatDateShort(inv.expiresAt)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {inv.invitationStatus === 'pending' ? (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleAcceptInvite(inv.id)}
                                >
                                  Accept Invitation
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => void handleDeclineInvite(inv.id)}
                                >
                                  Decline
                                </Button>
                              </>
                            ) : inv.invitationStatus === 'accepted' ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  onNavigate(`/client/projects/${inv.projectId}` as AppRoute)
                                }
                              >
                                <span>Open Project</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Button>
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
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                      Updates when studios invite you, share presentations, or release deliverables.
                    </p>
                    {portalData.unreadCount > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleMarkAllRead()}
                        icon={<Check className="w-3.5 h-3.5" />}
                      >
                        Mark All Read
                      </Button>
                    )}
                  </div>

                  {portalData.notifications.length === 0 ? (
                    <EmptyState
                      icon={<Bell className="w-5 h-5" />}
                      title="No notifications yet"
                      description="Updates about new deliverables, invitations, and project milestones appear here."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {portalData.notifications.map((notif) => (
                        <div
                          key={notif.id}
                          className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            notif.is_read
                              ? 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] opacity-85'
                              : 'border-[#B8CAEE] dark:border-[#315BDB]/45 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {!notif.is_read && (
                                <span className="text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4]">
                                  Unread
                                </span>
                              )}
                              <span className="text-[0.9375rem] font-semibold leading-[1.35]">
                                {notif.title}
                              </span>
                              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                &middot; {formatRelativeTime(notif.created_at)}
                              </span>
                            </div>
                            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                              {notif.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {notif.project_id && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  onNavigate(`/client/projects/${notif.project_id}` as AppRoute)
                                }
                              >
                                View
                              </Button>
                            )}
                            {!notif.is_read && (
                              <button
                                type="button"
                                onClick={() => void handleMarkNotificationRead(notif.id)}
                                className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                              >
                                Mark Read
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDismissNotification(notif.id)}
                              aria-label="Dismiss notification"
                              title="Dismiss notification"
                              className="p-1.5 rounded-lg text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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
                  className="max-w-2xl rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 sm:p-8 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                >
                  <div className="flex items-center gap-4 pb-4 border-b border-[#E7E5DF] dark:border-white/10">
                    <div className="w-16 h-16 rounded-2xl bg-[#24262B] text-[#DCE5F8] overflow-hidden flex items-center justify-center shrink-0">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-7 h-7" />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Client Profile</h2>
                      <label className="inline-block cursor-pointer text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline">
                        Upload avatar photo (max 10 MB)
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
                    <FormField label="Full Name" htmlFor="client-prof-name" required>
                      <Input
                        id="client-prof-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </FormField>
                    <FormField label="Account Email" htmlFor="client-prof-email">
                      <Input
                        id="client-prof-email"
                        type="email"
                        disabled
                        value={portalData.clientProfile.email}
                      />
                    </FormField>
                    <FormField label="Company / Brand Name" htmlFor="client-prof-company">
                      <Input
                        id="client-prof-company"
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Optional organization name"
                      />
                    </FormField>
                    <FormField label="Phone Number" htmlFor="client-prof-phone">
                      <Input
                        id="client-prof-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+234 ..."
                        className="tabular-nums"
                      />
                    </FormField>
                  </div>

                  <Button type="submit" disabled={busy}>
                    {busy ? 'Saving...' : 'Save Profile'}
                  </Button>
                </form>
              )}

              {/* ACCOUNT SETTINGS SECTION */}
              {section === 'settings' && portalData && (
                <div className="max-w-2xl space-y-6">
                  <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                      Portal &amp; Alert Preferences
                    </h2>
                    <label className="flex items-center justify-between gap-4 cursor-pointer">
                      <div>
                        <div className="text-[1rem] font-semibold leading-[1.35]">
                          Project Update Alerts
                        </div>
                        <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                          Receive notifications when new deliverables or invitations arrive.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={emailNotifications}
                        onChange={(e) => setEmailNotifications(e.target.checked)}
                        className="h-4 w-4 accent-[#315BDB]"
                      />
                    </label>
                    <FormField label="Reading Layout Preference" htmlFor="portal-density">
                      <Select
                        id="portal-density"
                        value={portalDensity}
                        onChange={(e) =>
                          setPortalDensity(e.target.value as 'editorial' | 'compact')
                        }
                      >
                        <option value="editorial">Editorial Gallery</option>
                        <option value="compact">Compact Deliverable List</option>
                      </Select>
                    </FormField>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleSaveNotificationPreference()}
                    >
                      Save Preferences
                    </Button>
                  </div>

                  <form
                    onSubmit={handlePasswordUpdate}
                    className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-[1.3125rem] font-semibold leading-[1.3] flex items-center gap-2">
                        <Shield className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                        <span>Password &amp; Security</span>
                      </h2>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSendPasswordResetEmail()}
                        className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                      >
                        Email reset link
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField label="New Password" htmlFor="client-new-pw">
                        <Input
                          id="client-new-pw"
                          type="password"
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                        />
                      </FormField>
                      <FormField label="Confirm Password" htmlFor="client-conf-pw">
                        <Input
                          id="client-conf-pw"
                          type="password"
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                        />
                      </FormField>
                    </div>

                    <Button type="submit" disabled={busy}>
                      Update Password
                    </Button>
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
