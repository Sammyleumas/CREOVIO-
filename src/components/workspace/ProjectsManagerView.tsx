import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  type ClientRecord,
  type ProjectRecord,
  type ProjectStatus,
  type ProjectVisibility,
  type TemplateCategory,
} from '../../types/database';
import { deleteProject, duplicateProject, updateProject } from '../../lib/workspaceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyStage3D } from '../three/EmptyStage3D';
import {
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
  getStatusDotColor,
  getStatusLabel,
  getVisibilityLabel,
} from './helpers';

interface ProjectsManagerViewProps {
  projects: ProjectRecord[];
  clients: ClientRecord[];
  loading: boolean;
  error: string | null;
  accessToken: string;
  userId: string;
  actorName: string;
  workspaceId: string;
  onRetry: () => void;
  onOpenCreateWizard: () => void;
  onSelectProject: (project: ProjectRecord) => void;
  onProjectsChanged: () => Promise<void>;
}

type SortOption = 'updated_desc' | 'created_desc' | 'deadline_asc' | 'title_asc' | 'status';

export function ProjectsManagerView({
  projects,
  clients,
  loading,
  error,
  accessToken,
  userId,
  actorName,
  workspaceId,
  onRetry,
  onOpenCreateWizard,
  onSelectProject,
  onProjectsChanged,
}: ProjectsManagerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active_only' | ProjectStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TemplateCategory>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | ProjectVisibility>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (statusFilter === 'active_only' && p.status === 'archived') return false;
      if (statusFilter !== 'all' && statusFilter !== 'active_only' && p.status !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && p.template_category !== categoryFilter) return false;
      if (clientFilter === 'unassigned' && p.client_id !== null) return false;
      if (clientFilter !== 'all' && clientFilter !== 'unassigned' && p.client_id !== clientFilter) {
        return false;
      }
      if (visibilityFilter !== 'all' && p.visibility !== visibilityFilter) return false;

      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.brief || '').toLowerCase().includes(q) ||
        (p.client?.full_name || '').toLowerCase().includes(q) ||
        (p.client?.company_name || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'created_desc':
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        case 'deadline_asc': {
          if (!a.deadline && !b.deadline) return 0;
          if (!a.deadline) return 1;
          if (!b.deadline) return -1;
          return a.deadline.localeCompare(b.deadline);
        }
        case 'title_asc':
          return a.title.localeCompare(b.title);
        case 'status':
          return a.status.localeCompare(b.status);
        case 'updated_desc':
        default:
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }
    });
  }, [categoryFilter, clientFilter, projects, searchQuery, sortBy, statusFilter, visibilityFilter]);

  const handleDuplicate = async (proj: ProjectRecord) => {
    setActionError(null);
    setActionBusyId(proj.id);
    try {
      const res = await duplicateProject(accessToken, userId, actorName, workspaceId, proj);
      if (res.error) {
        setActionError(res.error);
        return;
      }
      await onProjectsChanged();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleArchiveToggle = async (proj: ProjectRecord) => {
    setActionError(null);
    setActionBusyId(proj.id);
    try {
      const nextStatus: ProjectStatus = proj.status === 'archived' ? 'draft' : 'archived';
      const res = await updateProject(accessToken, userId, actorName, workspaceId, proj.id, {
        status: nextStatus,
      });
      if (res.error) {
        setActionError(res.error);
        return;
      }
      await onProjectsChanged();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    setActionBusyId(deleteTarget.id);
    try {
      const res = await deleteProject(accessToken, workspaceId, deleteTarget.id);
      if (res.error) {
        setActionError(res.error);
        return;
      }
      setDeleteTarget(null);
      await onProjectsChanged();
    } finally {
      setActionBusyId(null);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setClientFilter('all');
    setVisibilityFilter('all');
    setSortBy('updated_desc');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] mt-1">
            Manage creative briefs, status workflows, client assignments, and presentation
            templates.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateWizard}
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {(error || actionError) && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError || error}</span>
          </div>
          {error && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded border border-red-300 dark:border-red-700 px-2.5 py-1 font-semibold"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6C706C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by title, brief, or client..."
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] pl-10 pr-4 py-2 text-sm focus:outline-none focus:border-[#171918] dark:focus:border-[#B7D96C]"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-medium focus:outline-none"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="created_desc">Newest Created</option>
              <option value="deadline_asc">Deadline Soonest</option>
              <option value="title_asc">Title (A–Z)</option>
              <option value="status">Status</option>
            </select>

            <div className="inline-flex rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`p-1.5 rounded-md ${
                  viewMode === 'grid'
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#6C706C]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`p-1.5 rounded-md ${
                  viewMode === 'list'
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#6C706C]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active_only">Active (Excl. Archived)</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
            className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
          >
            <option value="all">All Categories</option>
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by client"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
          >
            <option value="all">All Clients</option>
            <option value="unassigned">Unassigned Only</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by visibility"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as typeof visibilityFilter)}
            className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
          >
            <option value="all">All Visibility Levels</option>
            {PROJECT_VISIBILITIES.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading / Empty / Results */}
      {loading && projects.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F]"
            />
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] p-8 flex flex-col md:flex-row items-center gap-6">
          <div className="w-full max-w-[240px] shrink-0">
            <EmptyStage3D variant={categoryFilter === 'all' ? 'studio' : categoryFilter} height={150} />
          </div>
          <div className="space-y-3 text-center md:text-left">
            <h2 className="font-display text-lg font-semibold">
              {projects.length === 0 ? 'No projects yet' : 'No projects match these filters'}
            </h2>
            <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] max-w-md">
              {projects.length === 0
                ? 'Create your first creative project using the guided 6-step setup wizard.'
                : 'Try clearing your search or switching category and status filters.'}
            </p>
            <div className="flex flex-wrap justify-center md:justify-start gap-2.5">
              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2 text-xs font-medium"
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCreateWizard}
                className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918]"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Create Project</span>
              </button>
            </div>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((project) => {
            const busy = actionBusyId === project.id;
            return (
              <div
                key={project.id}
                className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectProject(project)}
                    className="w-full text-left block"
                  >
                    <div className="aspect-[16/9] bg-[#171918] overflow-hidden">
                      {project.cover_image_url ? (
                        <img
                          src={project.cover_image_url}
                          alt={project.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-mono text-[#9CA19C]">
                          {getCategoryShortLabel(project.template_category)}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                      <span>{getCategoryShortLabel(project.template_category)}</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#171918] dark:text-[#F7F7F4]">
                        <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotColor(project.status)}`} />
                        {getStatusLabel(project.status)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      className="text-left block w-full"
                    >
                      <h3 className="font-display text-base font-bold hover:underline line-clamp-1">
                        {project.title}
                      </h3>
                    </button>

                    <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] line-clamp-2 min-h-[2rem]">
                      {project.description || 'No description added.'}
                    </p>

                    <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] pt-1">
                      Client:{' '}
                      <span className="text-[#171918] dark:text-[#F7F7F4] font-medium">
                        {project.client ? project.client.full_name : 'Unassigned'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between gap-2 text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                  <span>
                    {project.deadline ? `Due ${formatDateShort(project.deadline)}` : `Updated ${formatRelativeTime(project.updated_at)}`}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      title="Open project details"
                      className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#171918] dark:text-[#F7F7F4]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDuplicate(project)}
                      title="Duplicate project"
                      className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#171918] dark:text-[#F7F7F4] disabled:opacity-40"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleArchiveToggle(project)}
                      title={project.status === 'archived' ? 'Restore project' : 'Archive project'}
                      className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#171918] dark:text-[#F7F7F4] disabled:opacity-40"
                    >
                      {project.status === 'archived' ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDeleteTarget(project)}
                      title="Delete project"
                      className="p-1.5 rounded-md hover:bg-red-500/10 text-red-600 dark:text-red-400 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#DCDDDA] dark:border-white/10 text-[#6C706C] dark:text-[#9CA19C]">
              <tr>
                <th className="py-3.5 px-4 font-medium">Project</th>
                <th className="py-3.5 px-4 font-medium">Client</th>
                <th className="py-3.5 px-4 font-medium">Category</th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                <th className="py-3.5 px-4 font-medium">Visibility</th>
                <th className="py-3.5 px-4 font-medium">Deadline</th>
                <th className="py-3.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCDDDA] dark:divide-white/10">
              {filteredProjects.map((project) => {
                const busy = actionBusyId === project.id;
                return (
                  <tr key={project.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        className="font-semibold text-[#171918] dark:text-[#F7F7F4] hover:underline text-left"
                      >
                        {project.title}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-[#4F544F] dark:text-[#B8BCB8]">
                      {project.client ? project.client.full_name : 'Unassigned'}
                    </td>
                    <td className="py-3.5 px-4">{getCategoryShortLabel(project.template_category)}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotColor(project.status)}`} />
                        {getStatusLabel(project.status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#6C706C] dark:text-[#9CA19C]">
                      {getVisibilityLabel(project.visibility)}
                    </td>
                    <td className="py-3.5 px-4">{formatDateShort(project.deadline)}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectProject(project)}
                          className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
                          title="Open"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDuplicate(project)}
                          className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
                          title="Duplicate"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleArchiveToggle(project)}
                          className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
                          title={project.status === 'archived' ? 'Restore' : 'Archive'}
                        >
                          {project.status === 'archived' ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(project)}
                          className="p-1.5 rounded hover:bg-red-500/10 text-red-600 dark:text-red-400"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Project"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Project"
        destructive
        busy={Boolean(deleteTarget && actionBusyId === deleteTarget.id)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
