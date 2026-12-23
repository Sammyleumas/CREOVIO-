import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Grid,
  HardDrive,
  Heart,
  History,
  Image as ImageIcon,
  Layers,
  List,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  CreativeFileCategory,
  FileFolderRecord,
  ProjectFileRecord,
  StorageUsageSummary,
  UploadQueueItem,
} from '../../types/database';
import {
  createProjectFolder,
  deleteProjectFile,
  deleteProjectFolder,
  fetchFileDetail,
  fetchProjectFiles,
  fetchSignedDownloadUrl,
  fetchSignedPreviewUrl,
  renameProjectFolder,
  updateFileMetadata,
  updateUploadSessionStatus,
  verifyFileIntegrity,
  type FileDetailResponse,
  type SignedPreviewResponse,
  type VerifyIntegrityResponse,
} from '../../lib/storageApi';
import {
  cancelQueuedUpload,
  createInitialQueueItem,
  DEFAULT_UPLOAD_CONCURRENCY,
  executeQueuedFileUpload,
} from '../../lib/fileUploadEngine';
import {
  downloadCreatorProofingZip,
  downloadProofingCsv,
  fetchCreatorProofingSummary,
} from '../../lib/proofingApi';
import type { CreatorProofingSummary } from '../../types/proofing';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Button, NotificationBanner } from '../ui';
import { formatBytes, formatDateShort, formatRelativeTime } from './helpers';

interface ProjectFilesManagerProps {
  projectId: string;
  projectTitle: string;
  workspaceId: string;
  accessToken: string;
  onStorageChanged?: () => void;
  onOpenSetupGuide?: () => void;
}

const CATEGORY_FILTERS: Array<{ value: 'all' | CreativeFileCategory; label: string }> = [
  { value: 'all', label: 'All Deliverables' },
  { value: 'photography', label: 'Photography' },
  { value: 'videography', label: 'Videography' },
  { value: 'graphic_design', label: 'Graphic Design' },
  { value: 'brand_identity', label: 'Brand Identity' },
  { value: 'web_design_dev', label: 'Web & Dev' },
  { value: 'documents_archives', label: 'Docs & Archives' },
];

type SortOption = 'newest' | 'name' | 'largest' | 'type';

function triggerBrowserDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function getCategoryBadgeLabel(cat: CreativeFileCategory): string {
  switch (cat) {
    case 'photography':
      return 'Photography';
    case 'videography':
      return 'Videography';
    case 'graphic_design':
      return 'Graphic Design';
    case 'brand_identity':
      return 'Brand Identity';
    case 'web_design_dev':
      return 'Web & Dev';
    case 'documents_archives':
      return 'Docs & Archive';
    default:
      return 'Deliverable';
  }
}

function FileCategoryIcon({ category, className = 'w-5 h-5' }: { category: CreativeFileCategory; className?: string }) {
  switch (category) {
    case 'photography':
      return <ImageIcon className={className} />;
    case 'videography':
      return <Film className={className} />;
    case 'graphic_design':
    case 'brand_identity':
      return <Layers className={className} />;
    case 'web_design_dev':
      return <Code2 className={className} />;
    case 'documents_archives':
      return <FileArchive className={className} />;
    default:
      return <FileText className={className} />;
  }
}

function getUploadStatusLabel(item: UploadQueueItem): string {
  switch (item.status) {
    case 'preparing':
      return 'Preparing...';
    case 'hashing':
      return `Hashing SHA-256 (${item.hashProgress}%)`;
    case 'uploading':
      return item.uploadMode === 'tus_resumable'
        ? `TUS chunk ${Math.min(item.completedPartsCount + 1, item.totalParts)}/${item.totalParts} (${item.uploadProgress}%)`
        : `Uploading (${item.uploadProgress}%)`;
    case 'paused':
      return `Paused (${item.uploadProgress}%)`;
    case 'processing':
      return 'Finalizing upload...';
    case 'verifying':
      return 'Verifying Storage SHA-256...';
    case 'completed':
      return 'Stored & Verified';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Expired';
    default:
      return item.status;
  }
}

export function ProjectFilesManager({
  projectId,
  projectTitle,
  workspaceId,
  accessToken,
  onStorageChanged,
  onOpenSetupGuide,
}: ProjectFilesManagerProps) {
  const [files, setFiles] = useState<ProjectFileRecord[]>([]);
  const [folders, setFolders] = useState<FileFolderRecord[]>([]);
  const [storageUsage, setStorageUsage] = useState<StorageUsageSummary | null>(null);
  const [canManage, setCanManage] = useState(true);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Navigation, Search & Filters
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CreativeFileCategory>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [latestOnly, setLatestOnly] = useState(true);
  const [selectsOnly, setSelectsOnly] = useState(false);
  const [proofingSummary, setProofingSummary] = useState<CreatorProofingSummary | null>(null);

  useEffect(() => {
    let mounted = true;
    void fetchCreatorProofingSummary(accessToken, projectId).then((res) => {
      if (mounted && res.ok && res.data && !res.data.migrationRequired) {
        setProofingSummary(res.data);
      }
    });
    return () => {
      mounted = false;
    };
  }, [accessToken, projectId]);

  const shortlistedFileIdSet = useMemo(
    () => new Set(proofingSummary?.selectedFileIds ?? []),
    [proofingSummary?.selectedFileIds]
  );

  // Folder Creation / Rename / Delete
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');
  const [folderDeleteTarget, setFolderDeleteTarget] = useState<FileFolderRecord | null>(null);

  // Upload Drag-and-Drop & Concurrency Queue
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const activeCountRef = useRef(0);
  const queueRef = useRef<UploadQueueItem[]>([]);
  queueRef.current = queue;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const versionTargetFileIdRef = useRef<string | null>(null);

  // File Detail Drawer & Preview Modal & Delete Dialog
  const [detailData, setDetailData] = useState<FileDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editFolderId, setEditFolderId] = useState<string>('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [integrityCheckResult, setIntegrityCheckResult] = useState<VerifyIntegrityResponse | null>(null);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);

  const [previewTarget, setPreviewTarget] = useState<ProjectFileRecord | null>(null);
  const [previewState, setPreviewState] = useState<SignedPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [fileDeleteTarget, setFileDeleteTarget] = useState<ProjectFileRecord | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!accessToken || !projectId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchProjectFiles(accessToken, projectId);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load project files.');
      return;
    }
    setFiles(res.data.files);
    setFolders(res.data.folders);
    setStorageUsage(res.data.storageUsage);
    setCanManage(res.data.canManage);
    setStorageConfigured(res.data.storageConfigured);
  }, [accessToken, projectId]);

  useEffect(() => {
    setCurrentFolderId(null);
    setDetailData(null);
    void loadFiles();
  }, [loadFiles]);

  const patchQueueItem = useCallback((localId: string, patch: Partial<UploadQueueItem>) => {
    setQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  }, []);

  const pumpUploadQueue = useCallback(() => {
    if (!accessToken) return;
    while (activeCountRef.current < DEFAULT_UPLOAD_CONCURRENCY) {
      const next = queueRef.current.find(
        (item) => item.status === 'preparing' && !abortControllersRef.current.has(item.localId)
      );
      if (!next) break;

      const controller = new AbortController();
      abortControllersRef.current.set(next.localId, controller);
      activeCountRef.current += 1;

      void executeQueuedFileUpload(next, {
        accessToken,
        abortController: controller,
        onUpdate: patchQueueItem,
        onCompleted: () => {
          void loadFiles();
          onStorageChanged?.();
        },
      }).finally(() => {
        abortControllersRef.current.delete(next.localId);
        activeCountRef.current = Math.max(0, activeCountRef.current - 1);
        setTimeout(() => pumpUploadQueue(), 0);
      });
    }
  }, [accessToken, loadFiles, onStorageChanged, patchQueueItem]);

  useEffect(() => {
    pumpUploadQueue();
  }, [queue, pumpUploadQueue]);

  const enqueueFiles = (fileList: FileList | File[], targetFileIdForVersion?: string | null) => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!canManage) {
      setErrorMsg('Your workspace role (viewer) does not have upload permission.');
      return;
    }
    if (!storageConfigured) {
      setErrorMsg(
        'Supabase Storage is not configured on this server yet. Add your Supabase Secrets first.'
      );
      return;
    }

    const items = Array.from(fileList).map((f) =>
      createInitialQueueItem({
        file: f,
        projectId,
        workspaceId,
        folderId: currentFolderId,
        targetFileIdForVersion: targetFileIdForVersion ?? null,
      })
    );
    if (items.length === 0) return;
    setQueue((prev) => [...items, ...prev]);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleVersionInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const targetId = versionTargetFileIdRef.current;
    if (e.target.files && e.target.files.length > 0 && targetId) {
      enqueueFiles([e.target.files[0]], targetId);
      e.target.value = '';
    }
  };

  const handlePauseUpload = async (item: UploadQueueItem) => {
    const controller = abortControllersRef.current.get(item.localId);
    if (controller) controller.abort();
    patchQueueItem(item.localId, { status: 'paused' });
    if (item.sessionId) {
      await updateUploadSessionStatus(accessToken, item.sessionId, { uploadStatus: 'paused' });
    }
  };

  const handleResumeUpload = (item: UploadQueueItem) => {
    patchQueueItem(item.localId, { status: 'preparing', errorMessage: null });
  };

  const handleCancelUpload = async (item: UploadQueueItem) => {
    const controller = abortControllersRef.current.get(item.localId);
    if (controller) controller.abort();
    patchQueueItem(item.localId, { status: 'cancelled' });
    await cancelQueuedUpload(accessToken, item);
    await loadFiles();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  // Folder Breadcrumbs
  const folderBreadcrumbs = useMemo(() => {
    const map = new Map(folders.map((f) => [f.id, f]));
    const chain: FileFolderRecord[] = [];
    let cursor = currentFolderId ? map.get(currentFolderId) : undefined;
    let guard = 0;
    while (cursor && guard < 20) {
      chain.unshift(cursor);
      cursor = cursor.parent_folder_id ? map.get(cursor.parent_folder_id) : undefined;
      guard += 1;
    }
    return chain;
  }, [folders, currentFolderId]);

  const childFolders = useMemo(
    () => folders.filter((f) => (f.parent_folder_id ?? null) === currentFolderId),
    [folders, currentFolderId]
  );

  // Filtered Files
  const visibleFiles = useMemo(() => {
    const storedOnly = files.filter(
      (f) => f.storage_status === 'stored' || f.storage_status === 'verifying'
    );
    const folderScoped = storedOnly.filter((f) => {
      if (searchQuery.trim() || selectsOnly) return true; // Global search/selects across folders
      return (f.folder_id ?? null) === currentFolderId;
    });
    const versionScoped = latestOnly
      ? folderScoped.filter((f) => f.is_latest_version)
      : folderScoped;
    const selectsScoped = selectsOnly
      ? versionScoped.filter((f) => shortlistedFileIdSet.has(f.id))
      : versionScoped;
    const catScoped =
      categoryFilter === 'all'
        ? selectsScoped
        : selectsScoped.filter((f) => f.file_category === categoryFilter);
    const searched = searchQuery.trim()
      ? catScoped.filter((f) => {
          const q = searchQuery.trim().toLowerCase();
          return (
            f.original_filename.toLowerCase().includes(q) ||
            f.display_name.toLowerCase().includes(q) ||
            f.file_extension.toLowerCase().includes(q)
          );
        })
      : catScoped;

    return [...searched].sort((a, b) => {
      if (sortBy === 'name') return a.display_name.localeCompare(b.display_name);
      if (sortBy === 'largest') return b.file_size_bytes - a.file_size_bytes;
      if (sortBy === 'type') return a.file_extension.localeCompare(b.file_extension);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [files, searchQuery, selectsOnly, shortlistedFileIdSet, currentFolderId, latestOnly, categoryFilter, sortBy]);

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    setBusyAction(true);
    setErrorMsg(null);
    const res = await createProjectFolder(
      accessToken,
      projectId,
      newFolderName.trim(),
      currentFolderId
    );
    setBusyAction(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setNewFolderName('');
    setNewFolderOpen(false);
    await loadFiles();
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!renameFolderInput.trim()) return;
    setBusyAction(true);
    const res = await renameProjectFolder(
      accessToken,
      projectId,
      folderId,
      renameFolderInput.trim()
    );
    setBusyAction(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setRenamingFolderId(null);
    setRenameFolderInput('');
    await loadFiles();
  };

  const handleDeleteFolder = async () => {
    if (!folderDeleteTarget) return;
    setBusyAction(true);
    const res = await deleteProjectFolder(accessToken, projectId, folderDeleteTarget.id);
    setBusyAction(false);
    setFolderDeleteTarget(null);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (currentFolderId === folderDeleteTarget.id) {
      setCurrentFolderId(null);
    }
    await loadFiles();
  };

  const handleDownloadOriginal = async (file: ProjectFileRecord) => {
    setErrorMsg(null);
    const res = await fetchSignedDownloadUrl(accessToken, file.id);
    if (res.error || !res.data?.url) {
      setErrorMsg(res.error || 'Could not generate signed download link.');
      return;
    }
    triggerBrowserDownload(res.data.url, res.data.originalFilename);
  };

  const handleOpenPreview = async (file: ProjectFileRecord) => {
    setPreviewTarget(file);
    setPreviewState(null);
    setPreviewLoading(true);
    const res = await fetchSignedPreviewUrl(accessToken, file.id);
    setPreviewLoading(false);
    if (res.error || !res.data) {
      setPreviewState({
        previewable: false,
        reason: res.error || 'Failed to inspect preview availability.',
      });
      return;
    }
    setPreviewState(res.data);
  };

  const handleOpenDetails = async (file: ProjectFileRecord) => {
    setDetailLoading(true);
    setIntegrityCheckResult(null);
    const res = await fetchFileDetail(accessToken, file.id);
    setDetailLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load file details.');
      return;
    }
    setDetailData(res.data);
    setEditDisplayName(res.data.file.display_name || res.data.file.original_filename);
    setEditDescription(res.data.file.description || '');
    setEditFolderId(res.data.file.folder_id || '');
  };

  const handleSaveMetadata = async () => {
    if (!detailData) return;
    setSavingMeta(true);
    setErrorMsg(null);
    const res = await updateFileMetadata(accessToken, detailData.file.id, {
      displayName: editDisplayName.trim(),
      description: editDescription.trim() || null,
      folderId: editFolderId || null,
    });
    setSavingMeta(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Failed to save metadata.');
      return;
    }
    setInfoMsg('File display metadata updated without altering original binary.');
    await handleOpenDetails(res.data.file);
    await loadFiles();
  };

  const handleVerifyIntegrity = async () => {
    if (!detailData) return;
    setVerifyingIntegrity(true);
    setErrorMsg(null);
    const res = await verifyFileIntegrity(accessToken, detailData.file.id);
    setVerifyingIntegrity(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Supabase Storage integrity check failed.');
      return;
    }
    setIntegrityCheckResult(res.data);
    await loadFiles();
  };

  const handleConfirmDeleteFile = async () => {
    if (!fileDeleteTarget) return;
    setBusyAction(true);
    const res = await deleteProjectFile(accessToken, fileDeleteTarget.id);
    setBusyAction(false);
    setFileDeleteTarget(null);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (detailData?.file.id === fileDeleteTarget.id) {
      setDetailData(null);
    }
    setInfoMsg(`Deleted "${fileDeleteTarget.original_filename}".`);
    await loadFiles();
    onStorageChanged?.();
  };

  const handleCopySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const quotaPct = useMemo(() => {
    if (!storageUsage || storageUsage.quota_bytes <= 0) return 0;
    const total = storageUsage.total_bytes + storageUsage.reserved_bytes;
    return Math.min(100, Math.round((total / storageUsage.quota_bytes) * 100));
  }, [storageUsage]);

  return (
    <div className="space-y-6">
      {/* Hidden File Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Select original files to upload"
      />
      <input
        ref={versionInputRef}
        type="file"
        onChange={handleVersionInputChange}
        className="sr-only"
        aria-label="Select new file version to upload"
      />

      {/* Supabase Storage Configuration Alert (Honest failure — never mocks uploads) */}
      {!storageConfigured && (
        <div className="rounded-2xl border border-[#D77B60]/40 bg-[#D77B60]/12 dark:bg-[#D77B60]/15 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[0.875rem] font-semibold leading-[1.35] text-[#7F301B] dark:text-[#FAD2C5] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Supabase Storage Credentials Required</span>
            </div>
            <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] leading-[1.5]">
              Original file uploads to the private <code className="font-mono">creovio-files</code> bucket and zero-loss signed downloads require <code className="font-mono">VITE_SUPABASE_URL</code>,{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>, and <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> in server Secrets.
            </p>
          </div>
          {onOpenSetupGuide && (
            <Button size="sm" onClick={onOpenSetupGuide} className="shrink-0">
              Setup Storage &amp; SQL
            </Button>
          )}
        </div>
      )}

      {/* Storage Accounting & Quota Card */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Zero-Loss Original Vault (<code className="font-mono">creovio-files</code>) &middot; {projectTitle}</span>
            </div>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
              Project Deliverables &amp; Supabase Storage
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <>
                <Button
                  variant="outline"
                  onClick={() => setNewFolderOpen((v) => !v)}
                  icon={<FolderPlus className="w-3.5 h-3.5" />}
                >
                  New Folder
                </Button>
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!storageConfigured}
                  icon={<UploadCloud className="w-4 h-4" />}
                >
                  Upload Originals
                </Button>
              </>
            )}
          </div>
        </div>

        {storageUsage && (
          <div className="space-y-2 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.75rem] font-medium leading-[1.35]">
              <div className="flex flex-wrap items-center gap-4 text-[#5B5F68] dark:text-[#C5C8CE] tabular-nums">
                <span>
                  Originals: <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{formatBytes(storageUsage.originals_bytes)}</strong>
                </span>
                <span>
                  Previews: <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{formatBytes(storageUsage.previews_bytes)}</strong>
                </span>
                {storageUsage.reserved_bytes > 0 && (
                  <span>
                    In-Flight Reserved: <strong className="font-semibold">{formatBytes(storageUsage.reserved_bytes)}</strong>
                  </span>
                )}
                <span>
                  Stored Files: <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{storageUsage.file_count}</strong>
                </span>
              </div>
              <div className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                {formatBytes(storageUsage.total_bytes + storageUsage.reserved_bytes)} / {formatBytes(storageUsage.quota_bytes)} ({quotaPct}%)
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
              <div
                className={`h-full transition-all ${quotaPct >= 90 ? 'bg-red-500' : 'bg-[#315BDB]'}`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* Drag & Drop Upload Zone */}
      {canManage && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center studio-transition ${
            isDragging
              ? 'border-[#315BDB] bg-[#DCE5F8]/45 dark:bg-[#315BDB]/15'
              : 'border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#1E2025]/70'
          }`}
        >
          <UploadCloud className="w-8 h-8 mx-auto text-[#315BDB] dark:text-[#7D9CF4]" />
          <p className="mt-3 text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            Drag and drop original creative deliverables here
          </p>
          <p className="mt-1 text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] max-w-xl mx-auto">
            Bit-exact SHA-256 verification before and after upload. Files over 6 MB automatically use 6 MB TUS resumable chunks directly to private Supabase Storage (<code className="font-mono">creovio-files</code>).
          </p>
          <Button
            variant="outline"
            disabled={!storageConfigured}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4"
          >
            Browse Files
          </Button>
        </div>
      )}

      {/* Live Upload Queue Panel */}
      {queue.length > 0 && (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <div className="flex items-center justify-between">
            <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
              Upload Queue ({queue.length})
            </h3>
            <button
              type="button"
              onClick={() =>
                setQueue((prev) =>
                  prev.filter((i) => !['completed', 'cancelled', 'failed'].includes(i.status))
                )
              }
              className="text-[0.8125rem] font-medium text-[#727680] dark:text-[#9397A1] hover:underline whitespace-nowrap"
            >
              Clear Finished
            </button>
          </div>

          <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
            {queue.map((item) => {
              const progressPct =
                item.status === 'hashing' ? item.hashProgress : item.uploadProgress;
              return (
                <div key={item.localId} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[0.8125rem] font-semibold leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] truncate">
                        {item.file.name}
                        {item.targetFileIdForVersion && ' (New Version)'}
                        {item.resumedFromSession && ' · Resumed'}
                      </div>
                      <div className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1] flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{formatBytes(item.totalBytes)}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{item.uploadMode === 'tus_resumable' ? 'TUS Resumable (6 MB chunks)' : 'Signed Upload (<= 6 MB)'}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span
                          className={
                            item.status === 'failed'
                              ? 'text-[#9A4229] dark:text-[#F5B5A2] font-medium'
                              : item.status === 'completed'
                              ? 'text-[#345040] dark:text-[#CBE0D3] font-medium'
                              : ''
                          }
                        >
                          {getUploadStatusLabel(item)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.status === 'uploading' && item.uploadMode === 'tus_resumable' && (
                        <button
                          type="button"
                          onClick={() => handlePauseUpload(item)}
                          className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10"
                          aria-label="Pause upload"
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {item.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => handleResumeUpload(item)}
                          className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10"
                          aria-label="Resume upload"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {item.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => handleResumeUpload(item)}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 px-2.5 py-1 text-[0.75rem] font-medium leading-[1.35] hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                      {['preparing', 'hashing', 'uploading', 'paused', 'failed'].includes(item.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelUpload(item)}
                          className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          aria-label="Cancel upload"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {['hashing', 'uploading', 'paused', 'processing', 'verifying', 'completed'].includes(item.status) && (
                    <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          item.status === 'completed'
                            ? 'bg-[#657F70]'
                            : item.status === 'paused'
                            ? 'bg-[#D77B60]'
                            : 'bg-[#315BDB]'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}

                  {item.errorMessage && (
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-red-700 dark:text-red-300">
                      {item.errorMessage}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* New Folder Form */}
      {newFolderOpen && canManage && (
        <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name (e.g. Selects, RAW Masters, Print Ready)"
            className="flex-1 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <Button
              disabled={busyAction || !newFolderName.trim()}
              onClick={handleCreateFolder}
            >
              Create Folder
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setNewFolderOpen(false);
                setNewFolderName('');
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Toolbar: Breadcrumbs, Search, Filter, Sort, View Toggle */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex flex-wrap items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25]" aria-label="Folder breadcrumbs">
            <button
              type="button"
              onClick={() => setCurrentFolderId(null)}
              className={`font-semibold hover:underline whitespace-nowrap ${
                currentFolderId === null
                  ? 'text-[#315BDB] dark:text-[#7D9CF4]'
                  : 'text-[#727680] dark:text-[#9397A1]'
              }`}
            >
              Project Root
            </button>
            {folderBreadcrumbs.map((crumb) => (
              <span key={crumb.id} className="inline-flex items-center gap-1.5">
                <ChevronRight className="w-3.5 h-3.5 text-[#727680] dark:text-[#9397A1]" />
                <button
                  type="button"
                  onClick={() => setCurrentFolderId(crumb.id)}
                  className={`font-semibold hover:underline whitespace-nowrap ${
                    currentFolderId === crumb.id
                      ? 'text-[#315BDB] dark:text-[#7D9CF4]'
                      : 'text-[#727680] dark:text-[#9397A1]'
                  }`}
                >
                  {crumb.folder_name}
                </button>
              </span>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE] cursor-pointer">
              <input
                type="checkbox"
                checked={latestOnly}
                onChange={(e) => setLatestOnly(e.target.checked)}
                className="rounded border-[#E7E5DF] accent-[#315BDB]"
              />
              <span>Latest versions only</span>
            </label>

            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-1.5 rounded-[8px] border studio-transition ${
                viewMode === 'list'
                  ? 'border-[#315BDB] bg-[#315BDB] text-white'
                  : 'border-[#E7E5DF] dark:border-white/15 text-[#5B5F68] dark:text-[#C5C8CE]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-[8px] border studio-transition ${
                viewMode === 'grid'
                  ? 'border-[#315BDB] bg-[#315BDB] text-white'
                  : 'border-[#E7E5DF] dark:border-white/15 text-[#5B5F68] dark:text-[#C5C8CE]'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#727680] dark:text-[#9397A1]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search deliverables by filename or extension..."
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] pl-9 pr-3 py-2 text-[0.875rem] font-normal leading-[1.4] focus:border-[#315BDB] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | CreativeFileCategory)}
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:border-[#315BDB] focus:outline-none"
            >
              {CATEGORY_FILTERS.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium leading-[1.25] focus:border-[#315BDB] focus:outline-none"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="largest">Sort: Largest First</option>
              <option value="type">Sort: File Type</option>
            </select>
          </div>
        </div>

        {proofingSummary && proofingSummary.totalSelectedCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E7E5DF]/70 dark:border-white/10">
            <button
              type="button"
              onClick={() => setSelectsOnly((prev) => !prev)}
              aria-pressed={selectsOnly}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border text-[0.8125rem] font-semibold tabular-nums studio-transition ${
                selectsOnly
                  ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                  : 'border-[#E7E5DF] dark:border-white/15 text-[#24262B] dark:text-[#F6F3ED] hover:border-[#C94A5A]/50'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${selectsOnly ? 'fill-current' : 'text-[#C94A5A]'}`} />
              <span>Client Selects Only ({proofingSummary.totalSelectedCount})</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = proofingSummary.selectedFiles.map((f) => f.filename).join(', ');
                  try {
                    await navigator.clipboard.writeText(text);
                    setInfoMsg(`Copied ${proofingSummary.selectedFiles.length} shortlisted filenames.`);
                  } catch {
                    setErrorMsg('Clipboard access denied. Export CSV instead.');
                  }
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#E7E5DF] dark:border-white/15 text-[0.75rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Filenames</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const rows = proofingSummary.selectedFiles.flatMap((file) =>
                    file.sessions.map((s) => ({
                      filename: file.filename,
                      clientLabel:
                        s.clientLabel || (s.shareSource === 'guest_token' ? 'Guest Link' : 'Public Link'),
                      status: s.status === 'submitted' ? 'Submitted' : 'In Progress',
                      shareSource: s.shareSource === 'guest_token' ? 'Guest Link' : 'Share Link',
                      note: s.note || '',
                      selectedAt: s.selectedAt,
                    }))
                  );
                  downloadProofingCsv(projectTitle, rows);
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#E7E5DF] dark:border-white/15 text-[0.75rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await downloadCreatorProofingZip(accessToken, projectId);
                  if (!res.ok) setErrorMsg(res.error || 'Could not download selects ZIP.');
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#24262B] dark:bg-[#315BDB] text-white text-[0.75rem] font-semibold hover:opacity-90"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>Selects ZIP</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subfolders Grid */}
      {!searchQuery.trim() && childFolders.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {childFolders.map((folder) => (
            <div
              key={folder.id}
              className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3.5 flex items-center justify-between gap-2"
            >
              {renamingFolderId === folder.id ? (
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="text"
                    value={renameFolderInput}
                    onChange={(e) => setRenameFolderInput(e.target.value)}
                    className="flex-1 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRenameFolder(folder.id)}
                    className="p-1.5 rounded-[8px] bg-[#315BDB] text-white hover:bg-[#274BB8]"
                    aria-label="Save folder name"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingFolderId(null)}
                    className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15"
                    aria-label="Cancel rename"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(folder.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <Folder className="w-4 h-4 shrink-0 text-[#315BDB] dark:text-[#7D9CF4]" />
                    <span className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] truncate">{folder.folder_name}</span>
                  </button>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingFolderId(folder.id);
                          setRenameFolderInput(folder.folder_name);
                        }}
                        className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
                        aria-label={`Rename ${folder.folder_name}`}
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#727680] dark:text-[#9397A1]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFolderDeleteTarget(folder)}
                        className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400"
                        aria-label={`Delete ${folder.folder_name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Files List / Grid */}
      {loading ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center text-[0.9375rem] font-normal leading-[1.6] text-[#727680] dark:text-[#9397A1]">
          Loading project deliverables...
        </div>
      ) : visibleFiles.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center space-y-2 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            No deliverables in this view yet
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1]">
            Upload original photography, cinema reels, brand vectors, print PSDs, or web source archives. Every binary is verified with SHA-256 and never altered.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleFiles.map((file) => (
            <div
              key={file.id}
              className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-[#DCE5F8]/60 dark:bg-[#315BDB]/20 border border-[#B8CAEE]/60 dark:border-[#315BDB]/30 flex items-center justify-center text-[#315BDB] dark:text-[#7D9CF4] shrink-0">
                    <FileCategoryIcon category={file.file_category} />
                  </div>
                  <div className="flex items-center gap-1.5 text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                    <span>{file.file_extension}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>V{file.version_number}</span>
                    {file.checksum_verified && (
                      <ShieldCheck
                        className="w-3.5 h-3.5 text-[#345040] dark:text-[#CBE0D3]"
                        aria-label="SHA-256 verified"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[0.9375rem] font-semibold leading-[1.4] text-[#24262B] dark:text-[#F6F3ED] truncate" title={file.display_name || file.original_filename}>
                    {file.display_name || file.original_filename}
                  </div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] truncate">
                    Original: {file.original_filename}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                  <span>{formatBytes(file.file_size_bytes)}</span>
                  <span>{getCategoryBadgeLabel(file.file_category)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleOpenPreview(file)}
                    className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                    title="Safe Preview"
                    aria-label={`Preview ${file.original_filename}`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadOriginal(file)}
                    className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                    title="Download Original"
                    aria-label={`Download ${file.original_filename}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenDetails(file)}
                    className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                    title="Details & Versions"
                    aria-label={`Inspect details of ${file.original_filename}`}
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>
                </div>

                {canManage && (
                  <button
                    type="button"
                    onClick={() => setFileDeleteTarget(file)}
                    className="p-1.5 rounded-[8px] border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    title="Delete Deliverable"
                    aria-label={`Delete ${file.original_filename}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-x-auto shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                <th className="py-3 px-4 font-semibold">Deliverable</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Version</th>
                <th className="py-3 px-4 font-semibold">Size</th>
                <th className="py-3 px-4 font-semibold">SHA-256</th>
                <th className="py-3 px-4 font-semibold">Uploaded</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10 text-[0.8125rem] font-normal leading-[1.5]">
              {visibleFiles.map((file) => (
                <tr key={file.id} className="hover:bg-[#F6F3ED]/60 dark:hover:bg-white/[0.02]">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <FileCategoryIcon
                        category={file.file_category}
                        className="w-4 h-4 shrink-0 text-[#315BDB] dark:text-[#7D9CF4]"
                      />
                      <div className="min-w-0 max-w-[240px]">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(file)}
                          className="font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:text-[#315BDB] hover:underline truncate block text-left"
                        >
                          {file.display_name || file.original_filename}
                        </button>
                        <div className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] truncate">
                          {file.original_filename}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[0.75rem] font-medium leading-[1.35]">
                    {file.file_extension}
                  </td>
                  <td className="py-3 px-4 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                    V{file.version_number}
                    {file.is_latest_version ? ' (Latest)' : ''}
                  </td>
                  <td className="py-3 px-4 tabular-nums">{formatBytes(file.file_size_bytes)}</td>
                  <td className="py-3 px-4 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      {file.checksum_verified && (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#345040] dark:text-[#CBE0D3]" />
                      )}
                      <code className="font-mono">{file.sha256_checksum.slice(0, 10)}…</code>
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                    {formatRelativeTime(file.created_at)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(file)}
                        className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                        title="Preview"
                        aria-label={`Preview ${file.original_filename}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadOriginal(file)}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 px-2.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#F6F3ED] dark:hover:bg-white/10 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Original</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenDetails(file)}
                        className="p-1.5 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-white/10"
                        title="Details & Versions"
                        aria-label={`Details for ${file.original_filename}`}
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => setFileDeleteTarget(file)}
                          className="p-1.5 rounded-[8px] border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          title="Delete"
                          aria-label={`Delete ${file.original_filename}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* File Details, Integrity & Version History Drawer */}
      {(detailData || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70"
          role="dialog"
          aria-modal="true"
          aria-label="Deliverable details and version history"
        >
          <div className="w-full max-w-lg h-full bg-[#F6F3ED] dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] border-l border-[#E7E5DF] dark:border-white/10 overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#E7E5DF] dark:border-white/10 pb-4">
              <h3 className="text-[1rem] font-semibold leading-[1.35]">Deliverable Inspector</h3>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="p-1.5 rounded-[8px] hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !detailData ? (
              <div className="py-12 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1]">
                Loading deliverable metadata &amp; version lineage...
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] p-4 space-y-2">
                    <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35]">
                      <span className="text-[#727680] dark:text-[#9397A1]">Immutable Original Filename</span>
                      <span className="font-semibold tabular-nums">V{detailData.file.version_number}</span>
                    </div>
                    <div className="text-[0.9375rem] font-semibold leading-[1.4] break-all">
                      {detailData.file.original_filename}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                      <div>
                        <span className="text-[#727680] dark:text-[#9397A1]">Exact Size:</span>{' '}
                        <strong className="font-semibold">{detailData.file.file_size_bytes.toLocaleString()} B</strong> ({formatBytes(detailData.file.file_size_bytes)})
                      </div>
                      <div>
                        <span className="text-[#727680] dark:text-[#9397A1]">MIME:</span>{' '}
                        <strong className="font-semibold">{detailData.file.mime_type}</strong>
                      </div>
                      <div>
                        <span className="text-[#727680] dark:text-[#9397A1]">Downloads Logged:</span>{' '}
                        <strong className="font-semibold">{detailData.downloadCount}</strong>
                      </div>
                      <div>
                        <span className="text-[#727680] dark:text-[#9397A1]">Uploaded:</span>{' '}
                        <strong className="font-semibold">{formatDateShort(detailData.file.created_at)}</strong>
                      </div>
                    </div>
                  </div>

                  {/* SHA-256 Zero-Loss Verification */}
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[0.875rem] font-semibold leading-[1.35] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#345040] dark:text-[#CBE0D3]" />
                        <span>SHA-256 Original Checksum</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopySha(detailData.file.sha256_checksum)}
                        className="inline-flex items-center gap-1 text-[0.75rem] font-medium leading-[1.35] hover:underline whitespace-nowrap"
                      >
                        {copiedSha ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedSha ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <code className="block font-mono text-[0.75rem] leading-[1.4] break-all rounded bg-[#F6F3ED] dark:bg-[#1E2025] p-2.5 border border-[#E7E5DF] dark:border-white/10">
                      {detailData.file.sha256_checksum}
                    </code>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                        {detailData.file.checksum_verified_at
                          ? `Last verified ${formatRelativeTime(detailData.file.checksum_verified_at)}`
                          : 'Verified at completion'}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={verifyingIntegrity || !storageConfigured}
                        onClick={handleVerifyIntegrity}
                        icon={<RefreshCw className={`w-3 h-3 ${verifyingIntegrity ? 'animate-spin' : ''}`} />}
                      >
                        {verifyingIntegrity ? 'Streaming Storage...' : 'Verify Live Storage Integrity'}
                      </Button>
                    </div>

                    {integrityCheckResult && (
                      <div
                        className={`rounded-lg p-3 text-[0.8125rem] font-normal leading-[1.5] tabular-nums border ${
                          integrityCheckResult.verified
                            ? 'border-[#657F70]/35 bg-[#657F70]/12 dark:bg-[#657F70]/25 text-[#345040] dark:text-[#CBE0D3]'
                            : 'border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 text-[#7F301B] dark:text-[#FAD2C5]'
                        }`}
                      >
                        {integrityCheckResult.verified
                          ? `Verified bit-exact match across ${integrityCheckResult.actualBytes.toLocaleString()} bytes streamed directly from Supabase Storage (creovio-files).`
                          : `Checksum mismatch! Expected ${integrityCheckResult.expectedSha256}, Storage computed ${integrityCheckResult.actualSha256}.`}
                      </div>
                    )}
                  </div>

                  {/* Display Metadata Form */}
                  {canManage && (
                    <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] p-4 space-y-3">
                      <div className="text-[0.875rem] font-semibold leading-[1.35]">Display Metadata (Non-Destructive)</div>
                      <div className="space-y-1">
                        <label htmlFor="file-edit-display" className="block text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                          Display Title
                        </label>
                        <input
                          id="file-edit-display"
                          type="text"
                          value={editDisplayName}
                          onChange={(e) => setEditDisplayName(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="file-edit-folder" className="block text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                          Folder Location
                        </label>
                        <select
                          id="file-edit-folder"
                          value={editFolderId}
                          onChange={(e) => setEditFolderId(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                        >
                          <option value="">Project Root</option>
                          {folders.map((folder) => (
                            <option key={folder.id} value={folder.id}>
                              {folder.folder_name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="file-edit-desc" className="block text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                          Notes / Deliverable Description
                        </label>
                        <textarea
                          id="file-edit-desc"
                          rows={2}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] font-normal leading-[1.6] focus:border-[#315BDB] focus:outline-none"
                        />
                      </div>
                      <Button
                        disabled={savingMeta || !editDisplayName.trim()}
                        onClick={handleSaveMetadata}
                      >
                        {savingMeta ? 'Saving...' : 'Save Metadata'}
                      </Button>
                    </div>
                  )}

                  {/* Version History & Upload New Version */}
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[0.875rem] font-semibold leading-[1.35] tabular-nums">
                        Version History ({detailData.versions.length})
                      </span>
                      {canManage && (
                        <Button
                          size="sm"
                          disabled={!storageConfigured}
                          onClick={() => {
                            versionTargetFileIdRef.current = detailData.file.id;
                            versionInputRef.current?.click();
                          }}
                          icon={<ArrowUpCircle className="w-3.5 h-3.5" />}
                        >
                          Upload New Version
                        </Button>
                      )}
                    </div>

                    <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                      {detailData.versions.map((ver) => (
                        <div key={ver.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[0.8125rem] font-semibold leading-[1.5] tabular-nums">
                              V{ver.version_number}
                              {ver.is_latest_version ? ' · Latest' : ''}
                            </div>
                            <div className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1] truncate">
                              {formatBytes(ver.file_size_bytes)} &middot; {formatDateShort(ver.created_at)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDownloadOriginal(ver)}
                            className="inline-flex items-center gap-1 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 px-2.5 py-1 text-[0.75rem] font-medium leading-[1.35] hover:bg-[#F6F3ED] dark:hover:bg-white/10 shrink-0 whitespace-nowrap"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download V{ver.version_number}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Safe Preview Modal */}
      {previewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Safe Deliverable Preview"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E7E5DF] dark:border-white/10">
              <div className="min-w-0">
                <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                  {previewTarget.display_name || previewTarget.original_filename}
                </div>
                <div className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                  {previewTarget.original_filename} &middot; {formatBytes(previewTarget.file_size_bytes)} &middot; Read-only preview
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={() => handleDownloadOriginal(previewTarget)}
                  icon={<Download className="w-3.5 h-3.5" />}
                >
                  Download Original
                </Button>
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="p-1.5 rounded-[8px] hover:bg-black/5 dark:hover:bg-white/10"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 min-h-[320px] max-h-[75vh] flex items-center justify-center bg-[#24262B]/5 dark:bg-[#16181C]">
              {previewLoading ? (
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1]">
                  Requesting short-lived signed preview URL...
                </div>
              ) : previewState?.previewable && previewState.url ? (
                previewState.mimeType?.startsWith('video/') ? (
                  <video
                    src={previewState.url}
                    controls
                    className="max-h-[68vh] max-w-full rounded-lg"
                  />
                ) : previewState.mimeType === 'application/pdf' ? (
                  <iframe
                    src={previewState.url}
                    title={previewTarget.original_filename}
                    className="w-full h-[68vh] rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-white"
                  />
                ) : (
                  <img
                    src={previewState.url}
                    alt={previewTarget.original_filename}
                    referrerPolicy="no-referrer"
                    className="max-h-[68vh] max-w-full object-contain rounded-lg"
                  />
                )
              ) : (
                <div className="max-w-md text-center space-y-3 p-6">
                  <FileCategoryIcon
                    category={previewTarget.file_category}
                    className="w-10 h-10 mx-auto text-[#315BDB] dark:text-[#7D9CF4]"
                  />
                  <p className="text-[1rem] font-semibold leading-[1.35]">Inline Preview Unavailable</p>
                  <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] leading-[1.5]">
                    {previewState?.reason ||
                      'This format is stored safely in Supabase Storage (creovio-files) as an unmodified original deliverable.'}
                  </p>
                  <Button
                    onClick={() => handleDownloadOriginal(previewTarget)}
                    icon={<Download className="w-3.5 h-3.5" />}
                  >
                    Download Original File
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete File Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(fileDeleteTarget)}
        title="Delete Deliverable"
        description={`Permanently delete "${fileDeleteTarget?.original_filename}" (V${fileDeleteTarget?.version_number}) from Supabase Storage and reclaim workspace storage quota?`}
        confirmLabel="Delete Permanently"
        destructive
        busy={busyAction}
        onConfirm={handleConfirmDeleteFile}
        onCancel={() => setFileDeleteTarget(null)}
      />

      {/* Delete Folder Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(folderDeleteTarget)}
        title="Delete Folder"
        description={`Delete folder "${folderDeleteTarget?.folder_name}"? Any deliverables inside will be moved safely back to the Project Root without deleting original files.`}
        confirmLabel="Delete Folder"
        destructive
        busy={busyAction}
        onConfirm={handleDeleteFolder}
        onCancel={() => setFolderDeleteTarget(null)}
      />
    </div>
  );
}
