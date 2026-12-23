import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BarChart3,
  Calendar,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Link2,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  type ClientRecord,
  type ProjectActivityRecord,
  type ProjectRecord,
  type ProjectStatus,
  type ProjectVisibility,
  type RevisionRequestRecord,
  type TemplateCategory,
  type WorkspaceMember,
} from '../../types/database';
import type { ProjectTeamRosterItem } from '../../types/phase8';
import {
  deleteProject,
  duplicateProject,
  fetchProjectDetail,
  updateProject,
} from '../../lib/workspaceApi';
import { fetchProjectTeam, saveProjectTeam } from '../../lib/phase8Api';
import { createProjectGuestLink } from '../../lib/clientPortalApi';
import {
  fetchProjectDeliverySettings,
  updateProjectDeliverySettings,
} from '../../lib/deliveryApi';
import { processProfileOrLogoFile } from '../../lib/imageUploadHelper';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ProjectFilesManager } from './ProjectFilesManager';
import { ProjectClientAccessPanel } from './ProjectClientAccessPanel';
import { ProjectWebsiteBuilder } from '../websites/ProjectWebsiteBuilder';
import { ProjectCollaborationHub } from '../collaboration/ProjectCollaborationHub';
import { ProjectDeliverySettingsPanel } from '../delivery/ProjectDeliverySettingsPanel';
import {
  Button,
  Card,
  ErrorState,
  NotificationBanner,
  StatusIndicator,
  getProjectStatusTone,
  getStatusIcon,
} from '../ui';
import {
  computeProjectProgress,
  formatDateShort,
  formatRelativeTime,
  getCategoryLabel,
  getStatusLabel,
  getVisibilityLabel,
} from './helpers';

interface ProjectDetailViewProps {
  projectId: string;
  initialProject?: ProjectRecord | null;
  accessToken: string;
  userId: string;
  actorName: string;
  workspaceId: string;
  studioName?: string;
  contactEmail?: string;
  websiteUrl?: string;
  clients: ClientRecord[];
  teamMembers: WorkspaceMember[];
  onBack: () => void;
  onUpdated: (project: ProjectRecord) => void;
  onDuplicated: (project: ProjectRecord) => void;
  onDeleted: (projectId: string) => void;
  onStorageChanged?: () => void;
  onOpenSetupGuide?: () => void;
  onOpenAnalytics?: (projectId: string) => void;
  initialDetailTab?: 'files' | 'collaboration' | 'delivery' | 'client_access' | 'overview';
}

export function ProjectDetailView({
  projectId,
  initialProject,
  accessToken,
  userId,
  actorName,
  workspaceId,
  studioName,
  contactEmail,
  websiteUrl,
  clients,
  teamMembers,
  onBack,
  onUpdated,
  onDuplicated,
  onDeleted,
  onStorageChanged,
  onOpenSetupGuide,
  onOpenAnalytics,
  initialDetailTab = 'files',
}: ProjectDetailViewProps) {
  const [project, setProject] = useState<ProjectRecord | null>(initialProject ?? null);
  const [activity, setActivity] = useState<ProjectActivityRecord[]>([]);
  const [revisions, setRevisions] = useState<RevisionRequestRecord[]>([]);
  const [loading, setLoading] = useState(!initialProject);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<
    'files' | 'collaboration' | 'delivery' | 'client_access' | 'overview'
  >(initialDetailTab);

  useEffect(() => {
    setDetailTab(initialDetailTab);
  }, [projectId, initialDetailTab]);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [quickShareUrl, setQuickShareUrl] = useState<string | null>(null);
  const [quickShareCopied, setQuickShareCopied] = useState(false);
  const [quickShareDownloadsLocked, setQuickShareDownloadsLocked] = useState(false);
  const [unlockingDownloads, setUnlockingDownloads] = useState(false);

  // Edit form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brief, setBrief] = useState('');
  const [terms, setTerms] = useState('');
  const [category, setCategory] = useState<TemplateCategory>('photography');
  const [clientId, setClientId] = useState<string>('');
  const [status, setStatus] = useState<ProjectStatus>('draft');
  const [visibility, setVisibility] = useState<ProjectVisibility>('private');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [revisionLimit, setRevisionLimit] = useState(3);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [assignedMemberIds, setAssignedMemberIds] = useState<string[]>([]);
  const [projectRoster, setProjectRoster] = useState<ProjectTeamRosterItem[]>([]);
  const [canManageProjectTeam, setCanManageProjectTeam] = useState(false);
  const [savingTeam, setSavingTeam] = useState(false);

  const syncForm = (p: ProjectRecord) => {
    setTitle(p.title);
    setDescription(p.description || '');
    setBrief(p.brief || '');
    setTerms(p.terms || '');
    setCategory(p.template_category);
    setClientId(p.client_id || '');
    setStatus(p.status);
    setVisibility(p.visibility);
    setStartDate(p.start_date || '');
    setDeadline(p.deadline || '');
    setRevisionLimit(p.revision_limit);
    setCoverImageUrl(p.cover_image_url || '');
    setAssignedMemberIds(p.assigned_member_ids || []);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setQuickShareUrl(null);
    setQuickShareCopied(false);
    setQuickShareDownloadsLocked(false);
    Promise.all([
      fetchProjectDetail(accessToken, projectId),
      fetchProjectTeam(accessToken, projectId),
    ]).then(([res, teamRes]) => {
      if (!active) return;
      setLoading(false);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (res.project) {
        setProject(res.project);
        syncForm(res.project);
      }
      setActivity(res.activity ?? []);
      setRevisions(res.revisions ?? []);
      if (teamRes.data) {
        setProjectRoster(teamRes.data.workspaceRoster);
        setCanManageProjectTeam(teamRes.data.canManageProject);
      }
    });
    return () => {
      active = false;
    };
  }, [accessToken, projectId]);

  const handleStatusChange = async (nextStatus: ProjectStatus) => {
    if (!project) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateProject(accessToken, userId, actorName, workspaceId, project.id, {
        status: nextStatus,
      });
      if (res.error || !res.project) {
        setErrorMsg(res.error || 'Failed to update status.');
        return;
      }
      setProject(res.project);
      syncForm(res.project);
      onUpdated(res.project);
      setInfoMsg(`Project status updated to "${getStatusLabel(nextStatus)}".`);
      const detail = await fetchProjectDetail(accessToken, project.id);
      if (detail.activity) setActivity(detail.activity);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (title.trim().length < 2) {
      setErrorMsg('Project title must be at least 2 characters.');
      return;
    }
    if (startDate && deadline && deadline < startDate) {
      setErrorMsg('Deadline cannot be earlier than start date.');
      return;
    }

    setBusy(true);
    try {
      const res = await updateProject(accessToken, userId, actorName, workspaceId, project.id, {
        title: title.trim(),
        description: description.trim(),
        brief: brief.trim() || null,
        terms: terms.trim() || null,
        template_category: category,
        client_id: clientId || null,
        status,
        visibility,
        start_date: startDate || null,
        deadline: deadline || null,
        revision_limit: revisionLimit,
        cover_image_url: coverImageUrl || null,
        assigned_member_ids: assignedMemberIds,
      });
      if (res.error || !res.project) {
        setErrorMsg(res.error || 'Failed to save changes.');
        return;
      }
      setProject(res.project);
      syncForm(res.project);
      onUpdated(res.project);
      setEditing(false);
      setInfoMsg('Project details saved.');
      const detail = await fetchProjectDetail(accessToken, project.id);
      if (detail.activity) setActivity(detail.activity);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async () => {
    if (!project) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await duplicateProject(accessToken, userId, actorName, workspaceId, project);
      if (res.error || !res.project) {
        setErrorMsg(res.error || 'Failed to duplicate project.');
        return;
      }
      onDuplicated(res.project);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickShareLink = async () => {
    if (!project) return;
    setShareBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const [linkRes, deliveryRes] = await Promise.all([
        createProjectGuestLink(accessToken, project.id, {
          label: `${project.title} — Client Deliverables`,
          expiresInDays: null,
          requireEmailVerification: false,
        }),
        fetchProjectDeliverySettings(accessToken, project.id),
      ]);

      if (linkRes.error || !linkRes.data?.guestUrl) {
        setErrorMsg(linkRes.error || 'Could not generate shareable client link.');
        return;
      }

      const generatedUrl = linkRes.data.guestUrl;
      setQuickShareUrl(generatedUrl);

      const ps = deliveryRes.data?.projectSettings;
      const locked = Boolean(
        ps &&
          (!ps.downloads_enabled ||
            ps.default_permission_mode === 'disabled' ||
            (ps.approval_required && !ps.payment_required))
      );
      setQuickShareDownloadsLocked(locked);

      try {
        await navigator.clipboard.writeText(generatedUrl);
        setQuickShareCopied(true);
        setTimeout(() => setQuickShareCopied(false), 2500);
        setInfoMsg('Client deliverables link generated and copied to clipboard.');
      } catch {
        setInfoMsg('Client deliverables link generated.');
      }
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyQuickShareUrl = async () => {
    if (!quickShareUrl) return;
    try {
      await navigator.clipboard.writeText(quickShareUrl);
      setQuickShareCopied(true);
      setTimeout(() => setQuickShareCopied(false), 2500);
    } catch {
      setErrorMsg('Clipboard access denied. Select and copy the link manually.');
    }
  };

  const handleUnlockQuickShareDownloads = async () => {
    if (!project) return;
    setUnlockingDownloads(true);
    setErrorMsg(null);
    try {
      const res = await updateProjectDeliverySettings(accessToken, project.id, {
        downloadsEnabled: true,
        defaultPermissionMode: 'always_available',
        approvalRequired: false,
        paymentRequired: false,
        zipDownloadEnabled: true,
        defaultExpiration: null,
        deliveryInstructions: project.terms || null,
        syncVisibleFiles: true,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setQuickShareDownloadsLocked(false);
      setInfoMsg('Direct downloads enabled for all stored deliverables on this link.');
    } finally {
      setUnlockingDownloads(false);
    }
  };

  const handleDelete = async () => {
    if (!project) return;
    setBusy(true);
    try {
      const res = await deleteProject(accessToken, workspaceId, project.id);
      if (res.error) {
        setErrorMsg(res.error);
        setConfirmDeleteOpen(false);
        return;
      }
      setConfirmDeleteOpen(false);
      onDeleted(project.id);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRosterAssignment = (targetUserId: string) => {
    setProjectRoster((prev) =>
      prev.map((row) =>
        row.user_id === targetUserId
          ? { ...row, explicitly_assigned: !row.explicitly_assigned }
          : row
      )
    );
  };

  const handleChangeRosterRole = (
    targetUserId: string,
    assignmentRole: 'project_manager' | 'editor' | 'viewer'
  ) => {
    setProjectRoster((prev) =>
      prev.map((row) =>
        row.user_id === targetUserId
          ? { ...row, assignment_role: assignmentRole, explicitly_assigned: true }
          : row
      )
    );
  };

  const handleSaveProjectTeam = async () => {
    if (!project) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSavingTeam(true);
    try {
      const assignments = projectRoster
        .filter((row) => row.explicitly_assigned && row.workspace_role !== 'owner')
        .map((row) => ({
          userId: row.user_id,
          assignmentRole: row.assignment_role,
        }));
      const res = await saveProjectTeam(accessToken, project.id, assignments);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not update project team assignments.');
        return;
      }
      const [detailRes, refreshedTeam] = await Promise.all([
        fetchProjectDetail(accessToken, project.id),
        fetchProjectTeam(accessToken, project.id),
      ]);
      if (detailRes.project) {
        setProject(detailRes.project);
        syncForm(detailRes.project);
        onUpdated(detailRes.project);
      }
      if (detailRes.activity) setActivity(detailRes.activity);
      if (refreshedTeam.data) {
        setProjectRoster(refreshedTeam.data.workspaceRoster);
      }
      setInfoMsg('Project team assignments saved.');
    } finally {
      setSavingTeam(false);
    }
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await processProfileOrLogoFile(file, { allowSvg: false });
    if (res.error || !res.dataUrl) {
      setErrorMsg(res.error || 'Cover image upload must be 10 MB or smaller.');
      return;
    }
    setCoverImageUrl(res.dataUrl);
  };

  if (loading && !project) {
    return (
      <Card padding="lg" tone="white" className="text-center text-[0.9375rem] text-[#5B5F68] dark:text-[#9397A1]">
        Loading project details...
      </Card>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] hover:text-[#315BDB]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Projects</span>
        </button>
        <ErrorState title="Project unavailable" message={errorMsg || 'Project could not be loaded.'} />
      </div>
    );
  }

  const assignedMembersList = teamMembers.filter((m) =>
    (project.assigned_member_ids || []).includes(m.id)
  );
  const progressPct = computeProjectProgress(project.status);

  if (builderOpen) {
    return (
      <ProjectWebsiteBuilder
        project={project}
        studioName={studioName}
        contactEmail={contactEmail}
        websiteUrl={websiteUrl}
        accessToken={accessToken}
        onBack={() => setBuilderOpen(false)}
        onWebsiteUpdated={() => onUpdated(project)}
        onOpenSetupGuide={onOpenSetupGuide}
      />
    );
  }

  const tabs: Array<{
    id: 'files' | 'collaboration' | 'delivery' | 'client_access' | 'overview';
    label: string;
  }> = [
    { id: 'files', label: 'Files & Vault' },
    { id: 'collaboration', label: 'Feedback & Messages' },
    { id: 'delivery', label: 'Deliverables & Rules' },
    { id: 'client_access', label: 'Client Access' },
    { id: 'overview', label: 'Brief, Terms & Activity' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#315BDB] dark:hover:text-[#7D9CF4] self-start studio-transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Projects</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={busy || shareBusy}
            loading={shareBusy}
            icon={<Link2 className="w-3.5 h-3.5" />}
            onClick={() => void handleQuickShareLink()}
          >
            {shareBusy ? 'Creating Link...' : 'Share Client Link'}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            icon={<Globe className="w-3.5 h-3.5" />}
            onClick={() => setBuilderOpen(true)}
          >
            Build Project Website
          </Button>

          {onOpenAnalytics && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              icon={<BarChart3 className="w-3.5 h-3.5" />}
              onClick={() => onOpenAnalytics(project.id)}
            >
              Analytics
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            icon={editing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            onClick={() => {
              syncForm(project);
              setEditing((prev) => !prev);
            }}
          >
            {editing ? 'Cancel Edit' : 'Edit Project'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            icon={<Copy className="w-3.5 h-3.5" />}
            onClick={handleDuplicate}
          >
            Duplicate
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            icon={
              project.status === 'archived' ? (
                <ArchiveRestore className="w-3.5 h-3.5" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )
            }
            onClick={() =>
              handleStatusChange(project.status === 'archived' ? 'draft' : 'archived')
            }
          >
            {project.status === 'archived' ? 'Restore' : 'Archive'}
          </Button>

          <Button
            variant="danger"
            size="sm"
            disabled={busy}
            icon={<Trash2 className="w-3.5 h-3.5" />}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Delete
          </Button>
        </div>
      </div>

      {errorMsg && <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />}
      {infoMsg && <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />}

      {quickShareUrl && (
        <div className="rounded-2xl border border-[#B8CAEE] dark:border-[#315BDB]/40 bg-[#DCE5F8]/40 dark:bg-[#315BDB]/15 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-[0.8125rem] font-semibold leading-[1.4] text-[#1D3E9E] dark:text-[#B8CBFF]">
              Client Deliverables Share Link Ready (No Sign-In Required)
            </div>
            <div className="text-[0.75rem] font-medium leading-[1.4] break-all text-[#24262B] dark:text-[#F6F3ED] bg-white/85 dark:bg-[#16181C]/85 border border-[#E7E5DF] dark:border-white/10 rounded-[10px] px-3 py-1.5">
              {quickShareUrl}
            </div>
            {quickShareDownloadsLocked && (
              <p className="text-[0.75rem] font-medium text-[#7F301B] dark:text-[#FAD2C5] pt-0.5">
                Direct downloads are currently gated by this project&apos;s delivery rules. Unlock them so clients can download files right away.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {quickShareDownloadsLocked && (
              <Button
                variant="primary"
                size="sm"
                loading={unlockingDownloads}
                onClick={() => void handleUnlockQuickShareDownloads()}
              >
                {unlockingDownloads ? 'Unlocking...' : 'Enable Direct Downloads'}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              icon={quickShareCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              onClick={() => void handleCopyQuickShareUrl()}
            >
              {quickShareCopied ? 'Copied' : 'Copy Link'}
            </Button>
            <a
              href={quickShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.75rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition min-h-[34px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Link</span>
            </a>
            <button
              type="button"
              onClick={() => setQuickShareUrl(null)}
              aria-label="Dismiss share link banner"
              className="p-1.5 rounded-[8px] text-[#5B5F68] dark:text-[#9397A1] hover:bg-white/60 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Edit Mode Form */}
      {editing ? (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#E7E5DF] dark:border-white/10 pb-4">
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Edit Project Details</h2>
            <Button type="submit" variant="primary" size="sm" loading={busy} icon={<Save className="w-3.5 h-3.5" />}>
              {busy ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-title" className="block text-[0.75rem] font-medium leading-[1.35]">
                Project Title
              </label>
              <input
                id="edit-proj-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-desc" className="block text-[0.75rem] font-medium leading-[1.35]">
                Description
              </label>
              <textarea
                id="edit-proj-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-cat" className="block text-[0.75rem] font-medium leading-[1.35]">
                Project Category
              </label>
              <select
                id="edit-proj-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as TemplateCategory)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
              >
                {PROJECT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-client" className="block text-[0.75rem] font-medium leading-[1.35]">
                Client
              </label>
              <select
                id="edit-proj-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
              >
                <option value="">Unassigned</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                    {c.company_name ? ` (${c.company_name})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-status" className="block text-[0.75rem] font-medium leading-[1.35]">
                Project Status
              </label>
              <select
                id="edit-proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-vis" className="block text-[0.75rem] font-medium leading-[1.35]">
                Visibility
              </label>
              <select
                id="edit-proj-vis"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as ProjectVisibility)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
              >
                {PROJECT_VISIBILITIES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-start" className="block text-[0.75rem] font-medium leading-[1.35]">
                Start Date
              </label>
              <input
                id="edit-proj-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] tabular-nums focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-deadline" className="block text-[0.75rem] font-medium leading-[1.35]">
                Deadline
              </label>
              <input
                id="edit-proj-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] tabular-nums focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-rev" className="block text-[0.75rem] font-medium leading-[1.35]">
                Revision Allowance
              </label>
              <input
                id="edit-proj-rev"
                type="number"
                min={0}
                max={50}
                value={revisionLimit}
                onChange={(e) => setRevisionLimit(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] tabular-nums focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35]">
                <span>Cover Image</span>
                <div className="flex items-center gap-3">
                  {coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverImageUrl('')}
                      className="text-[#5B5F68] dark:text-[#9397A1] hover:underline"
                    >
                      Remove cover
                    </button>
                  )}
                  <label className="cursor-pointer text-[#315BDB] dark:text-[#7D9CF4] hover:underline">
                    Upload new (up to 10 MB)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleCoverUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
              {coverImageUrl ? (
                <div className="flex items-center gap-3 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-2">
                  <img
                    src={coverImageUrl}
                    alt="Project cover preview"
                    referrerPolicy="no-referrer"
                    className="w-16 h-10 rounded object-cover shrink-0"
                  />
                  <span className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE] truncate">
                    Custom project cover attached
                  </span>
                </div>
              ) : (
                <div className="rounded-[10px] border border-dashed border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED]/60 dark:bg-[#16181C]/60 px-3.5 py-2.5 text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                  No cover image set.
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-brief" className="block text-[0.75rem] font-medium leading-[1.35]">
                Project Brief
              </label>
              <textarea
                id="edit-proj-brief"
                rows={3}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-terms" className="block text-[0.75rem] font-medium leading-[1.35]">
                Project Terms
              </label>
              <textarea
                id="edit-proj-terms"
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none"
              />
            </div>

            {teamMembers.length > 0 && (
              <div className="sm:col-span-2 space-y-2">
                <div className="text-[0.75rem] font-medium leading-[1.35]">Assigned Team Members</div>
                <div className="flex flex-wrap gap-2">
                  {teamMembers.map((m) => {
                    const selected = assignedMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setAssignedMemberIds((prev) =>
                            prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                          )
                        }
                        className={`rounded-[10px] border px-3 py-1.5 text-[0.75rem] font-medium leading-[1.35] ${
                          selected
                            ? 'border-[#315BDB] bg-[#315BDB] text-white'
                            : 'border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C]'
                        }`}
                      >
                        {m.invited_email} ({m.role})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </form>
      ) : (
        /* Detail Presentation View */
        <div className="space-y-6">
          <Card padding="none" tone="white" className="overflow-hidden">
            {project.cover_image_url && (
              <div className="h-52 sm:h-64 bg-[#24262B] overflow-hidden">
                <img
                  src={project.cover_image_url}
                  alt={project.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-3 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                    <span className="text-[#315BDB] dark:text-[#7D9CF4] font-semibold">
                      {getCategoryLabel(project.template_category)}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <StatusIndicator
                      label={getStatusLabel(project.status)}
                      tone={getProjectStatusTone(project.status)}
                      icon={getStatusIcon(project.status)}
                    />
                  </div>
                  <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                    {project.title}
                  </h1>
                  {project.description && (
                    <p className="text-[0.9375rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] leading-[1.6]">
                      {project.description}
                    </p>
                  )}
                </div>

                <div className="space-y-3 shrink-0 min-w-[220px]">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="detail-status-select"
                      className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]"
                    >
                      Workflow Status
                    </label>
                    <select
                      id="detail-status-select"
                      disabled={busy}
                      value={project.status}
                      onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
                      className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none focus:border-[#315BDB]"
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                      <span>Delivery Progress</span>
                      <span className="tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
                        {progressPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#315BDB] studio-transition"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 border-t border-[#E7E5DF] dark:border-white/10">
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    <span>Client</span>
                  </div>
                  <div className="text-[0.875rem] font-semibold leading-[1.5] mt-1">
                    {project.client ? project.client.full_name : 'Unassigned'}
                  </div>
                </div>
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Start Date</span>
                  </div>
                  <div className="text-[0.875rem] font-semibold leading-[1.5] mt-1 tabular-nums">
                    {formatDateShort(project.start_date)}
                  </div>
                </div>
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Deadline</span>
                  </div>
                  <div className="text-[0.875rem] font-semibold leading-[1.5] mt-1 tabular-nums">
                    {formatDateShort(project.deadline)}
                  </div>
                </div>
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revisions</span>
                  </div>
                  <div className="text-[0.875rem] font-semibold leading-[1.5] mt-1 tabular-nums">
                    {project.revisions_used} / {project.revision_limit} rounds
                  </div>
                </div>
                <div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Visibility</span>
                  </div>
                  <div className="text-[0.875rem] font-semibold leading-[1.5] mt-1">
                    {getVisibilityLabel(project.visibility)}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-1 border-b border-[#E7E5DF] dark:border-white/10">
            {tabs.map((tab) => {
              const active = detailTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailTab(tab.id)}
                  className={`px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.25] border-b-2 whitespace-nowrap studio-transition ${
                    active
                      ? 'border-[#315BDB] text-[#315BDB] dark:text-[#7D9CF4]'
                      : 'border-transparent text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {detailTab === 'files' ? (
            <ProjectFilesManager
              projectId={project.id}
              projectTitle={project.title}
              workspaceId={workspaceId}
              accessToken={accessToken}
              onStorageChanged={onStorageChanged}
              onOpenSetupGuide={onOpenSetupGuide}
            />
          ) : detailTab === 'collaboration' ? (
            <ProjectCollaborationHub
              projectId={project.id}
              projectTitle={project.title}
              accessToken={accessToken}
              currentUserId={userId}
              currentUserName={actorName}
              actorRole="creator"
              canManage={true}
              onProjectUpdated={() => {
                void fetchProjectDetail(accessToken, project.id).then((detail) => {
                  if (detail.project) {
                    setProject(detail.project);
                    syncForm(detail.project);
                    onUpdated(detail.project);
                  }
                  if (detail.activity) setActivity(detail.activity);
                  if (detail.revisions) setRevisions(detail.revisions);
                });
              }}
            />
          ) : detailTab === 'delivery' ? (
            <ProjectDeliverySettingsPanel
              projectId={project.id}
              accessToken={accessToken}
              onOpenSetupGuide={onOpenSetupGuide}
            />
          ) : detailTab === 'client_access' ? (
            <ProjectClientAccessPanel
              projectId={project.id}
              projectTitle={project.title}
              accessToken={accessToken}
              clients={clients}
              onOpenWebsiteBuilder={() => setBuilderOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <Card padding="lg" tone="white" className="space-y-3">
                  <h2 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#315BDB]" />
                    <span>Project Brief</span>
                  </h2>
                  <p className="text-[0.9375rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line leading-[1.6]">
                    {project.brief?.trim()
                      ? project.brief
                      : 'No creative brief added yet. Click "Edit Project" to document goals and deliverable requirements.'}
                  </p>
                </Card>

                <Card padding="lg" tone="white" className="space-y-3">
                  <h2 className="text-[1rem] font-semibold leading-[1.35]">
                    Project Terms &amp; Handover
                  </h2>
                  <p className="text-[0.9375rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line leading-[1.6]">
                    {project.terms?.trim()
                      ? project.terms
                      : 'Standard creator release terms apply upon final approval.'}
                  </p>
                </Card>
              </div>

              <div className="lg:col-span-5 space-y-6">
                <Card padding="lg" tone="white" className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#315BDB]" />
                      <span>Template &amp; Project Team</span>
                    </h2>
                    {canManageProjectTeam && projectRoster.some((r) => r.workspace_role !== 'owner') && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={savingTeam}
                        icon={<Save className="w-3.5 h-3.5" />}
                        onClick={() => void handleSaveProjectTeam()}
                      >
                        {savingTeam ? 'Saving...' : 'Save Team'}
                      </Button>
                    )}
                  </div>
                  <div className="space-y-4">
                    <div>
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                        Presentation Template
                      </div>
                      <div className="text-[0.875rem] font-semibold leading-[1.5] mt-0.5">
                        {project.template?.name || `${getCategoryLabel(project.template_category)} Template`}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 space-y-2.5">
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                        Project Team Assignments
                      </div>
                      {projectRoster.length === 0 ? (
                        assignedMembersList.length === 0 ? (
                          <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                            Workspace owner only
                          </div>
                        ) : (
                          <ul className="space-y-1 text-[0.8125rem] leading-[1.5]">
                            {assignedMembersList.map((m) => (
                              <li key={m.id} className="font-medium">
                                {m.invited_email} ({m.role})
                              </li>
                            ))}
                          </ul>
                        )
                      ) : (
                        <div className="space-y-2">
                          {projectRoster.map((member) => {
                            const isOwnerRow = member.workspace_role === 'owner';
                            return (
                              <div
                                key={member.member_id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2"
                              >
                                <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    disabled={isOwnerRow || !canManageProjectTeam}
                                    checked={isOwnerRow ? true : member.explicitly_assigned}
                                    onChange={() => handleToggleRosterAssignment(member.user_id)}
                                    className="h-4 w-4 accent-[#315BDB]"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[0.8125rem] font-semibold truncate">
                                      {member.full_name}
                                    </div>
                                    <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] truncate">
                                      {member.email} &middot; {member.workspace_role.replace(/_/g, ' ')}
                                    </div>
                                  </div>
                                </label>

                                {isOwnerRow ? (
                                  <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                                    Full Owner Access
                                  </span>
                                ) : canManageProjectTeam ? (
                                  <select
                                    value={member.assignment_role}
                                    disabled={!member.explicitly_assigned}
                                    onChange={(e) =>
                                      handleChangeRosterRole(
                                        member.user_id,
                                        e.target.value as 'project_manager' | 'editor' | 'viewer'
                                      )
                                    }
                                    className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-1 text-[0.75rem] font-medium disabled:opacity-50"
                                  >
                                    <option value="project_manager">Project Manager</option>
                                    <option value="editor">Editor</option>
                                    <option value="viewer">Viewer</option>
                                  </select>
                                ) : (
                                  <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                                    {member.explicitly_assigned
                                      ? member.assignment_role.replace(/_/g, ' ')
                                      : 'Not assigned'}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </Card>

                <Card padding="lg" tone="white" className="space-y-4">
                  <h2 className="text-[1rem] font-semibold leading-[1.35]">
                    Project Activity &amp; Revisions
                  </h2>
                  {revisions.length > 0 && (
                    <div className="space-y-2 pb-3 border-b border-[#E7E5DF] dark:border-white/10">
                      <div className="text-[0.75rem] font-semibold leading-[1.35] tabular-nums">
                        Revision Requests ({revisions.length})
                      </div>
                      {revisions.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-lg bg-[#F6F3ED] dark:bg-[#16181C] p-3 text-[0.8125rem] leading-[1.5]"
                        >
                          <div className="font-semibold tabular-nums">
                            Round {r.round_number} &middot; {r.status.replace(/_/g, ' ')}
                          </div>
                          <div className="text-[#5B5F68] dark:text-[#C5C8CE] mt-0.5">
                            {r.description}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activity.length === 0 ? (
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      No activity events logged for this project yet.
                    </p>
                  ) : (
                    <ul className="space-y-2.5 text-[0.8125rem] leading-[1.5]">
                      {activity.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">{item.summary}</div>
                            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                              {item.actor_name}
                            </div>
                          </div>
                          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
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
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        title="Delete Project"
        description={`Are you sure you want to permanently delete "${project.title}"? This removes all associated project metadata and cannot be undone.`}
        confirmLabel="Delete Project"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
