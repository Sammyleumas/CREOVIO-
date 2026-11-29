import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  CreditCard,
  FolderKanban,
  HardDrive,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PackageCheck,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../components/layout/Navbar';
import { BrandLogo } from '../components/common/BrandLogo';
import type {
  ClientRecord,
  DashboardSnapshot,
  ProjectRecord,
  WorkspaceMember,
} from '../types/database';
import { PROJECT_STATUSES } from '../types/database';
import type { CreatorNotificationRecord } from '../types/collaboration';
import {
  fetchClients,
  fetchDashboardSnapshot,
  fetchProjects,
  fetchTeamMembers,
} from '../lib/workspaceApi';
import {
  fetchCreatorNotifications,
  markAllCreatorNotificationsRead,
  markCreatorNotificationRead,
} from '../lib/collaborationApi';
import { getSupabaseClient } from '../lib/supabase';
import { TEMPLATE_BLUEPRINTS } from '../lib/websiteTemplates';
import {
  DashboardOverview,
  type WorkspaceSection,
} from '../components/workspace/DashboardOverview';
import { WorkspaceSettingsView } from '../components/workspace/WorkspaceSettingsView';
import { ProjectsManagerView } from '../components/workspace/ProjectsManagerView';
import { ProjectDetailView } from '../components/workspace/ProjectDetailView';
import { ClientsManagerView } from '../components/workspace/ClientsManagerView';
import { TeamManagerView } from '../components/workspace/TeamManagerView';
import { CreateProjectWizard } from '../components/workspace/CreateProjectWizard';
import { ProjectFilesManager } from '../components/workspace/ProjectFilesManager';
import { ProjectCollaborationHub } from '../components/collaboration/ProjectCollaborationHub';
import {
  formatBytes,
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
  getStatusLabel,
  getVisibilityLabel,
} from '../components/workspace/helpers';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  StatusIndicator,
  getProjectStatusTone,
  getStatusIcon,
} from '../components/ui';

interface WorkspaceShellPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenSetupGuide: () => void;
}

export function WorkspaceShellPage({ onNavigate, onOpenSetupGuide }: WorkspaceShellPageProps) {
  const {
    user,
    session,
    profile,
    workspace,
    bootstrap,
    configStatus,
    theme,
    toggleTheme,
    signOut,
    refreshWorkspace,
  } = useAuth();

  const [activeNav, setActiveNav] = useState<WorkspaceSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [teamMembers, setTeamMembers] = useState<WorkspaceMember[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectInitialTab, setProjectInitialTab] = useState<'files' | 'collaboration'>('files');
  const [uploadProjectId, setUploadProjectId] = useState<string>('');
  const [messagesProjectId, setMessagesProjectId] = useState<string>('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [openAddClientFlag, setOpenAddClientFlag] = useState(false);

  const [notifications, setNotifications] = useState<CreatorNotificationRecord[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);

  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyReport, setVerifyReport] = useState<{
    ok?: boolean;
    message?: string;
    checkedAt?: string;
  } | null>(null);

  const accessToken = session?.access_token || '';
  const workspaceId = workspace?.id || '';
  const userId = user?.id || '';
  const actorName = profile?.full_name || user?.email || 'Creator';
  const isSuperAdmin = profile?.role === 'super_admin';

  const loadNotifications = useCallback(async () => {
    if (!accessToken) return;
    const res = await fetchCreatorNotifications(accessToken);
    if (res.data) {
      setNotifications(res.data.notifications);
      setUnreadNotifCount(res.data.unreadCount);
    }
  }, [accessToken]);

  const loadAllWorkspaceRecords = useCallback(async () => {
    if (!accessToken || !workspaceId) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const [dashRes, projRes, cliRes, teamRes] = await Promise.all([
        fetchDashboardSnapshot(accessToken, workspaceId),
        fetchProjects(accessToken, workspaceId),
        fetchClients(accessToken, workspaceId),
        fetchTeamMembers(accessToken, workspaceId),
      ]);

      if (dashRes.data) setSnapshot(dashRes.data);
      if (projRes.projects) setProjects(projRes.projects);
      if (cliRes.clients) setClients(cliRes.clients);
      if (teamRes.members) setTeamMembers(teamRes.members);

      const firstError = dashRes.error || projRes.error || cliRes.error;
      if (firstError) setDataError(firstError);
    } finally {
      setLoadingData(false);
    }
  }, [accessToken, workspaceId]);

  useEffect(() => {
    void loadAllWorkspaceRecords();
    void loadNotifications();
  }, [loadAllWorkspaceRecords, loadNotifications]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !userId || !accessToken) return;
    const channel = supabase
      .channel(`creator-notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadNotifications();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, accessToken, loadNotifications]);

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === uploadProjectId)) {
      setUploadProjectId(projects[0].id);
    }
    if (projects.length > 0 && !projects.some((p) => p.id === messagesProjectId)) {
      setMessagesProjectId(projects[0].id);
    }
  }, [projects, uploadProjectId, messagesProjectId]);

  const navItems: Array<{ id: WorkspaceSection; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'clients', label: 'Clients', icon: Users },
    { id: 'deliveries', label: 'Deliveries', icon: PackageCheck },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'uploads', label: 'Files', icon: HardDrive },
    { id: 'team', label: 'Team', icon: ShieldCheck },
    { id: 'templates', label: 'Templates', icon: LayoutTemplate },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
    ...(isSuperAdmin
      ? [{ id: 'admin' as WorkspaceSection, label: 'Admin Console', icon: ShieldAlert }]
      : []),
  ];

  const handleSelectNav = (section: WorkspaceSection) => {
    setActiveNav(section);
    setNotifDropdownOpen(false);
    if (section !== 'projects') {
      setSelectedProjectId(null);
    }
    setMobileMenuOpen(false);
  };

  const handleOpenProjectDetail = (
    projectId: string,
    tab: 'files' | 'collaboration' = 'files'
  ) => {
    setProjectInitialTab(tab);
    setSelectedProjectId(projectId);
    setActiveNav('projects');
    setNotifDropdownOpen(false);
    setMobileMenuOpen(false);
  };

  const handleMarkNotifRead = async (notifId: string) => {
    await markCreatorNotificationRead(accessToken, notifId);
    await loadNotifications();
  };

  const handleMarkAllNotifsRead = async () => {
    await markAllCreatorNotificationsRead(accessToken);
    await loadNotifications();
  };

  const handleSignOut = async () => {
    await signOut();
    onNavigate('/');
  };

  const handleRunLiveVerify = async () => {
    setVerifyLoading(true);
    try {
      const res = await fetch('/api/config/verify-supabase');
      const json = (await res.json().catch(() => ({}))) as {
        connected?: boolean;
        message?: string;
        error?: string;
      };
      setVerifyReport({
        ok: res.ok && Boolean(json.connected ?? res.ok),
        message: json.message || json.error || (res.ok ? 'Supabase connection verified.' : 'Verification check failed.'),
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setVerifyReport({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach verification endpoint.',
        checkedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      setVerifyLoading(false);
    }
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const activeNavLabel =
    activeNav === 'billing'
      ? 'Plan & Billing'
      : activeNav === 'projects' && selectedProject
        ? selectedProject.title
        : navItems.find((n) => n.id === activeNav)?.label || 'Dashboard';

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#24262B] text-[#F6F3ED] p-4">
      <div className="space-y-6 overflow-y-auto pr-0.5">
        <div className="flex items-center justify-between px-2 pt-1">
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
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-2 rounded-lg text-[#C5C8CE] hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Close workspace navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[0.875rem] font-medium leading-[1.25] studio-transition ${
                  isActive
                    ? 'bg-[#315BDB] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2)]'
                    : 'text-[#C5C8CE] hover:bg-white/8 hover:text-[#F6F3ED]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={() => handleSelectNav('billing')}
          className={`w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[0.75rem] font-medium studio-transition ${
            activeNav === 'billing'
              ? 'bg-[#315BDB] text-white'
              : 'bg-white/6 text-[#C5C8CE] hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{bootstrap?.subscription?.plan_name || 'Starter'} Plan</span>
          </span>
          <span className="text-[0.75rem] opacity-80 shrink-0">Manage</span>
        </button>

        <div className="px-2 flex items-center gap-2.5">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name || 'Creator'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#315BDB] text-white text-[0.75rem] font-semibold flex items-center justify-center shrink-0">
              {(profile?.full_name || user?.email || 'C').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[0.875rem] font-semibold leading-[1.25] text-[#F6F3ED] truncate">
              {workspace?.studio_name || 'Studio Setup'}
            </div>
            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1] truncate">
              {profile?.email || user?.email}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] text-[#C5C8CE] hover:bg-white/8 hover:text-white studio-transition"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  const stats = snapshot?.stats ?? bootstrap?.stats;
  const quotaBytes =
    bootstrap?.subscription?.storage_limit_bytes ?? workspace?.storage_quota_bytes ?? 5368709120;
  const usedBytes = stats?.storageUsedBytes ?? 0;

  return (
    <div className="min-h-screen flex bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED]">
      {/* Desktop Studio Ink Sidebar (~248px) */}
      <aside className="hidden md:block w-[248px] shrink-0 border-r border-[#E7E5DF] dark:border-white/10">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Responsive Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full border-r border-white/10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (~68px) */}
        <header className="sticky top-0 z-30 h-[68px] flex items-center justify-between gap-4 border-b border-[#E7E5DF] dark:border-white/10 bg-white/95 dark:bg-[#1E2025]/95 backdrop-blur px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Open workspace navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="md:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden sm:flex items-center gap-2 text-[0.8125rem] font-medium text-[#5B5F68] dark:text-[#9397A1] truncate">
              <span className="truncate">{workspace?.studio_name || 'Creator Workspace'}</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#24262B] dark:text-[#F6F3ED] font-semibold truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setWizardOpen(true)}
              disabled={!workspaceId}
              className="hidden sm:inline-flex"
            >
              New Project
            </Button>

            <button
              type="button"
              onClick={() => setNotifDropdownOpen((prev) => !prev)}
              aria-label="Open collaboration notifications"
              className="relative p-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#315BDB] text-white text-[0.75rem] font-semibold leading-[1] flex items-center justify-center tabular-nums border border-white dark:border-[#1E2025]">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>

            {notifDropdownOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] shadow-xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-2">
                  <div className="text-[1rem] font-semibold leading-[1.35]">Notifications</div>
                  <div className="flex items-center gap-2">
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllNotifsRead()}
                        className="inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifDropdownOpen(false)}
                      aria-label="Close notifications"
                      className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#E7E5DF] dark:divide-white/10">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      No notifications yet. Client messages, annotations, revisions, and approval decisions appear here live.
                    </div>
                  ) : (
                    notifications.slice(0, 15).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 space-y-1.5 ${
                          !n.read_at ? 'bg-[#DCE5F8]/40 dark:bg-[#315BDB]/15' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[0.875rem] font-semibold leading-[1.35]">
                            {n.title}
                          </span>
                          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                        {n.body && (
                          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] line-clamp-2">
                            {n.body}
                          </p>
                        )}
                        <div className="flex items-center gap-3 pt-0.5">
                          {n.project_id && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.read_at) void handleMarkNotifRead(n.id);
                                handleOpenProjectDetail(n.project_id!, 'collaboration');
                              }}
                              className="text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                            >
                              Open Project
                            </button>
                          )}
                          {!n.read_at && (
                            <button
                              type="button"
                              onClick={() => void handleMarkNotifRead(n.id)}
                              className="text-[0.8125rem] font-medium text-[#5B5F68] dark:text-[#9397A1] hover:underline"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-[1440px] w-full mx-auto">
          {!workspaceId ? (
            <Card padding="lg" tone="white" className="max-w-xl space-y-4">
              <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                Complete Studio Onboarding
              </h1>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                Your studio workspace record is not initialized yet. Complete studio onboarding or verify your Supabase schema migrations to start managing projects and clients.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" onClick={() => onNavigate('/onboarding')}>
                  Open Studio Onboarding
                </Button>
                <Button variant="outline" onClick={onOpenSetupGuide}>
                  View SQL Setup Guide
                </Button>
              </div>
            </Card>
          ) : (
            <>
              {activeNav === 'overview' && (
                <DashboardOverview
                  profile={profile}
                  workspace={workspace}
                  bootstrap={bootstrap}
                  snapshot={snapshot}
                  projects={projects}
                  notifications={notifications}
                  loading={loadingData}
                  error={dataError}
                  configStatus={configStatus}
                  onRetry={loadAllWorkspaceRecords}
                  onNavigateSection={handleSelectNav}
                  onOpenCreateProject={() => setWizardOpen(true)}
                  onOpenInviteClient={() => {
                    setOpenAddClientFlag(true);
                    setActiveNav('clients');
                  }}
                  onOpenProjectDetail={handleOpenProjectDetail}
                  onOpenSetupGuide={onOpenSetupGuide}
                />
              )}

              {activeNav === 'projects' &&
                (selectedProjectId ? (
                  <ProjectDetailView
                    projectId={selectedProjectId}
                    initialProject={selectedProject}
                    initialDetailTab={projectInitialTab}
                    accessToken={accessToken}
                    userId={userId}
                    actorName={actorName}
                    workspaceId={workspaceId}
                    studioName={workspace?.studio_name}
                    contactEmail={workspace?.contact_email || undefined}
                    websiteUrl={workspace?.website_url || undefined}
                    clients={clients}
                    teamMembers={teamMembers}
                    onBack={() => {
                      setSelectedProjectId(null);
                      setProjectInitialTab('files');
                    }}
                    onUpdated={async () => {
                      await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                    }}
                    onDuplicated={async (duplicated) => {
                      await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                      setProjectInitialTab('files');
                      setSelectedProjectId(duplicated.id);
                    }}
                    onDeleted={async () => {
                      setSelectedProjectId(null);
                      setProjectInitialTab('files');
                      await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                    }}
                    onStorageChanged={async () => {
                      await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                    }}
                    onOpenSetupGuide={onOpenSetupGuide}
                  />
                ) : (
                  <ProjectsManagerView
                    projects={projects}
                    clients={clients}
                    loading={loadingData}
                    error={dataError}
                    accessToken={accessToken}
                    userId={userId}
                    actorName={actorName}
                    workspaceId={workspaceId}
                    onRetry={loadAllWorkspaceRecords}
                    onOpenCreateWizard={() => setWizardOpen(true)}
                    onSelectProject={(proj) => handleOpenProjectDetail(proj.id, 'files')}
                    onProjectsChanged={async () => {
                      await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                    }}
                  />
                ))}

              {activeNav === 'clients' && (
                <ClientsManagerView
                  clients={clients}
                  projects={projects}
                  loading={loadingData}
                  error={dataError}
                  accessToken={accessToken}
                  workspaceId={workspaceId}
                  openCreateImmediately={openAddClientFlag}
                  onConsumeOpenCreate={() => setOpenAddClientFlag(false)}
                  onClientsChanged={async () => {
                    await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                  }}
                  onOpenProjectDetail={handleOpenProjectDetail}
                />
              )}

              {activeNav === 'deliveries' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                        Deliveries &amp; Client Access
                      </h1>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
                        Monitor portal readiness, revision allowances, publication state, and client handoffs across every project.
                      </p>
                    </div>
                    <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setWizardOpen(true)}>
                      New Project
                    </Button>
                  </div>

                  <DataTable
                    rows={projects.filter((p) => p.status !== 'archived')}
                    rowKey={(row) => row.id}
                    onRowClick={(row) => handleOpenProjectDetail(row.id, 'files')}
                    emptyState={
                      <EmptyState
                        icon={<PackageCheck className="w-5 h-5" />}
                        title="No deliveries configured yet"
                        description="Create a project and upload original assets to manage download rules, guest tokens, and client approvals."
                        action={
                          <Button variant="primary" onClick={() => setWizardOpen(true)}>
                            Create First Project
                          </Button>
                        }
                      />
                    }
                    columns={[
                      {
                        key: 'project',
                        header: 'Project',
                        render: (row) => (
                          <div>
                            <div className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                              {row.title}
                            </div>
                            <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                              {getCategoryShortLabel(row.template_category)}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: 'client',
                        header: 'Client',
                        render: (row) => (
                          <span className="text-[0.875rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                            {row.client
                              ? `${row.client.full_name}${row.client.company_name ? ` · ${row.client.company_name}` : ''}`
                              : 'Unassigned'}
                          </span>
                        ),
                      },
                      {
                        key: 'visibility',
                        header: 'Portal Access',
                        render: (row) => (
                          <span className="inline-flex items-center gap-1.5 text-[0.8125rem] text-[#24262B] dark:text-[#F6F3ED]">
                            <Lock className="w-3.5 h-3.5 text-[#5B5F68]" />
                            <span>{getVisibilityLabel(row.visibility)}</span>
                          </span>
                        ),
                      },
                      {
                        key: 'revisions',
                        header: 'Revisions',
                        align: 'right',
                        render: (row) => (
                          <span className="text-[0.8125rem] tabular-nums text-[#5B5F68] dark:text-[#C5C8CE]">
                            {row.revisions_used} / {row.revision_limit}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Delivery Stage',
                        render: (row) => (
                          <StatusIndicator
                            label={getStatusLabel(row.status)}
                            tone={getProjectStatusTone(row.status)}
                            icon={getStatusIcon(row.status)}
                          />
                        ),
                      },
                      {
                        key: 'deadline',
                        header: 'Due Date',
                        align: 'right',
                        render: (row) => (
                          <span className="text-[0.8125rem] tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                            {formatDateShort(row.deadline)}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              )}

              {activeNav === 'team' && (
                <TeamManagerView
                  members={teamMembers}
                  accessToken={accessToken}
                  workspaceId={workspaceId}
                  userId={userId}
                  onTeamChanged={loadAllWorkspaceRecords}
                />
              )}

              {activeNav === 'settings' && (
                <WorkspaceSettingsView
                  accessToken={accessToken}
                  userId={userId}
                  profile={profile}
                  workspace={workspace}
                  onSaved={async () => {
                    await Promise.all([refreshWorkspace(), loadAllWorkspaceRecords()]);
                  }}
                />
              )}

              {activeNav === 'uploads' && (
                <div className="space-y-6">
                  <Card padding="md" tone="white" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                        Files &amp; Original Asset Vault
                      </h1>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                        Upload bit-identical deliverables to private studio storage with TUS resumable transfers and streaming SHA-256 verification.
                      </p>
                    </div>

                    {projects.length > 0 && (
                      <div className="min-w-[240px]">
                        <label
                          htmlFor="upload-manager-project-select"
                          className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] mb-1"
                        >
                          Target Project
                        </label>
                        <select
                          id="upload-manager-project-select"
                          value={uploadProjectId}
                          onChange={(e) => setUploadProjectId(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-semibold focus:outline-none"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </Card>

                  {projects.length === 0 ? (
                    <EmptyState
                      icon={<HardDrive className="w-5 h-5" />}
                      title="Create a project before uploading files"
                      description="Every deliverable belongs to an isolated project folder inside your studio vault."
                      action={
                        <Button variant="primary" onClick={() => setWizardOpen(true)}>
                          Create New Project
                        </Button>
                      }
                    />
                  ) : (
                    (() => {
                      const targetProject =
                        projects.find((p) => p.id === uploadProjectId) ?? projects[0];
                      return (
                        <ProjectFilesManager
                          projectId={targetProject.id}
                          projectTitle={targetProject.title}
                          workspaceId={workspaceId}
                          accessToken={accessToken}
                          onStorageChanged={async () => {
                            await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
                          }}
                          onOpenSetupGuide={onOpenSetupGuide}
                        />
                      );
                    })()
                  )}
                </div>
              )}

              {activeNav === 'messages' && (
                <div className="space-y-6">
                  <Card padding="md" tone="white" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                        Project Messages &amp; Review Hub
                      </h1>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                        Real-time client and studio threads, pinned creative feedback, revisions, and deliverable approvals.
                      </p>
                    </div>

                    {projects.length > 0 && (
                      <div className="min-w-[240px]">
                        <label
                          htmlFor="messages-hub-project-select"
                          className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] mb-1"
                        >
                          Active Project Thread
                        </label>
                        <select
                          id="messages-hub-project-select"
                          value={messagesProjectId}
                          onChange={(e) => setMessagesProjectId(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-semibold focus:outline-none"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </Card>

                  {projects.length === 0 ? (
                    <EmptyState
                      icon={<MessageSquare className="w-5 h-5" />}
                      title="Start a project to collaborate"
                      description="Messaging, file annotations, revision rounds, and client approvals are organized per project."
                      action={
                        <Button variant="primary" onClick={() => setWizardOpen(true)}>
                          Create New Project
                        </Button>
                      }
                    />
                  ) : (
                    (() => {
                      const targetProject =
                        projects.find((p) => p.id === messagesProjectId) ?? projects[0];
                      return (
                        <ProjectCollaborationHub
                          projectId={targetProject.id}
                          projectTitle={targetProject.title}
                          accessToken={accessToken}
                          currentUserId={userId}
                          currentUserName={actorName}
                          actorRole="creator"
                          canManage={true}
                          initialTab="messages"
                          onProjectUpdated={async () => {
                            await Promise.all([
                              loadAllWorkspaceRecords(),
                              refreshWorkspace(),
                              loadNotifications(),
                            ]);
                          }}
                        />
                      );
                    })()
                  )}
                </div>
              )}

              {activeNav === 'templates' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                        Creative Presentation Templates
                      </h1>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1 max-w-2xl">
                        Five purpose-built showcase structures tailored for photography, film screening, graphic print, brand guidelines, and web delivery.
                      </p>
                    </div>
                    <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setWizardOpen(true)}>
                      Launch Project Wizard
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {Object.values(TEMPLATE_BLUEPRINTS).map((tpl) => {
                      const matchingProjects = projects.filter(
                        (p) => p.template_category === tpl.type
                      );
                      return (
                        <Card key={tpl.type} padding="none" tone="white" className="overflow-hidden flex flex-col justify-between">
                          <div>
                            <div className="aspect-[16/10] bg-[#24262B] overflow-hidden">
                              <img
                                src={tpl.previewImageUrl}
                                alt={tpl.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-5 space-y-3">
                              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                                {tpl.suitableCategory} &middot;{' '}
                                <span className="tabular-nums">
                                  {matchingProjects.length} active
                                </span>
                              </div>
                              <h2 className="text-[1.125rem] font-semibold leading-[1.3]">
                                {tpl.name}
                              </h2>
                              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                                {tpl.tagline}
                              </p>
                              <ul className="space-y-1.5 pt-2 border-t border-[#E7E5DF] dark:border-white/10 text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                                {tpl.highlights.slice(0, 3).map((item) => (
                                  <li key={item} className="leading-[1.45]">
                                    &bull; {item}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>

                          <div className="px-5 py-3.5 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-3">
                            {matchingProjects.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleOpenProjectDetail(matchingProjects[0].id, 'files')}
                                className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                              >
                                <span>Open {matchingProjects[0].title}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                                Ready for new project
                              </span>
                            )}
                            <Button variant="outline" size="sm" onClick={() => setWizardOpen(true)}>
                              Use Template
                            </Button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeNav === 'analytics' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                      Workspace Analytics
                    </h1>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
                      Live breakdowns derived directly from your studio projects, revision cycles, and storage vault.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Total Projects
                      </div>
                      <div className="text-[1.875rem] font-semibold mt-1 tabular-nums">
                        {projects.length}
                      </div>
                      <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                        {stats?.completedProjects ?? 0} approved or completed
                      </div>
                    </Card>
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Connected Clients
                      </div>
                      <div className="text-[1.875rem] font-semibold mt-1 tabular-nums">
                        {clients.length}
                      </div>
                      <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                        {clients.filter((c) => c.invite_status === 'accepted').length} portal accounts active
                      </div>
                    </Card>
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Total Revisions Logged
                      </div>
                      <div className="text-[1.875rem] font-semibold mt-1 tabular-nums">
                        {projects.reduce((acc, p) => acc + (p.revisions_used || 0), 0)}
                      </div>
                      <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                        {stats?.pendingRevisionsCount ?? 0} currently open
                      </div>
                    </Card>
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Storage Utilized
                      </div>
                      <div className="text-[1.875rem] font-semibold mt-1 tabular-nums">
                        {formatBytes(usedBytes)}
                      </div>
                      <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                        {quotaBytes > 0 ? Math.round((usedBytes / quotaBytes) * 100) : 0}% of {formatBytes(quotaBytes)}
                      </div>
                    </Card>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card padding="lg" tone="white" className="space-y-4">
                      <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                        Project Status Distribution
                      </h2>
                      <div className="space-y-3">
                        {PROJECT_STATUSES.map((st) => {
                          const count = projects.filter((p) => p.status === st.value).length;
                          const pct = projects.length > 0 ? Math.round((count / projects.length) * 100) : 0;
                          return (
                            <div key={st.value} className="space-y-1.5">
                              <div className="flex items-center justify-between text-[0.8125rem]">
                                <span className="font-medium text-[#24262B] dark:text-[#F6F3ED]">
                                  {st.label}
                                </span>
                                <span className="tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                                  {count} ({pct}%)
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-[#F6F3ED] dark:bg-white/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#315BDB]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>

                    <Card padding="lg" tone="white" className="space-y-4">
                      <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                        Recent Studio Audit Events
                      </h2>
                      {(snapshot?.recentActivity ?? []).length === 0 ? (
                        <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                          No audit events recorded yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                          {(snapshot?.recentActivity ?? []).slice(0, 8).map((item) => (
                            <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-[0.8125rem] font-medium truncate">
                                  {item.summary}
                                </div>
                                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                  {item.actor_name}
                                </div>
                              </div>
                              <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                                {formatRelativeTime(item.created_at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                  </div>
                </div>
              )}

              {activeNav === 'billing' && (
                <Card padding="lg" tone="white" className="max-w-2xl space-y-5">
                  <div className="space-y-1">
                    <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                      Workspace Subscription
                    </div>
                    <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                      Plan &amp; Storage Quota
                    </h1>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
                    <div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Current Plan</div>
                      <div className="text-[1.125rem] font-semibold mt-1">
                        {bootstrap?.subscription?.plan_name || 'Starter'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Vault Allowance</div>
                      <div className="text-[1.125rem] font-semibold mt-1 tabular-nums">
                        {formatBytes(usedBytes)} / {formatBytes(quotaBytes)}
                      </div>
                    </div>
                  </div>

                  <p className="text-[0.875rem] leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                    {configStatus.paystackConfigured
                      ? 'Paystack billing credentials are configured for workspace upgrades and client payment gates.'
                      : 'Configure PAYSTACK_SECRET_KEY in your environment variables to enable automated NGN plan upgrades and payment-gated client downloads.'}
                  </p>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button variant="primary" onClick={() => handleSelectNav('projects')}>
                      Manage Projects
                    </Button>
                    <Button variant="outline" onClick={onOpenSetupGuide}>
                      SQL &amp; Service Config
                    </Button>
                  </div>
                </Card>
              )}

              {activeNav === 'admin' && isSuperAdmin && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                      Platform &amp; Infrastructure Console
                    </h1>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
                      Verify live Supabase connectivity, storage configuration, and active workspace limits.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Supabase Client &amp; Admin
                      </div>
                      <div className="mt-2">
                        <StatusIndicator
                          label={configStatus.supabaseConfigured ? 'Configured' : 'Missing Env'}
                          tone={configStatus.supabaseConfigured ? 'sage' : 'clay'}
                        />
                      </div>
                    </Card>
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Storage Vault
                      </div>
                      <div className="mt-2">
                        <StatusIndicator
                          label={configStatus.storageConfigured ? 'Vault Ready' : 'Pending Bucket'}
                          tone={configStatus.storageConfigured ? 'sage' : 'clay'}
                        />
                      </div>
                    </Card>
                    <Card padding="md" tone="white">
                      <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                        Workspace Role
                      </div>
                      <div className="mt-2">
                        <StatusIndicator label={profile?.role || 'super_admin'} tone="cobalt" />
                      </div>
                    </Card>
                  </div>

                  <Card padding="lg" tone="white" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                          Live Database &amp; Schema Diagnostics
                        </h2>
                        <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                          Run an authenticated live check against your configured Supabase project.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <Button
                          variant="primary"
                          loading={verifyLoading}
                          onClick={() => void handleRunLiveVerify()}
                        >
                          {verifyLoading ? 'Verifying...' : 'Run Live Verification'}
                        </Button>
                        <Button variant="outline" onClick={onOpenSetupGuide}>
                          Open SQL Guide
                        </Button>
                      </div>
                    </div>

                    {verifyReport && (
                      <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 text-[0.875rem] flex items-center justify-between gap-3">
                        <span className={verifyReport.ok ? 'text-[#345040] dark:text-[#CBE0D3]' : 'text-[#9A4229] dark:text-[#F5B5A2]'}>
                          {verifyReport.message}
                        </span>
                        {verifyReport.checkedAt && (
                          <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                            {verifyReport.checkedAt}
                          </span>
                        )}
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Project Creation Wizard */}
      {workspaceId && (
        <CreateProjectWizard
          isOpen={wizardOpen}
          accessToken={accessToken}
          userId={userId}
          actorName={actorName}
          workspaceId={workspaceId}
          clients={clients}
          teamMembers={teamMembers}
          onClientAdded={(client) => {
            setClients((prev) => [client, ...prev]);
          }}
          onCreated={async (created) => {
            await Promise.all([loadAllWorkspaceRecords(), refreshWorkspace()]);
            setSelectedProjectId(created.id);
            setActiveNav('projects');
          }}
          onClose={() => setWizardOpen(false)}
        />
      )}
    </div>
  );
}
