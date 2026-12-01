import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Briefcase,
  Check,
  Copy,
  FolderKanban,
  Mail,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ProjectRecord, WorkspaceMember, WorkspaceMemberRole } from '../../types/database';
import type {
  ActivityCategoryFilter,
  EmailProviderStatus,
  MemberWorkloadPayload,
  WorkspaceActivityItem,
  WorkspaceInvitationItem,
} from '../../types/phase8';
import {
  fetchEnrichedTeamMembers,
  fetchMemberWorkload,
  fetchWorkspaceActivity,
  removeEnrichedTeamMember,
  resendTeamInvitation,
  revokeTeamInvitation,
  sendTeamInvitation,
  updateTeamMemberRole,
} from '../../lib/phase8Api';
import {
  Button,
  Card,
  EmptyState,
  FormField,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  Select,
  StatusIndicator,
  Textarea,
} from '../ui';
import { formatDateShort, formatRelativeTime, getStatusLabel, getStatusTone } from './helpers';

interface TeamManagerViewProps {
  accessToken: string;
  currentUserId: string;
  projects: ProjectRecord[];
  onOpenProject?: (project: ProjectRecord) => void;
  onTeamChanged?: () => void;
}

type TeamSubTab = 'roster' | 'activity' | 'permissions';

const ROLE_OPTIONS: Array<{
  value: 'admin' | 'project_manager' | 'editor' | 'viewer';
  label: string;
  summary: string;
}> = [
  {
    value: 'admin',
    label: 'Admin',
    summary: 'Full studio access across projects, clients, team roster, and workspace settings.',
  },
  {
    value: 'project_manager',
    label: 'Project Manager',
    summary: 'Manages assigned projects, clients, approvals, download locks, and project team.',
  },
  {
    value: 'editor',
    label: 'Editor',
    summary: 'Edits deliverables, websites, revisions, and messages on assigned projects.',
  },
  {
    value: 'viewer',
    label: 'Viewer',
    summary: 'Read-only access to deliverables, analytics, and activity on assigned projects.',
  },
];

function roleLabel(role: string): string {
  const map: Record<string, string> = {
    owner: 'Owner',
    admin: 'Admin',
    project_manager: 'Project Manager',
    editor: 'Editor',
    viewer: 'Viewer',
  };
  return map[role] || role;
}

export function TeamManagerView({
  accessToken,
  currentUserId,
  projects,
  onOpenProject,
  onTeamChanged,
}: TeamManagerViewProps) {
  const [subTab, setSubTab] = useState<TeamSubTab>('roster');

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitationItem[]>([]);
  const [viewerRole, setViewerRole] = useState<string>('owner');
  const [canManageTeam, setCanManageTeam] = useState<boolean>(false);
  const [emailProvider, setEmailProvider] = useState<EmailProviderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [generatedInviteUrl, setGeneratedInviteUrl] = useState<string | null>(null);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);

  // Invitation form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'project_manager' | 'editor' | 'viewer'>(
    'editor'
  );
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [inviteMessage, setInviteMessage] = useState('');

  // Member inline removal confirmation & workload modal
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [workloadModal, setWorkloadModal] = useState<{
    member: WorkspaceMember;
    data: MemberWorkloadPayload;
  } | null>(null);
  const [loadingWorkloadId, setLoadingWorkloadId] = useState<string | null>(null);

  // Activity monitoring filters
  const [activities, setActivities] = useState<WorkspaceActivityItem[]>([]);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityProjects, setActivityProjects] = useState<Array<{ id: string; title: string }>>([]);
  const [activityActors, setActivityActors] = useState<Array<{ id: string; name: string }>>([]);
  const [actCategory, setActCategory] = useState<ActivityCategoryFilter>('all');
  const [actProjectId, setActProjectId] = useState('');
  const [actActorId, setActActorId] = useState('');
  const [actFrom, setActFrom] = useState('');
  const [actTo, setActTo] = useState('');
  const [loadingActivity, setLoadingActivity] = useState(false);

  const loadRoster = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    const res = await fetchEnrichedTeamMembers(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load workspace team.');
      return;
    }
    setMembers(res.data.members);
    setInvitations(res.data.invitations);
    setViewerRole(res.data.viewerRole);
    setCanManageTeam(res.data.canManageTeam);
    setEmailProvider(res.data.emailProvider);
  }, [accessToken]);

  const loadActivity = useCallback(
    async (offset = 0, append = false) => {
      if (!accessToken) return;
      setLoadingActivity(true);
      const res = await fetchWorkspaceActivity(accessToken, {
        category: actCategory,
        projectId: actProjectId || undefined,
        actorUserId: actActorId || undefined,
        from: actFrom || undefined,
        to: actTo || undefined,
        limit: 40,
        offset,
      });
      setLoadingActivity(false);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not load workspace activity.');
        return;
      }
      setActivities((prev) => (append ? [...prev, ...res.data!.activities] : res.data!.activities));
      setActivityTotal(res.data.total);
      setActivityProjects(res.data.projects);
      setActivityActors(res.data.actors);
    },
    [accessToken, actActorId, actCategory, actFrom, actProjectId, actTo]
  );

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (subTab === 'activity') {
      void loadActivity(0, false);
    }
  }, [subTab, loadActivity]);

  const toggleInviteProject = (projectId: string) => {
    setInviteProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setGeneratedInviteUrl(null);
    setBusy(true);
    try {
      const res = await sendTeamInvitation(accessToken, {
        email: inviteEmail.trim(),
        name: inviteName.trim() || undefined,
        role: inviteRole,
        projectIds: inviteProjectIds,
        message: inviteMessage.trim() || undefined,
      });
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not send invitation.');
        return;
      }
      setGeneratedInviteUrl(res.data.inviteUrl);
      setInfoMsg(
        res.data.emailStatus.delivered
          ? `Invitation email sent to ${inviteEmail.trim()} and link copied below.`
          : `Invitation link generated for ${inviteEmail.trim()}. Share the secure invite link below.`
      );
      setInviteEmail('');
      setInviteName('');
      setInviteMessage('');
      setInviteProjectIds([]);
      await loadRoster();
      onTeamChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async (inviteId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await resendTeamInvitation(accessToken, inviteId);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not refresh invitation.');
        return;
      }
      setGeneratedInviteUrl(res.data.inviteUrl);
      setInfoMsg('Invitation link refreshed with a new 7-day expiry.');
      await loadRoster();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (inviteId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await revokeTeamInvitation(accessToken, inviteId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Pending invitation revoked.');
      await loadRoster();
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (
    memberId: string,
    nextRole: 'admin' | 'project_manager' | 'editor' | 'viewer'
  ) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateTeamMemberRole(accessToken, memberId, nextRole);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg(`Updated team role to ${roleLabel(nextRole)}.`);
      await loadRoster();
      onTeamChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await removeEnrichedTeamMember(accessToken, memberId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setConfirmRemoveId(null);
      setInfoMsg('Team member removed and project assignments cleaned.');
      await loadRoster();
      onTeamChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleInspectWorkload = async (member: WorkspaceMember) => {
    setLoadingWorkloadId(member.id);
    setErrorMsg(null);
    try {
      const res = await fetchMemberWorkload(accessToken, member.id);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not load member workload.');
        return;
      }
      setWorkloadModal({ member, data: res.data });
    } finally {
      setLoadingWorkloadId(null);
    }
  };

  const handleCopyInviteUrl = async () => {
    if (!generatedInviteUrl) return;
    try {
      await navigator.clipboard.writeText(generatedInviteUrl);
      setCopiedInviteUrl(true);
      setTimeout(() => setCopiedInviteUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tabs */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div>
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Team Collaboration &amp; Audit
          </h2>
          <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
            Your workspace role:{' '}
            <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
              {roleLabel(viewerRole)}
            </span>{' '}
            &middot; {members.length} team member{members.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'roster', label: 'Roster & Invites', icon: Users },
            { id: 'activity', label: 'Workspace Activity', icon: Activity },
            { id: 'permissions', label: 'Role Matrix', icon: Shield },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as TeamSubTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-[0.875rem] leading-[1.25] studio-transition whitespace-nowrap ${
                  active
                    ? 'bg-[#24262B] dark:bg-[#315BDB] text-white font-semibold'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-[#F6F3ED] dark:hover:bg-white/5 font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {generatedInviteUrl && (
        <div className="rounded-2xl border border-[#B8CAEE] dark:border-[#315BDB]/45 bg-[#DCE5F8]/40 dark:bg-[#315BDB]/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#B8CBFF]">
              Secure Tokenized Team Invitation Link (One-Time Acceptance)
            </div>
            <div className="font-mono text-[0.75rem] truncate text-[#24262B] dark:text-[#F6F3ED]">
              {generatedInviteUrl}
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleCopyInviteUrl()}
            icon={copiedInviteUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          >
            {copiedInviteUrl ? 'Copied' : 'Copy Invite Link'}
          </Button>
        </div>
      )}

      {loading && subTab === 'roster' ? (
        <LoadingSkeleton rows={3} />
      ) : (
        <>
          {/* ROSTER & INVITATIONS TAB */}
          {subTab === 'roster' && (
            <div className="space-y-6">
              {canManageTeam && (
                <Card className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-[#315BDB]" />
                        <span>Invite Collaborator to Workspace</span>
                      </h3>
                      <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Creates a cryptographic invite token with scoped role permissions and initial project access.
                      </p>
                    </div>
                    {emailProvider && (
                      <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Email delivery: {emailProvider.configured ? emailProvider.provider : 'Link-share mode'}
                      </span>
                    )}
                  </div>

                  <form onSubmit={handleSendInvite} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <FormField label="Collaborator Email" htmlFor="team-invite-email" required>
                        <Input
                          id="team-invite-email"
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="designer@studio.com"
                        />
                      </FormField>
                      <FormField label="Full Name (Optional)" htmlFor="team-invite-name">
                        <Input
                          id="team-invite-name"
                          type="text"
                          value={inviteName}
                          onChange={(e) => setInviteName(e.target.value)}
                          placeholder="Amara Okafor"
                        />
                      </FormField>
                      <FormField label="Workspace Role" htmlFor="team-invite-role" required>
                        <Select
                          id="team-invite-role"
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(
                              e.target.value as 'admin' | 'project_manager' | 'editor' | 'viewer'
                            )
                          }
                        >
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </Select>
                      </FormField>
                    </div>

                    {inviteRole !== 'admin' && projects.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                          Pre-Assign Specific Projects (Admins automatically see all projects)
                        </div>
                        <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-2.5 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C]">
                          {projects.map((p) => {
                            const checked = inviteProjectIds.includes(p.id);
                            return (
                              <label
                                key={p.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[0.75rem] font-medium cursor-pointer studio-transition ${
                                  checked
                                    ? 'border-[#315BDB] bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#24262B] dark:text-white'
                                    : 'border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleInviteProject(p.id)}
                                  className="rounded border-[#E7E5DF]"
                                />
                                <span className="truncate max-w-[180px]">{p.title}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <FormField label="Invitation Note (Optional)" htmlFor="team-invite-note">
                      <Textarea
                        id="team-invite-note"
                        rows={2}
                        value={inviteMessage}
                        onChange={(e) => setInviteMessage(e.target.value)}
                        placeholder="Welcome to our studio workspace — join to collaborate on active client deliverables."
                      />
                    </FormField>

                    <div className="flex justify-end">
                      <Button type="submit" disabled={busy} icon={<Send className="w-3.5 h-3.5" />}>
                        {busy ? 'Creating Invite...' : 'Send Team Invitation'}
                      </Button>
                    </div>
                  </form>
                </Card>
              )}

              {/* Active Team Roster */}
              <Card className="space-y-4">
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  Workspace Roster ({members.length})
                </h3>
                {members.length === 0 ? (
                  <EmptyState
                    icon={<Users className="w-5 h-5" />}
                    title="No team members yet"
                    description="Invite project managers, editors, or reviewers above to collaborate."
                  />
                ) : (
                  <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                    {members.map((m) => {
                      const isOwnerMember = m.role === 'owner';
                      const isSelf = m.user_id === currentUserId;
                      const canEditRole =
                        canManageTeam &&
                        !isOwnerMember &&
                        !(viewerRole === 'admin' && (isSelf || m.role === 'admin'));
                      const canDelete =
                        canManageTeam &&
                        !isOwnerMember &&
                        !(viewerRole === 'admin' && m.role === 'admin');

                      return (
                        <div
                          key={m.id}
                          className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#24262B] text-[#DCE5F8] flex items-center justify-center text-[0.875rem] font-semibold shrink-0 overflow-hidden">
                              {m.avatar_url ? (
                                <img
                                  src={m.avatar_url}
                                  alt={m.full_name || m.invited_email}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                (m.full_name || m.invited_email || 'TM').slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[0.9375rem] truncate">
                                  {m.full_name || m.invited_email}
                                </span>
                                {isSelf && (
                                  <span className="text-[0.75rem] font-medium text-[#315BDB] dark:text-[#B8CBFF]">
                                    (You)
                                  </span>
                                )}
                                <StatusIndicator
                                  label={m.status}
                                  tone={m.status === 'active' ? 'sage' : m.status === 'pending' ? 'cobalt' : 'neutral'}
                                />
                              </div>
                              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] truncate">
                                {m.invited_email}
                                {typeof m.assigned_project_count === 'number' && (
                                  <span className="tabular-nums">
                                    {' '}
                                    &middot; {m.assigned_project_count} project
                                    {m.assigned_project_count === 1 ? '' : 's'}
                                  </span>
                                )}
                                {m.last_active_at && (
                                  <span className="tabular-nums">
                                    {' '}
                                    &middot; Active {formatRelativeTime(m.last_active_at)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            {canEditRole ? (
                              <Select
                                aria-label={`Role for ${m.invited_email}`}
                                value={m.role}
                                disabled={busy}
                                onChange={(e) =>
                                  void handleRoleChange(
                                    m.id,
                                    e.target.value as 'admin' | 'project_manager' | 'editor' | 'viewer'
                                  )
                                }
                                className="w-[165px]"
                              >
                                {ROLE_OPTIONS.filter(
                                  (opt) => !(viewerRole === 'admin' && opt.value === 'admin')
                                ).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </Select>
                            ) : (
                              <span className="px-3 py-1.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-semibold">
                                {roleLabel(m.role)}
                              </span>
                            )}

                            <Button
                              size="sm"
                              variant="outline"
                              disabled={loadingWorkloadId === m.id}
                              onClick={() => void handleInspectWorkload(m)}
                              icon={<Briefcase className="w-3.5 h-3.5" />}
                            >
                              {loadingWorkloadId === m.id ? 'Loading...' : 'Workload'}
                            </Button>

                            {canDelete &&
                              (confirmRemoveId === m.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={busy}
                                    onClick={() => void handleRemoveMember(m.id)}
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setConfirmRemoveId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setConfirmRemoveId(m.id)}
                                  aria-label={`Remove ${m.invited_email}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#D77B60]" />
                                </Button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Invitations History */}
              {canManageTeam && (
                <Card className="space-y-4">
                  <h3 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                    <Mail className="w-4 h-4 text-[#315BDB]" />
                    <span>Team Invitations ({invitations.length})</span>
                  </h3>
                  {invitations.length === 0 ? (
                    <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                      No team invitations sent yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                      {invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[0.9375rem]">
                                {inv.invited_name ? `${inv.invited_name} (${inv.invited_email})` : inv.invited_email}
                              </span>
                              <StatusIndicator
                                label={inv.status}
                                tone={
                                  inv.status === 'accepted'
                                    ? 'sage'
                                    : inv.status === 'pending'
                                      ? 'cobalt'
                                      : inv.status === 'revoked'
                                        ? 'clay'
                                        : 'neutral'
                                }
                              />
                            </div>
                            <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              Role: {roleLabel(inv.assigned_role)} &middot;{' '}
                              {inv.assigned_project_ids?.length || 0} pre-assigned project(s) &middot;
                              Expires {formatDateShort(inv.expires_at)}
                            </div>
                          </div>

                          {(inv.status === 'pending' || inv.status === 'expired') && (
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleResend(inv.id)}
                                icon={<RefreshCw className="w-3.5 h-3.5" />}
                              >
                                Resend Link
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void handleRevoke(inv.id)}
                              >
                                Revoke
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}

          {/* WORKSPACE ACTIVITY MONITORING TAB */}
          {subTab === 'activity' && (
            <div className="space-y-5">
              <Card className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1">
                      Category
                    </label>
                    <Select
                      value={actCategory}
                      onChange={(e) => setActCategory(e.target.value as ActivityCategoryFilter)}
                    >
                      <option value="all">All Events</option>
                      <option value="project">Project</option>
                      <option value="file">Files</option>
                      <option value="collaboration">Collaboration</option>
                      <option value="team">Team</option>
                      <option value="client">Client</option>
                      <option value="security">Security</option>
                      <option value="settings">Settings</option>
                    </Select>
                  </div>

                  <div>
                    <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1">
                      Project
                    </label>
                    <Select value={actProjectId} onChange={(e) => setActProjectId(e.target.value)}>
                      <option value="">All Accessible Projects</option>
                      {activityProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1">
                      Team Member
                    </label>
                    <Select value={actActorId} onChange={(e) => setActActorId(e.target.value)}>
                      <option value="">All Actors</option>
                      {activityActors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1">
                      From
                    </label>
                    <Input type="date" value={actFrom} onChange={(e) => setActFrom(e.target.value)} />
                  </div>

                  <div>
                    <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1">
                      To
                    </label>
                    <Input type="date" value={actTo} onChange={(e) => setActTo(e.target.value)} />
                  </div>
                </div>
              </Card>

              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    Audit Trail ({activityTotal} events)
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loadingActivity}
                    onClick={() => void loadActivity(0, false)}
                    icon={<RefreshCw className={`w-3.5 h-3.5 ${loadingActivity ? 'animate-spin' : ''}`} />}
                  >
                    Refresh
                  </Button>
                </div>

                {loadingActivity && activities.length === 0 ? (
                  <LoadingSkeleton rows={4} />
                ) : activities.length === 0 ? (
                  <EmptyState
                    icon={<Activity className="w-5 h-5" />}
                    title="No matching workspace events"
                    description="Adjust the category, member, or date range filters above."
                  />
                ) : (
                  <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                    {activities.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="text-[0.9375rem] font-medium">{item.summary}</div>
                          <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                            {item.actor_name}
                            {item.project_title ? ` · ${item.project_title}` : ''} &middot;{' '}
                            {item.event_category || 'project'}
                          </div>
                        </div>
                        <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activities.length < activityTotal && (
                  <div className="pt-2 flex justify-center">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={loadingActivity}
                      onClick={() => void loadActivity(activities.length, true)}
                    >
                      Load Older Events
                    </Button>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ROLE PERMISSIONS MATRIX TAB */}
          {subTab === 'permissions' && (
            <Card className="space-y-4">
              <h3 className="text-[1rem] font-semibold leading-[1.35]">
                Workspace Role &amp; Permission Matrix
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-1.5">
                  <div className="font-semibold text-[0.9375rem]">Owner</div>
                  <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                    Full control across billing, workspace branding, admin promotion, all projects, files, and security logs.
                  </p>
                </div>
                {ROLE_OPTIONS.map((r) => (
                  <div
                    key={r.value}
                    className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-1.5"
                  >
                    <div className="font-semibold text-[0.9375rem]">{r.label}</div>
                    <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                      {r.summary}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {/* Member Workload Modal */}
      {workloadModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10">
              <div>
                <h3 className="text-[1.125rem] font-semibold leading-[1.3]">
                  {workloadModal.member.full_name || workloadModal.member.invited_email}
                </h3>
                <p className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                  {roleLabel(workloadModal.member.role)} &middot; Assigned Workload
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkloadModal(null)}
                aria-label="Close workload modal"
                className="p-2 rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-[0.8125rem]">
              <div className="space-y-2.5">
                <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                  Assigned Projects ({workloadModal.data.assignedProjects.length})
                </div>
                {workloadModal.data.assignedProjects.length === 0 ? (
                  <p className="text-[#5B5F68] dark:text-[#9397A1]">
                    No projects assigned yet. Assign them inside any project&apos;s Overview tab.
                  </p>
                ) : (
                  workloadModal.data.assignedProjects.map((ap) => {
                    const matched = projects.find((p) => p.id === ap.id);
                    return (
                      <div
                        key={ap.id}
                        className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold">{ap.title}</div>
                          <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                            Project Role: {roleLabel(ap.assignment_role)} &middot; Deadline{' '}
                            {formatDateShort(ap.deadline)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusIndicator
                            label={getStatusLabel(ap.status)}
                            tone={getStatusTone(ap.status)}
                          />
                          {matched && onOpenProject && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setWorkloadModal(null);
                                onOpenProject(matched);
                              }}
                              icon={<FolderKanban className="w-3.5 h-3.5" />}
                            >
                              Open
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                  Recent Activity ({workloadModal.data.recentActivity.length})
                </div>
                {workloadModal.data.recentActivity.length === 0 ? (
                  <p className="text-[#5B5F68] dark:text-[#9397A1]">
                    No recent activity recorded for this member.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {workloadModal.data.recentActivity.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-lg border border-[#E7E5DF] dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span>{act.summary}</span>
                        <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
                          {formatRelativeTime(act.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
