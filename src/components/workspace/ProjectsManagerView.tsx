import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Columns3,
  Copy,
  Eye,
  FolderKanban,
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
  Button,
  Card,
  DataTable,
  ErrorState,
  StatusIndicator,
  getProjectStatusTone,
  getStatusIcon,
} from '../ui';
import {
  computeProjectProgress,
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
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

const BOARD_COLUMNS: ProjectStatus[] = [
  'draft',
  'in_progress',
  'in_review',
  'revision_requested',
  'revision_in_progress',
  'approved',
  'completed',
];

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
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'board'>('grid');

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

  const handleQuickStatusChange = async (proj: ProjectRecord, nextStatus: ProjectStatus) => {
    if (proj.status === nextStatus) return;
    setActionError(null);
    setActionBusyId(proj.id);
    try {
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
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
            Projects
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
            Manage creative briefs, workflow milestones, client assignments, and presentation websites.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<Plus className="w-4 h-4" />}
          onClick={onOpenCreateWizard}
          className="self-start sm:self-auto"
        >
          New Project
        </Button>
      </div>

      {(error || actionError) && (
        <ErrorState
          title="Unable to update projects"
          message={actionError || error || ''}
          onRetry={error ? onRetry : undefined}
        />
      )}

      {/* Search, Filter & View Mode Toolbar */}
      <Card padding="sm" tone="white" className="space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5B5F68] dark:text-[#9397A1] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by title, brief, or client..."
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] pl-10 pr-4 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="created_desc">Newest Created</option>
              <option value="deadline_asc">Deadline Soonest</option>
              <option value="title_asc">Title (A–Z)</option>
              <option value="status">Status</option>
            </select>

            <div className="inline-flex rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[0.75rem] font-medium studio-transition ${
                  viewMode === 'grid'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[0.75rem] font-medium studio-transition ${
                  viewMode === 'list'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                aria-label="Board view"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[0.75rem] font-medium studio-transition ${
                  viewMode === 'board'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Board</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none"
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
            className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none"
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
            className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none"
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
            className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:outline-none"
          >
            <option value="all">All Visibility Levels</option>
            {PROJECT_VISIBILITIES.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Loading / Empty / Grid / List / Board */}
      {loading && projects.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-60 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] animate-pulse"
            />
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <Card padding="lg" tone="white" className="border-dashed flex flex-col md:flex-row items-center gap-6">
          <div className="w-full max-w-[240px] shrink-0">
            <EmptyStage3D variant={categoryFilter === 'all' ? 'studio' : categoryFilter} height={150} />
          </div>
          <div className="space-y-3 text-center md:text-left">
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
              {projects.length === 0 ? 'No projects yet' : 'No projects match these filters'}
            </h2>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-md">
              {projects.length === 0
                ? 'Create your first creative project using the guided setup wizard.'
                : 'Try clearing your search or adjusting category and status filters.'}
            </p>
            <div className="flex flex-wrap justify-center md:justify-start gap-2.5">
              {projects.length > 0 && (
                <Button variant="outline" onClick={resetFilters}>
                  Reset Filters
                </Button>
              )}
              <Button variant="primary" icon={<FolderPlus className="w-4 h-4" />} onClick={onOpenCreateWizard}>
                Create Project
              </Button>
            </div>
          </div>
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((project) => {
            const busy = actionBusyId === project.id;
            const progress = computeProjectProgress(project.status);
            return (
              <Card
                key={project.id}
                padding="none"
                tone="white"
                interactive
                className="overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectProject(project)}
                    className="w-full text-left block"
                  >
                    <div className="aspect-[16/9] bg-[#24262B] overflow-hidden">
                      {project.cover_image_url ? (
                        <img
                          src={project.cover_image_url}
                          alt={project.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover hover:scale-[1.02] studio-transition"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[0.75rem] font-medium text-[#C5C8CE] bg-gradient-to-br from-[#24262B] to-[#315BDB]/35">
                          <FolderKanban className="w-5 h-5 opacity-75" />
                          <span>{getCategoryShortLabel(project.template_category)}</span>
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                        {getCategoryShortLabel(project.template_category)}
                      </span>
                      <StatusIndicator
                        label={getStatusLabel(project.status)}
                        tone={getProjectStatusTone(project.status)}
                        icon={getStatusIcon(project.status)}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      className="text-left block w-full"
                    >
                      <h3 className="text-[1rem] font-semibold leading-[1.35] hover:text-[#315BDB] dark:hover:text-[#7D9CF4] studio-transition line-clamp-1">
                        {project.title}
                      </h3>
                    </button>

                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] line-clamp-2 min-h-[2.4rem]">
                      {project.description || 'No description added.'}
                    </p>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        <span>
                          Client:{' '}
                          <span className="text-[#24262B] dark:text-[#F6F3ED] font-medium">
                            {project.client ? project.client.full_name : 'Unassigned'}
                          </span>
                        </span>
                        <span className="tabular-nums">{progress}%</span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#315BDB]"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                  <span>
                    {project.deadline
                      ? `Due ${formatDateShort(project.deadline)}`
                      : `Updated ${formatRelativeTime(project.updated_at)}`}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      title="Open project details"
                      className="p-1.5 rounded-md hover:bg-[#F6F3ED] dark:hover:bg-white/10 text-[#24262B] dark:text-[#F6F3ED]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDuplicate(project)}
                      title="Duplicate project"
                      className="p-1.5 rounded-md hover:bg-[#F6F3ED] dark:hover:bg-white/10 text-[#24262B] dark:text-[#F6F3ED] disabled:opacity-40"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleQuickStatusChange(
                          project,
                          project.status === 'archived' ? 'draft' : 'archived'
                        )
                      }
                      title={project.status === 'archived' ? 'Restore project' : 'Archive project'}
                      className="p-1.5 rounded-md hover:bg-[#F6F3ED] dark:hover:bg-white/10 text-[#24262B] dark:text-[#F6F3ED] disabled:opacity-40"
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
              </Card>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <DataTable
          rows={filteredProjects}
          rowKey={(row) => row.id}
          onRowClick={onSelectProject}
          columns={[
            {
              key: 'title',
              header: 'Project',
              render: (project) => (
                <div className="min-w-0">
                  <div className="font-semibold text-[#24262B] dark:text-[#F6F3ED] truncate">
                    {project.title}
                  </div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                    {getCategoryShortLabel(project.template_category)}
                  </div>
                </div>
              ),
            },
            {
              key: 'client',
              header: 'Client',
              render: (project) => (
                <span className="text-[0.875rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                  {project.client ? project.client.full_name : 'Unassigned'}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (project) => (
                <StatusIndicator
                  label={getStatusLabel(project.status)}
                  tone={getProjectStatusTone(project.status)}
                  icon={getStatusIcon(project.status)}
                />
              ),
            },
            {
              key: 'visibility',
              header: 'Visibility',
              render: (project) => (
                <span className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                  {getVisibilityLabel(project.visibility)}
                </span>
              ),
            },
            {
              key: 'deadline',
              header: 'Deadline',
              render: (project) => (
                <span className="text-[0.8125rem] tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                  {formatDateShort(project.deadline)}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (project) => {
                const busy = actionBusyId === project.id;
                return (
                  <div
                    className="inline-flex items-center justify-end gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProject(project)}
                      className="p-1.5 rounded hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                      title="Open"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDuplicate(project)}
                      className="p-1.5 rounded hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleQuickStatusChange(
                          project,
                          project.status === 'archived' ? 'draft' : 'archived'
                        )
                      }
                      className="p-1.5 rounded hover:bg-[#F6F3ED] dark:hover:bg-white/10"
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
                );
              },
            },
          ]}
        />
      ) : (
        /* Studio Workflow Board View */
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-flow-col auto-cols-[290px] gap-4 min-w-max">
            {(statusFilter === 'archived' ? [...BOARD_COLUMNS, 'archived' as ProjectStatus] : BOARD_COLUMNS).map(
              (colStatus) => {
                const colProjects = filteredProjects.filter((p) => p.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/80 dark:bg-[#1E2025]/60 p-3.5 space-y-3 flex flex-col"
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <StatusIndicator
                        label={getStatusLabel(colStatus)}
                        tone={getProjectStatusTone(colStatus)}
                        icon={getStatusIcon(colStatus)}
                      />
                      <span className="text-[0.75rem] font-semibold tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                        {colProjects.length}
                      </span>
                    </div>

                    {colProjects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E7E5DF] dark:border-white/10 p-4 text-center text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        No projects
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {colProjects.map((project) => {
                          const busy = actionBusyId === project.id;
                          return (
                            <div
                              key={project.id}
                              className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3.5 space-y-2.5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
                            >
                              <button
                                type="button"
                                onClick={() => onSelectProject(project)}
                                className="text-left w-full group"
                              >
                                <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                                  {getCategoryShortLabel(project.template_category)}
                                </div>
                                <div className="text-[0.9375rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] group-hover:text-[#315BDB] dark:group-hover:text-[#7D9CF4] line-clamp-2 mt-0.5">
                                  {project.title}
                                </div>
                              </button>

                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#C5C8CE] truncate">
                                {project.client ? project.client.full_name : 'Unassigned'} &middot;{' '}
                                <span className="tabular-nums">
                                  {project.deadline ? formatDateShort(project.deadline) : 'No deadline'}
                                </span>
                              </div>

                              <div className="pt-2 border-t border-[#E7E5DF] dark:border-white/10">
                                <select
                                  aria-label={`Move ${project.title} status`}
                                  disabled={busy}
                                  value={project.status}
                                  onChange={(e) =>
                                    void handleQuickStatusChange(project, e.target.value as ProjectStatus)
                                  }
                                  className="w-full rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.75rem] font-medium focus:outline-none focus:border-[#315BDB]"
                                >
                                  {PROJECT_STATUSES.map((s) => (
                                    <option key={s.value} value={s.value}>
                                      Move to: {s.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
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
