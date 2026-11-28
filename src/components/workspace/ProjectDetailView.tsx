import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  FileText,
  Globe,
  Layers,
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
import {
  deleteProject,
  duplicateProject,
  fetchProjectDetail,
  updateProject,
} from '../../lib/workspaceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ProjectFilesManager } from './ProjectFilesManager';
import { ProjectClientAccessPanel } from './ProjectClientAccessPanel';
import { ProjectWebsiteBuilder } from '../websites/ProjectWebsiteBuilder';
import { ProjectCollaborationHub } from '../collaboration/ProjectCollaborationHub';
import {
  CURATED_COVER_PRESETS,
  formatDateShort,
  formatRelativeTime,
  getCategoryLabel,
  getStatusDotColor,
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
  initialDetailTab?: 'files' | 'collaboration' | 'client_access' | 'overview';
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
  initialDetailTab = 'files',
}: ProjectDetailViewProps) {
  const [project, setProject] = useState<ProjectRecord | null>(initialProject ?? null);
  const [activity, setActivity] = useState<ProjectActivityRecord[]>([]);
  const [revisions, setRevisions] = useState<RevisionRequestRecord[]>([]);
  const [loading, setLoading] = useState(!initialProject);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'files' | 'collaboration' | 'client_access' | 'overview'>(
    initialDetailTab
  );

  useEffect(() => {
    setDetailTab(initialDetailTab);
  }, [projectId, initialDetailTab]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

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
    fetchProjectDetail(accessToken, projectId).then((res) => {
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

  const handleCoverUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450 * 1024) {
      setErrorMsg('Cover image upload must be under 450 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  if (loading && !project) {
    return (
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
        Loading project details...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Projects</span>
        </button>
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-6 text-sm text-red-800 dark:text-red-200">
          {errorMsg || 'Project could not be loaded.'}
        </div>
      </div>
    );
  }

  const assignedMembersList = teamMembers.filter((m) =>
    (project.assigned_member_ids || []).includes(m.id)
  );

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

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Projects</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setBuilderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A]"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Build Project Website</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              syncForm(project);
              setEditing((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
          >
            {editing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            <span>{editing ? 'Cancel Edit' : 'Edit Project'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleDuplicate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              handleStatusChange(project.status === 'archived' ? 'draft' : 'archived')
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
          >
            {project.status === 'archived' ? (
              <>
                <ArchiveRestore className="w-3.5 h-3.5" />
                <span>Restore</span>
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5" />
                <span>Archive</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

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

      {/* Edit Mode Form */}
      {editing ? (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#DCDDDA] dark:border-white/10 pb-4">
            <h2 className="font-display text-lg font-bold">Edit Project Details</h2>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-title" className="block text-xs font-medium">
                Project Title
              </label>
              <input
                id="edit-proj-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-desc" className="block text-xs font-medium">
                Description
              </label>
              <textarea
                id="edit-proj-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-cat" className="block text-xs font-medium">
                Project Category
              </label>
              <select
                id="edit-proj-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as TemplateCategory)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
              >
                {PROJECT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-client" className="block text-xs font-medium">
                Client
              </label>
              <select
                id="edit-proj-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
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
              <label htmlFor="edit-proj-status" className="block text-xs font-medium">
                Project Status
              </label>
              <select
                id="edit-proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-vis" className="block text-xs font-medium">
                Visibility
              </label>
              <select
                id="edit-proj-vis"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as ProjectVisibility)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
              >
                {PROJECT_VISIBILITIES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-start" className="block text-xs font-medium">
                Start Date
              </label>
              <input
                id="edit-proj-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-deadline" className="block text-xs font-medium">
                Deadline
              </label>
              <input
                id="edit-proj-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-proj-rev" className="block text-xs font-medium">
                Revision Allowance
              </label>
              <input
                id="edit-proj-rev"
                type="number"
                min={0}
                max={50}
                value={revisionLimit}
                onChange={(e) => setRevisionLimit(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Cover Image</span>
                <label className="cursor-pointer text-[#171918] dark:text-[#B7D96C] hover:underline">
                  Upload new
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2">
                {CURATED_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setCoverImageUrl(preset.url)}
                    className={`w-12 h-9 rounded border overflow-hidden ${
                      coverImageUrl === preset.url
                        ? 'border-[#B7D96C] ring-2 ring-[#B7D96C]/40'
                        : 'border-[#DCDDDA] dark:border-white/15 opacity-70'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-brief" className="block text-xs font-medium">
                Project Brief
              </label>
              <textarea
                id="edit-proj-brief"
                rows={3}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="edit-proj-terms" className="block text-xs font-medium">
                Project Terms
              </label>
              <textarea
                id="edit-proj-terms"
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>

            {teamMembers.length > 0 && (
              <div className="sm:col-span-2 space-y-2">
                <div className="text-xs font-medium">Assigned Team Members</div>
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
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          selected
                            ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                            : 'border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918]'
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
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden">
            {project.cover_image_url && (
              <div className="h-52 sm:h-64 bg-[#171918] overflow-hidden">
                <img
                  src={project.cover_image_url}
                  alt={project.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    <span className="font-medium text-[#171918] dark:text-[#B7D96C]">
                      {getCategoryLabel(project.template_category)}
                    </span>
                    <span>&middot;</span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#171918] dark:text-[#F7F7F4]">
                      <span className={`w-2 h-2 rounded-full ${getStatusDotColor(project.status)}`} />
                      {getStatusLabel(project.status)}
                    </span>
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                    {project.title}
                  </h1>
                  {project.description && (
                    <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                      {project.description}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 shrink-0 min-w-[200px]">
                  <label
                    htmlFor="detail-status-select"
                    className="block text-[11px] font-medium text-[#6C706C] dark:text-[#9CA19C]"
                  >
                    Workflow Status
                  </label>
                  <select
                    id="detail-status-select"
                    disabled={busy}
                    value={project.status}
                    onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-semibold focus:outline-none"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 border-t border-[#DCDDDA] dark:border-white/10 text-xs">
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    <span>Client</span>
                  </div>
                  <div className="font-semibold mt-1">
                    {project.client ? project.client.full_name : 'Unassigned'}
                  </div>
                </div>
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Start Date</span>
                  </div>
                  <div className="font-semibold mt-1">{formatDateShort(project.start_date)}</div>
                </div>
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Deadline</span>
                  </div>
                  <div className="font-semibold mt-1">{formatDateShort(project.deadline)}</div>
                </div>
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revisions</span>
                  </div>
                  <div className="font-semibold mt-1 tabular-nums">
                    {project.revisions_used} / {project.revision_limit} rounds
                  </div>
                </div>
                <div>
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Visibility</span>
                  </div>
                  <div className="font-semibold mt-1">{getVisibilityLabel(project.visibility)}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-[#DCDDDA] dark:border-white/10">
            <button
              type="button"
              onClick={() => setDetailTab('files')}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                detailTab === 'files'
                  ? 'border-[#171918] dark:border-[#B7D96C] text-[#171918] dark:text-[#B7D96C]'
                  : 'border-transparent text-[#6C706C] dark:text-[#9CA19C] hover:text-[#171918] dark:hover:text-white'
              }`}
            >
              Deliverables &amp; Vault Files
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('collaboration')}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                detailTab === 'collaboration'
                  ? 'border-[#171918] dark:border-[#B7D96C] text-[#171918] dark:text-[#B7D96C]'
                  : 'border-transparent text-[#6C706C] dark:text-[#9CA19C] hover:text-[#171918] dark:hover:text-white'
              }`}
            >
              Collaboration
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('client_access')}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                detailTab === 'client_access'
                  ? 'border-[#171918] dark:border-[#B7D96C] text-[#171918] dark:text-[#B7D96C]'
                  : 'border-transparent text-[#6C706C] dark:text-[#9CA19C] hover:text-[#171918] dark:hover:text-white'
              }`}
            >
              Client Access &amp; Invites
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('overview')}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                detailTab === 'overview'
                  ? 'border-[#171918] dark:border-[#B7D96C] text-[#171918] dark:text-[#B7D96C]'
                  : 'border-transparent text-[#6C706C] dark:text-[#9CA19C] hover:text-[#171918] dark:hover:text-white'
              }`}
            >
              Brief, Terms &amp; Activity
            </button>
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
          ) : detailTab === 'client_access' ? (
            <ProjectClientAccessPanel
              projectId={project.id}
              accessToken={accessToken}
              clients={clients}
              onOpenWebsiteBuilder={() => setBuilderOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                  <h2 className="font-display text-base font-semibold flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    <span>Project Brief</span>
                  </h2>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                  {project.brief?.trim()
                    ? project.brief
                    : 'No creative brief added yet. Click "Edit Project" to document goals and deliverable requirements.'}
                </p>
              </div>

              <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-3">
                <h2 className="font-display text-base font-semibold">Project Terms & Handover</h2>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                  {project.terms?.trim()
                    ? project.terms
                    : 'Standard creator release terms apply upon final approval.'}
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
                <h2 className="font-display text-base font-semibold flex items-center gap-2">
                  <Layers className="w-4 h-4" />
                  <span>Template & Team</span>
                </h2>
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Presentation Template</div>
                    <div className="font-semibold mt-0.5">
                      {project.template?.name || `${getCategoryLabel(project.template_category)} Template`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Assigned Team Members</div>
                    {assignedMembersList.length === 0 ? (
                      <div className="text-[#4F544F] dark:text-[#B8BCB8] mt-0.5">
                        Workspace owner only
                      </div>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {assignedMembersList.map((m) => (
                          <li key={m.id} className="font-medium">
                            {m.invited_email} ({m.role})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
                <h2 className="font-display text-base font-semibold">Project Activity & Revisions</h2>
                {revisions.length > 0 && (
                  <div className="space-y-2 pb-3 border-b border-[#DCDDDA] dark:border-white/10">
                    <div className="text-xs font-semibold">Revision Requests ({revisions.length})</div>
                    {revisions.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg bg-[#F7F7F4] dark:bg-[#171918] p-2.5 text-xs"
                      >
                        <div className="font-semibold">
                          Round {r.round_number} &middot; {r.status.replace(/_/g, ' ')}
                        </div>
                        <div className="text-[#4F544F] dark:text-[#B8BCB8] mt-0.5">
                          {r.description}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activity.length === 0 ? (
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    No activity events logged for this project yet.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {activity.map((item) => (
                      <li key={item.id} className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium">{item.summary}</div>
                          <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                            {item.actor_name}
                          </div>
                        </div>
                        <span className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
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
