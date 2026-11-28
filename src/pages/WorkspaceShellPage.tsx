import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Check,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  UploadCloud,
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
import { formatRelativeTime } from '../components/workspace/helpers';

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

  const accessToken = session?.access_token || '';
  const workspaceId = workspace?.id || '';
  const userId = user?.id || '';
  const actorName = profile?.full_name || user?.email || 'Creator';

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
    { id: 'team', label: 'Team', icon: ShieldCheck },
    { id: 'uploads', label: 'Upload Manager', icon: UploadCloud },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'settings', label: 'Settings', icon: Settings },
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

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#171918] text-[#F7F7F4] p-5">
      <div className="space-y-8">
        <div className="flex items-center justify-between px-2">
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
            className="md:hidden p-1.5 rounded-lg text-[#DCDDDA] hover:bg-white/10"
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
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#B7D96C] text-[#171918]'
                    : 'text-[#DCDDDA] hover:bg-white/5 hover:text-white'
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
        <div className="px-2 flex items-center gap-2.5">
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name || 'Creator'}
              className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
            />
          ) : null}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#F7F7F4] truncate">
              {workspace?.studio_name || 'Studio Setup Pending'}
            </div>
            <div className="text-xs text-[#9CA19C] truncate">{profile?.email || user?.email}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#DCDDDA] hover:bg-white/5 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4]">
      {/* Desktop Obsidian Creator Sidebar */}
      <aside className="hidden md:block w-64 shrink-0 border-r border-white/10">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Responsive Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-white/10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#DCDDDA] dark:border-white/10 bg-white/95 dark:bg-[#1C1F1D]/95 backdrop-blur px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Open workspace navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="md:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden sm:block text-xs text-[#6C706C] dark:text-[#9CA19C] truncate">
              {workspace?.studio_name || 'Creator Workspace'} /{' '}
              <span className="text-[#171918] dark:text-[#F7F7F4] font-medium">
                {activeNav === 'projects' && selectedProject
                  ? selectedProject.title
                  : navItems.find((n) => n.id === activeNav)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              disabled={!workspaceId}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>

            <button
              type="button"
              onClick={() => setNotifDropdownOpen((prev) => !prev)}
              aria-label="Open collaboration notifications"
              className="relative p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B7D96C] text-[#171918] font-mono text-[10px] font-bold flex items-center justify-center tabular-nums border border-[#171918]">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>

            {notifDropdownOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] shadow-xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-[#DCDDDA] dark:border-white/10 flex items-center justify-between gap-2">
                  <div className="text-xs font-bold">Collaboration Notifications</div>
                  <div className="flex items-center gap-2">
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllNotifsRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#567617] dark:text-[#B7D96C] hover:underline"
                      >
                        <Check className="w-3 h-3" />
                        <span>Mark all read</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifDropdownOpen(false)}
                      aria-label="Close notifications"
                      className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#DCDDDA] dark:divide-white/10">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
                      No notifications yet. Client messages, annotations, revisions, and approval decisions appear here live.
                    </div>
                  ) : (
                    notifications.slice(0, 15).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 space-y-1.5 ${
                          !n.read_at ? 'bg-[#B7D96C]/10' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-semibold leading-snug">{n.title}</span>
                          <span className="text-[10px] font-mono text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                        {n.body && (
                          <p className="text-[11px] text-[#4F544F] dark:text-[#B8BCB8] line-clamp-2">
                            {n.body}
                          </p>
                        )}
                        <div className="flex items-center gap-3 pt-0.5 text-[11px]">
                          {n.project_id && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.read_at) void handleMarkNotifRead(n.id);
                                handleOpenProjectDetail(n.project_id!, 'collaboration');
                              }}
                              className="font-semibold text-[#567617] dark:text-[#B7D96C] hover:underline"
                            >
                              Open Collaboration
                            </button>
                          )}
                          {!n.read_at && (
                            <button
                              type="button"
                              onClick={() => void handleMarkNotifRead(n.id)}
                              className="text-[#6C706C] dark:text-[#9CA19C] hover:underline"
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
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSetupGuide}
              className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              SQL &amp; Secrets
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full mx-auto">
          {!workspaceId ? (
            <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 max-w-xl space-y-4">
              <h1 className="font-display text-xl font-bold">Complete Studio Onboarding</h1>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                Your workspace record is not initialized yet. Complete studio onboarding or verify
                your Supabase schema migrations to start managing projects and clients.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/onboarding')}
                  className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918]"
                >
                  Open Studio Onboarding
                </button>
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2.5 text-xs font-medium"
                >
                  View SQL Setup Guide
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeNav === 'overview' && (
                <DashboardOverview
                  profile={profile}
                  workspace={workspace}
                  bootstrap={bootstrap}
                  snapshot={snapshot}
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
                  <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h1 className="font-display text-xl font-bold">
                        Upload Manager &amp; Original File Vault
                      </h1>
                      <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                        Select a project to upload original deliverables to your private Supabase Storage vault (<code className="font-mono">creovio-files</code>) with TUS resumable transfers and streaming SHA-256 verification.
                      </p>
                    </div>

                    {projects.length > 0 && (
                      <div className="min-w-[240px]">
                        <label
                          htmlFor="upload-manager-project-select"
                          className="block text-[11px] font-medium text-[#6C706C] dark:text-[#9CA19C] mb-1"
                        >
                          Target Project
                        </label>
                        <select
                          id="upload-manager-project-select"
                          value={uploadProjectId}
                          onChange={(e) => setUploadProjectId(e.target.value)}
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-semibold focus:outline-none"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {projects.length === 0 ? (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 max-w-xl space-y-4">
                      <h2 className="font-display text-lg font-bold">Create a Project First</h2>
                      <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                        Every deliverable belongs to an isolated project folder structure inside your workspace. Create your first project to start uploading original files to Supabase Storage.
                      </p>
                      <button
                        type="button"
                        onClick={() => setWizardOpen(true)}
                        className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918]"
                      >
                        Create New Project
                      </button>
                    </div>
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
                  <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h1 className="font-display text-xl font-bold">
                        Project Messages &amp; Collaboration Hub
                      </h1>
                      <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                        Real-time client &amp; studio messaging, creative feedback annotations, revisions, and formal deliverable approvals.
                      </p>
                    </div>

                    {projects.length > 0 && (
                      <div className="min-w-[240px]">
                        <label
                          htmlFor="messages-hub-project-select"
                          className="block text-[11px] font-medium text-[#6C706C] dark:text-[#9CA19C] mb-1"
                        >
                          Active Project Thread
                        </label>
                        <select
                          id="messages-hub-project-select"
                          value={messagesProjectId}
                          onChange={(e) => setMessagesProjectId(e.target.value)}
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-semibold focus:outline-none"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {projects.length === 0 ? (
                    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 max-w-xl space-y-4">
                      <h2 className="font-display text-lg font-bold">Create a Project First</h2>
                      <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                        Messaging, annotations, revision tracking, and deliverable approvals are scoped cleanly per project. Create your first project to begin collaborating.
                      </p>
                      <button
                        type="button"
                        onClick={() => setWizardOpen(true)}
                        className="rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918]"
                      >
                        Create New Project
                      </button>
                    </div>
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

              {(activeNav === 'analytics' || activeNav === 'billing') && (
                <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 max-w-2xl space-y-4">
                  <div className="text-xs font-mono text-[#6C706C] dark:text-[#B7D96C]">
                    Upcoming Release Module
                  </div>
                  <h1 className="font-display text-2xl font-bold">
                    {navItems.find((n) => n.id === activeNav)?.label}
                  </h1>
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                    {activeNav === 'analytics' &&
                      'Project view telemetry, download audits, and approval turnaround analytics roll out in Phase 9 on top of your live analytics_events table.'}
                    {activeNav === 'billing' &&
                      `Paystack NGN subscription checkout (Pro ₦999/mo · Agency ₦4,999/mo) and client delivery payment gates roll out in Phase 8. Current plan: ${bootstrap?.subscription?.plan_name || 'Starter'}.`}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleSelectNav('projects')}
                      className="rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918]"
                    >
                      Manage Projects
                    </button>
                    <button
                      type="button"
                      onClick={onOpenSetupGuide}
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2 text-xs font-medium"
                    >
                      View Infrastructure Status
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* 6-Step Project Creation Wizard */}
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
