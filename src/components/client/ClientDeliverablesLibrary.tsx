import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  Eye,
  Grid,
  Heart,
  History,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from '../../types/clientPortal';
import type { DownloadRecordItem } from '../../types/delivery';
import type { ClientProofingController } from '../../hooks/useClientProofing';
import { NotificationBanner } from '../ui';
import { formatDateShort, formatRelativeTime } from '../workspace/helpers';
import {
  AdaptiveDeliverableVisual,
  ClientDeliverableFannedDeck,
  ClientDeliverablePerspectiveStack,
  DeliverablesOverviewHeader,
  formatDeliverableBytes,
  getDeliverableEffectiveStatus,
} from './DeliverablesTemplateDecks';

interface ClientDeliverablesLibraryProps {
  deliverables: ClientDeliverableItem[];
  deliverySummary?: ClientProjectDeliverySummary;
  downloadHistory?: DownloadRecordItem[];
  onDownloadOriginal: (
    file: ClientDeliverableItem
  ) => Promise<{ url?: string; originalFilename?: string; error?: string }>;
  onDownloadZip?: (fileIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  onPreviewFile?: (
    file: ClientDeliverableItem
  ) => Promise<{
    previewable: boolean;
    url?: string;
    mimeType?: string;
    reason?: string;
    error?: string;
  }>;
  onTrackPreview?: (file: ClientDeliverableItem) => void;
  proofing?: ClientProofingController;
}

type CategoryFilter = 'all' | 'favorites' | 'image' | 'video' | 'other' | 'unlocked';
type ViewPatternMode = 'deck' | 'stack' | 'grid' | 'list';

function triggerSignedDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function ClientDeliverablesLibrary({
  deliverables,
  deliverySummary,
  downloadHistory = [],
  onDownloadOriginal,
  onDownloadZip,
  onPreviewFile,
  onTrackPreview,
  proofing,
}: ClientDeliverablesLibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [viewMode, setViewMode] = useState<ViewPatternMode>(
    deliverables.length >= 2 ? 'deck' : 'grid'
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitNameInput, setSubmitNameInput] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    file: ClientDeliverableItem;
    url: string;
    mimeType: string;
  } | null>(null);

  const favoriteIds = useMemo(
    () => new Set(Object.keys(proofing?.selectedMap ?? {})),
    [proofing?.selectedMap]
  );

  useEffect(() => {
    if (!previewModal) {
      setNoteDraft('');
      setNoteSavedMsg(null);
      return;
    }
    setNoteDraft(proofing?.selectedMap[previewModal.file.id]?.note ?? '');
    setNoteSavedMsg(null);
  }, [previewModal?.file.id]);

  const filtered = useMemo(
    () =>
      deliverables.filter((item) => {
        const matchesSearch =
          !searchQuery.trim() ||
          item.display_name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          item.original_filename.toLowerCase().includes(searchQuery.trim().toLowerCase());
        if (!matchesSearch) return false;

        if (categoryFilter === 'favorites') return favoriteIds.has(item.id);
        if (categoryFilter === 'image') return item.mime_type.startsWith('image/');
        if (categoryFilter === 'video') return item.mime_type.startsWith('video/');
        if (categoryFilter === 'unlocked') return getDeliverableEffectiveStatus(item).canDownload;
        if (categoryFilter === 'other') {
          return !item.mime_type.startsWith('image/') && !item.mime_type.startsWith('video/');
        }
        return true;
      }),
    [categoryFilter, deliverables, favoriteIds, searchQuery]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [categoryFilter, searchQuery, deliverables.length]);

  const authorizedItems = useMemo(
    () => deliverables.filter((item) => getDeliverableEffectiveStatus(item).canDownload),
    [deliverables]
  );

  const selectedAuthorizedFiles = useMemo(
    () => authorizedItems.filter((item) => selectedIds.includes(item.id)),
    [authorizedItems, selectedIds]
  );

  const selectedTotalBytes = useMemo(
    () => selectedAuthorizedFiles.reduce((acc, f) => acc + f.file_size_bytes, 0),
    [selectedAuthorizedFiles]
  );

  const zipEnabled = deliverySummary?.zipDownloadEnabled !== false && Boolean(onDownloadZip);

  const toggleSelection = (fileId: string) => {
    setSelectedIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const handleSelectAllAuthorized = () => {
    if (selectedAuthorizedFiles.length === authorizedItems.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(authorizedItems.map((f) => f.id));
    }
  };

  const handleBulkZip = async () => {
    if (!onDownloadZip || !zipEnabled) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const targetIds =
      selectedAuthorizedFiles.length > 0
        ? selectedAuthorizedFiles.map((f) => f.id)
        : authorizedItems.map((f) => f.id);

    if (targetIds.length === 0) {
      setErrorMsg('No authorized deliverables are unlocked for ZIP download yet.');
      return;
    }

    const excludedLockedCount = deliverables.length - authorizedItems.length;
    setZipBusy(true);
    try {
      const res = await onDownloadZip(targetIds);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not generate ZIP archive.');
        return;
      }
      setInfoMsg(
        excludedLockedCount > 0 && selectedAuthorizedFiles.length === 0
          ? `Downloaded ${targetIds.length} authorized deliverables as ZIP (${excludedLockedCount} locked files excluded).`
          : `Downloaded ${targetIds.length} original deliverable${targetIds.length === 1 ? '' : 's'} as ZIP.`
      );
    } finally {
      setZipBusy(false);
    }
  };

  const handleOpenPreview = async (file: ClientDeliverableItem) => {
    setErrorMsg(null);
    if (file.preview_url) {
      setPreviewModal({ file, url: file.preview_url, mimeType: file.mime_type });
      onTrackPreview?.(file);
      return;
    }
    if (!onPreviewFile) {
      setErrorMsg('Inline preview is unavailable for this file format.');
      return;
    }
    setBusyFileId(file.id);
    try {
      const res = await onPreviewFile(file);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (!res.previewable || !res.url) {
        setErrorMsg(res.reason || 'Preview unavailable for this file type.');
        return;
      }
      setPreviewModal({
        file,
        url: res.url,
        mimeType: res.mimeType || file.mime_type,
      });
      onTrackPreview?.(file);
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDownload = async (file: ClientDeliverableItem) => {
    const status = getDeliverableEffectiveStatus(file);
    if (!status.canDownload) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusyFileId(file.id);
    try {
      const res = await onDownloadOriginal(file);
      if (res.error || !res.url) {
        setErrorMsg(res.error || 'Could not generate authorized original download link.');
        return;
      }
      triggerSignedDownload(res.url, res.originalFilename || file.original_filename);
    } finally {
      setBusyFileId(null);
    }
  };

  const counts = useMemo(() => {
    const image = deliverables.filter((d) => d.mime_type.startsWith('image/')).length;
    const video = deliverables.filter((d) => d.mime_type.startsWith('video/')).length;
    const other = deliverables.length - image - video;
    return { image, video, other, unlocked: authorizedItems.length };
  }, [authorizedItems.length, deliverables]);

  return (
    <div className="space-y-8">
      {/* Patterns 1, 2 & 3: Atmospheric Overview Header, Overlapping Frosted Bar, 4-Col Strip & Bento */}
      {deliverables.length > 0 && (
        <DeliverablesOverviewHeader
          deliverables={deliverables}
          authorizedCount={authorizedItems.length}
          deliverySummary={deliverySummary}
          zipEnabled={zipEnabled}
          zipBusy={zipBusy}
          selectedCount={selectedAuthorizedFiles.length}
          selectedTotalBytes={selectedTotalBytes}
          onTriggerBulkZip={onDownloadZip ? () => void handleBulkZip() : undefined}
          onPreviewFirst={(file) => void handleOpenPreview(file)}
        />
      )}

      {/* Client Favorites & Proofing Summary Bar */}
      {proofing && proofing.enabled && deliverables.length > 0 && (
        <section
          aria-label="Client favorites selection"
          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
              <Heart className="w-4 h-4 text-[#C94A5A] shrink-0 fill-current" />
              <span>
                {proofing.maxSelects
                  ? `${proofing.selectedCount} of ${proofing.maxSelects} selected`
                  : `${proofing.selectedCount} selected`}
              </span>
              {proofing.status === 'submitted' && (
                <>
                  <span aria-hidden="true" className="text-[#9397A1]">
                    &middot;
                  </span>
                  <span className="text-[#345040] dark:text-[#CBE0D3]">
                    Submitted{proofing.submittedAt ? ` ${formatRelativeTime(proofing.submittedAt)}` : ''}
                  </span>
                </>
              )}
              {proofing.status === 'submitted' && proofing.clientLabel && (
                <>
                  <span aria-hidden="true" className="text-[#9397A1]">
                    &middot;
                  </span>
                  <span className="font-normal text-[#5B5F68] dark:text-[#C5C8CE] truncate">
                    {proofing.clientLabel}
                  </span>
                </>
              )}
            </div>
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
              {proofing.status === 'submitted'
                ? 'Your shortlist is locked and shared with the studio. Ask them to reopen it if you need changes.'
                : proofing.allowNotes
                  ? 'Tap the heart on any deliverable to shortlist favorites. Open a preview to add optional retouching notes.'
                  : 'Tap the heart on your favorite deliverables, then submit your shortlist to the studio.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Filter by selection status"
              className="inline-flex items-center p-1 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C]"
            >
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[34px] px-3 rounded-lg text-[0.75rem] font-semibold tabular-nums studio-transition ${
                  categoryFilter !== 'favorites'
                    ? 'bg-white dark:bg-[#2A2D34] text-[#24262B] dark:text-white shadow-xs'
                    : 'text-[#5B5F68] dark:text-[#9397A1]'
                }`}
              >
                All ({deliverables.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('favorites')}
                className={`min-h-[34px] px-3 rounded-lg text-[0.75rem] font-semibold tabular-nums studio-transition ${
                  categoryFilter === 'favorites'
                    ? 'bg-white dark:bg-[#2A2D34] text-[#C94A5A]'
                    : 'text-[#5B5F68] dark:text-[#9397A1]'
                }`}
              >
                Selected ({proofing.selectedCount})
              </button>
            </div>

            {proofing.status !== 'submitted' && (
              <button
                type="button"
                disabled={proofing.selectedCount === 0 || proofing.submitting}
                onClick={() => {
                  setSubmitError(null);
                  setSubmitNameInput(proofing.clientLabel ?? '');
                  setSubmitModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-[#315BDB] hover:bg-[#274BB8] text-white px-4 py-2 text-[0.8125rem] font-semibold whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed studio-transition focus-visible:outline-2 focus-visible:outline-[#315BDB]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{proofing.submitting ? 'Submitting...' : 'Submit Selection'}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Pattern 4 (My Visual Diary): Centered Header + Horizontal Category Filter Row + View Switcher */}
      <div className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${deliverables.length})` },
              ...(proofing?.enabled
                ? [{ id: 'favorites', label: `Favorites (${proofing.selectedCount})` }]
                : []),
              { id: 'image', label: `Images (${counts.image})` },
              { id: 'video', label: `Video (${counts.video})` },
              { id: 'other', label: `Docs & Source (${counts.other})` },
              { id: 'unlocked', label: `Unlocked (${counts.unlocked})` },
            ].map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id as CategoryFilter)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-full text-[0.8125rem] font-medium tabular-nums whitespace-nowrap studio-transition ${
                    active
                      ? 'bg-[#315BDB] text-white shadow-sm'
                      : 'border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#5B5F68] dark:text-[#C5C8CE] hover:border-[#315BDB]/50 hover:text-[#24262B] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            {onDownloadZip && authorizedItems.length > 0 && zipEnabled && (
              <button
                type="button"
                onClick={handleSelectAllAuthorized}
                className="min-h-[38px] px-4 py-1.5 rounded-full border border-[#24262B]/25 dark:border-white/25 text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB] hover:text-[#315BDB] whitespace-nowrap studio-transition tabular-nums"
              >
                {selectedAuthorizedFiles.length === authorizedItems.length
                  ? 'Clear Selection'
                  : `Select All Unlocked (${authorizedItems.length})`}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-[#727680] dark:text-[#9397A1] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search filenames..."
                aria-label="Filter deliverables"
                className="w-full rounded-full border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] pl-9 pr-3 py-2 text-[0.8125rem] text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] focus:outline-none studio-transition"
              />
            </div>

            {/* Template Layout Pattern Switcher */}
            <div
              role="group"
              aria-label="Deliverables layout view"
              className="inline-flex items-center p-1 rounded-full bg-white dark:bg-[#1E2025] border border-[#E7E5DF] dark:border-white/10"
            >
              {[
                { id: 'deck', label: 'Deck', icon: LayoutGrid },
                { id: 'stack', label: 'Stack', icon: Layers },
                { id: 'grid', label: 'Grid', icon: Grid },
                { id: 'list', label: 'List', icon: List },
              ].map((mode) => {
                const Icon = mode.icon;
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id as ViewPatternMode)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[0.75rem] font-semibold whitespace-nowrap studio-transition ${
                      active
                        ? 'bg-[#24262B] dark:bg-[#315BDB] text-white'
                        : 'text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {proofing?.error && (
        <NotificationBanner
          tone="error"
          message={proofing.error}
          onDismiss={proofing.onDismissError}
        />
      )}

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* Deliverables Display Stage */}
      {filtered.length === 0 ? (
        <div className="creovio-glass rounded-2xl p-12 text-center space-y-2">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            {categoryFilter === 'favorites'
              ? 'No favorites selected yet'
              : 'No deliverables available'}
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] max-w-md mx-auto">
            {categoryFilter === 'favorites'
              ? 'Tap the heart button on any deliverable to add it to your shortlist.'
              : deliverables.length === 0
                ? 'The studio has not shared files for this project yet.'
                : 'No deliverables matched your current search or filter.'}
          </p>
          {categoryFilter === 'favorites' && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className="min-h-[40px] px-4 rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB] studio-transition"
              >
                Show All Deliverables
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'deck' ? (
        <ClientDeliverableFannedDeck
          files={filtered}
          activeIndex={activeIndex}
          onChangeIndex={setActiveIndex}
          busyFileId={busyFileId}
          zipEnabled={zipEnabled}
          selectedIds={selectedIds}
          onToggleSelect={onDownloadZip ? toggleSelection : undefined}
          favoriteIds={proofing?.enabled ? favoriteIds : undefined}
          favoriteBusyFileId={proofing?.busyFileId}
          favoriteDisabled={proofing?.status === 'submitted'}
          onToggleFavorite={proofing?.enabled ? (id) => void proofing.onToggleFavorite(id) : undefined}
          onPreview={(file) => void handleOpenPreview(file)}
          onDownload={(file) => void handleDownload(file)}
        />
      ) : viewMode === 'stack' ? (
        <ClientDeliverablePerspectiveStack
          files={filtered}
          activeIndex={activeIndex}
          onChangeIndex={setActiveIndex}
          busyFileId={busyFileId}
          favoriteIds={proofing?.enabled ? favoriteIds : undefined}
          favoriteBusyFileId={proofing?.busyFileId}
          favoriteDisabled={proofing?.status === 'submitted'}
          onToggleFavorite={proofing?.enabled ? (id) => void proofing.onToggleFavorite(id) : undefined}
          onPreview={(file) => void handleOpenPreview(file)}
          onDownload={(file) => void handleDownload(file)}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((file) => {
            const effective = getDeliverableEffectiveStatus(file);
            const canDownload = effective.canDownload;
            const checked = selectedIds.includes(file.id);
            const canPreview =
              Boolean(file.preview_url) ||
              file.mime_type.startsWith('image/') ||
              file.mime_type.startsWith('video/') ||
              file.mime_type === 'application/pdf';
            const isBusy = busyFileId === file.id;

            return (
              <article
                key={file.id}
                className="creovio-glass rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#315BDB]/45 studio-transition"
              >
                <div>
                  <div className="relative h-48 bg-[#14161A] overflow-hidden">
                    <AdaptiveDeliverableVisual file={file} />
                    {onDownloadZip && (
                      <label
                        className={`absolute top-3 left-3 z-20 w-7 h-7 rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#315BDB] border-[#315BDB] text-white'
                            : 'bg-black/60 border-white/25 text-white hover:bg-black/80'
                        } ${!canDownload || !zipEnabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          aria-label={`Select ${file.display_name} for ZIP download`}
                          disabled={!canDownload || !zipEnabled}
                          checked={canDownload && checked}
                          onChange={() => toggleSelection(file.id)}
                        />
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </label>
                    )}
                    <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
                      {proofing?.enabled && (
                        <button
                          type="button"
                          disabled={
                            proofing.status === 'submitted' || proofing.busyFileId === file.id
                          }
                          aria-pressed={favoriteIds.has(file.id)}
                          aria-label={
                            favoriteIds.has(file.id)
                              ? `Remove ${file.display_name} from favorites`
                              : `Add ${file.display_name} to favorites`
                          }
                          title={favoriteIds.has(file.id) ? 'Favorited' : 'Save to favorites'}
                          onClick={() => void proofing.onToggleFavorite(file.id)}
                          className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center border transition-[transform,opacity,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                            favoriteIds.has(file.id)
                              ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                              : 'bg-black/65 border-white/20 text-white hover:bg-black/85'
                          } ${proofing.status === 'submitted' ? 'opacity-60 cursor-not-allowed' : ''}`}
                        >
                          <Heart
                            className={`w-4 h-4 ${favoriteIds.has(file.id) ? 'fill-current' : ''}`}
                          />
                        </button>
                      )}
                      {canPreview && (
                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(file)}
                          aria-label={`Preview ${file.display_name}`}
                          className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center bg-black/65 border border-white/20 text-white hover:bg-black/85 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] truncate">
                          {file.display_name}
                        </h3>
                        <span className="text-[0.75rem] font-medium tabular-nums text-[#727680] dark:text-[#9397A1] shrink-0">
                          V{file.version_number}
                        </span>
                      </div>
                      <p className="text-[0.8125rem] text-[#727680] dark:text-[#9397A1] truncate mt-0.5">
                        {file.original_filename}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#E7E5DF]/80 dark:border-white/10 tabular-nums">
                      <div>
                        <div className="text-[0.6875rem] text-[#727680] dark:text-[#9397A1]">
                          Format
                        </div>
                        <div className="text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] truncate">
                          {file.file_extension}
                        </div>
                      </div>
                      <div>
                        <div className="text-[0.6875rem] text-[#727680] dark:text-[#9397A1]">
                          Size
                        </div>
                        <div className="text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] truncate">
                          {formatDeliverableBytes(file.file_size_bytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[0.6875rem] text-[#727680] dark:text-[#9397A1]">
                          SHA-256
                        </div>
                        <div
                          title={file.sha256_checksum}
                          className="font-mono text-[0.75rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] truncate"
                        >
                          {file.sha256_checksum.slice(0, 7)}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1.5 text-[0.75rem] font-medium ${
                        canDownload
                          ? 'text-[#345040] dark:text-[#CBE0D3]'
                          : 'text-[#9A4229] dark:text-[#F5B5A2]'
                      }`}
                    >
                      {canDownload ? (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{effective.label}</span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#E7E5DF]/80 dark:border-white/10 flex items-center gap-2">
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOpenPreview(file)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#16181C] px-3.5 py-2 text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB] disabled:opacity-50 whitespace-nowrap studio-transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canDownload || isBusy}
                    onClick={() => void handleDownload(file)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-[0.8125rem] font-semibold whitespace-nowrap studio-transition ${
                      canDownload
                        ? 'bg-[#315BDB] text-white hover:bg-[#274BB8] disabled:opacity-50'
                        : 'border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] text-[#727680] dark:text-[#9397A1] cursor-not-allowed opacity-75'
                    }`}
                  >
                    {canDownload ? (
                      <Download className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isBusy ? 'Preparing...' : canDownload ? 'Download Original' : 'Locked'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((file) => {
            const effective = getDeliverableEffectiveStatus(file);
            const canDownload = effective.canDownload;
            const checked = selectedIds.includes(file.id);
            const canPreview =
              Boolean(file.preview_url) ||
              file.mime_type.startsWith('image/') ||
              file.mime_type.startsWith('video/') ||
              file.mime_type === 'application/pdf';
            const isBusy = busyFileId === file.id;

            return (
              <div
                key={file.id}
                className="creovio-glass-subtle rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:border-[#315BDB]/35 studio-transition"
              >
                {onDownloadZip && (
                  <div className="shrink-0 flex items-center">
                    <input
                      type="checkbox"
                      aria-label={`Select ${file.display_name} for ZIP download`}
                      disabled={!canDownload || !zipEnabled}
                      checked={canDownload && checked}
                      onChange={() => toggleSelection(file.id)}
                      className="h-4 w-4 rounded border-[#E7E5DF] accent-[#315BDB] disabled:opacity-40"
                    />
                  </div>
                )}

                <div className="w-full sm:w-28 h-20 rounded-xl bg-[#14161A] border border-[#E7E5DF] dark:border-white/10 overflow-hidden shrink-0">
                  <AdaptiveDeliverableVisual file={file} />
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] truncate">
                      {file.display_name}
                    </h3>
                    <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1] shrink-0">
                      V{file.version_number}
                    </span>
                  </div>
                  <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] truncate">
                    {file.original_filename}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE] tabular-nums">
                    <span>{file.file_extension}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{formatDeliverableBytes(file.file_size_bytes)}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span title={file.sha256_checksum}>
                      SHA-256: <code className="font-mono">{file.sha256_checksum.slice(0, 10)}&hellip;</code>
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        canDownload
                          ? 'text-[#345040] dark:text-[#CBE0D3]'
                          : 'text-[#9A4229] dark:text-[#F5B5A2]'
                      }`}
                    >
                      {canDownload ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{effective.label}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>{effective.label}</span>
                        </>
                      )}
                    </span>
                    {effective.expiresAt && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                          Expires {formatDateShort(effective.expiresAt)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {proofing?.enabled && (
                    <button
                      type="button"
                      disabled={
                        proofing.status === 'submitted' || proofing.busyFileId === file.id
                      }
                      aria-pressed={favoriteIds.has(file.id)}
                      aria-label={
                        favoriteIds.has(file.id)
                          ? `Remove ${file.display_name} from favorites`
                          : `Add ${file.display_name} to favorites`
                      }
                      onClick={() => void proofing.onToggleFavorite(file.id)}
                      className={`min-w-[40px] min-h-[40px] px-3 rounded-[10px] border inline-flex items-center justify-center gap-1.5 text-[0.8125rem] font-semibold transition-[transform,opacity,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                        favoriteIds.has(file.id)
                          ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                          : 'border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] hover:border-[#C94A5A]/50'
                      } ${proofing.status === 'submitted' ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <Heart
                        className={`w-4 h-4 ${favoriteIds.has(file.id) ? 'fill-current' : ''}`}
                      />
                    </button>
                  )}
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOpenPreview(file)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#E7E5DF]/70 dark:hover:bg-[#2A2D34] disabled:opacity-50 whitespace-nowrap studio-transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canDownload || isBusy}
                    onClick={() => void handleDownload(file)}
                    title={effective.label}
                    className={`inline-flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap studio-transition ${
                      canDownload
                        ? 'bg-[#315BDB] text-white hover:bg-[#274BB8] disabled:opacity-50'
                        : 'border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] text-[#727680] dark:text-[#9397A1] cursor-not-allowed opacity-70'
                    }`}
                  >
                    {canDownload ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>
                      {isBusy ? 'Preparing...' : canDownload ? 'Download Original' : effective.label}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Client Personal Download History (when permitted & populated) */}
      {downloadHistory.length > 0 && (
        <div className="creovio-glass rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
              <History className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Your Download History</span>
            </h3>
            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] tabular-nums">
              {downloadHistory.length} recent record{downloadHistory.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="divide-y divide-[#E7E5DF]/70 dark:divide-white/5 text-[0.8125rem] leading-[1.5]">
            {downloadHistory.slice(0, 12).map((rec) => (
              <div key={rec.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-[#24262B] dark:text-[#F6F3ED] truncate">
                    {rec.original_filename || 'ZIP Archive'}
                  </span>
                  {rec.version_number && (
                    <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                      V{rec.version_number}
                    </span>
                  )}
                  <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                    &middot; {rec.download_method === 'zip' ? 'ZIP' : 'Individual'}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                  <span
                    className={
                      rec.authorization_status === 'allowed'
                        ? 'text-[#345040] dark:text-[#CBE0D3]'
                        : 'text-[#9A4229] dark:text-[#F5B5A2]'
                    }
                  >
                    {rec.authorization_status === 'allowed'
                      ? 'Downloaded'
                      : rec.denial_reason || 'Blocked'}
                  </span>
                  <span className="text-[#727680] dark:text-[#9397A1]">
                    {formatRelativeTime(rec.created_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bulk ZIP quick bar when checkboxes are selected */}
      {onDownloadZip && zipEnabled && selectedAuthorizedFiles.length > 0 && (
        <div className="creovio-glass-cobalt rounded-2xl p-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-[0.875rem] font-medium tabular-nums">
            {selectedAuthorizedFiles.length} deliverable
            {selectedAuthorizedFiles.length === 1 ? '' : 's'} selected (
            {formatDeliverableBytes(selectedTotalBytes)})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[0.8125rem] font-semibold"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={zipBusy}
              onClick={() => void handleBulkZip()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-[#315BDB] text-[0.8125rem] font-semibold hover:bg-white/90 disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{zipBusy ? 'Streaming ZIP...' : 'Download Selected ZIP'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Safe Preview Modal */}
      {previewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewModal.file.display_name}`}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
        >
          <div className="creovio-glass-dark max-w-5xl w-full rounded-2xl text-[#F6F3ED] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                  {previewModal.file.display_name}
                </div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1] tabular-nums">
                  {previewModal.file.original_filename} &middot;{' '}
                  {formatDeliverableBytes(previewModal.file.file_size_bytes)} &middot; V
                  {previewModal.file.version_number}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {proofing?.enabled && (
                  <button
                    type="button"
                    disabled={
                      proofing.status === 'submitted' ||
                      proofing.busyFileId === previewModal.file.id
                    }
                    aria-pressed={favoriteIds.has(previewModal.file.id)}
                    onClick={() => void proofing.onToggleFavorite(previewModal.file.id)}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-[10px] px-3 py-1.5 text-[0.8125rem] font-semibold border transition-[transform,opacity,background-color,color] duration-150 active:scale-95 ${
                      favoriteIds.has(previewModal.file.id)
                        ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                        : 'border-white/20 text-white hover:bg-white/10'
                    } ${proofing.status === 'submitted' ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${favoriteIds.has(previewModal.file.id) ? 'fill-current' : ''}`}
                    />
                    <span>{favoriteIds.has(previewModal.file.id) ? 'Favorited' : 'Favorite'}</span>
                  </button>
                )}
                {getDeliverableEffectiveStatus(previewModal.file).canDownload && (
                  <button
                    type="button"
                    onClick={() => void handleDownload(previewModal.file)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] rounded-[10px] bg-[#315BDB] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap studio-transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Original</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label="Close preview"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-[10px] hover:bg-white/10 text-[#E7E5DF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6 flex items-center justify-center bg-[#16181C]">
              {previewModal.mimeType.startsWith('image/') ? (
                <img
                  src={previewModal.url}
                  alt={previewModal.file.display_name}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[65vh] object-contain rounded-lg"
                />
              ) : previewModal.mimeType.startsWith('video/') ? (
                <video
                  src={previewModal.url}
                  controls
                  playsInline
                  className="max-h-[65vh] max-w-full rounded-lg"
                />
              ) : previewModal.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewModal.file.display_name}
                  src={previewModal.url}
                  className="w-full h-[65vh] rounded-lg bg-white"
                />
              ) : (
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#9397A1]">
                  Inline rendering is not supported for {previewModal.mimeType}.
                </p>
              )}
            </div>

            {proofing?.enabled && proofing.allowNotes && (
              <div className="px-5 py-3.5 border-t border-white/10 bg-[#1B1D22] flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label htmlFor="proofing-preview-note" className="text-[0.75rem] font-medium text-[#C5C8CE] shrink-0">
                  Selection note
                </label>
                <input
                  id="proofing-preview-note"
                  type="text"
                  maxLength={500}
                  disabled={proofing.status === 'submitted'}
                  value={noteDraft}
                  onChange={(e) => {
                    setNoteDraft(e.target.value);
                    setNoteSavedMsg(null);
                  }}
                  placeholder="Optional retouching or cropping note for this file..."
                  className="flex-1 min-h-[40px] rounded-lg border border-white/15 bg-black/35 px-3 text-[0.8125rem] text-white placeholder:text-[#9397A1] focus:border-[#315BDB] focus:outline-none disabled:opacity-60"
                />
                <div className="flex items-center gap-2 shrink-0">
                  {noteSavedMsg && (
                    <span className="text-[0.75rem] font-medium text-[#CBE0D3]">
                      {noteSavedMsg}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={
                      proofing.status === 'submitted' ||
                      proofing.busyFileId === previewModal.file.id
                    }
                    onClick={async () => {
                      const res = await proofing.onSaveNote(previewModal.file.id, noteDraft);
                      if (res.ok) {
                        setNoteSavedMsg('Saved');
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] text-white text-[0.8125rem] font-semibold disabled:opacity-50 studio-transition"
                  >
                    {proofing.busyFileId === previewModal.file.id ? 'Saving...' : 'Save Note'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Submit Selection Confirmation Modal */}
      {submitModalOpen && proofing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Submit favorite selection"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSubmitError(null);
              const res = await proofing.onSubmitSelection(submitNameInput);
              if (!res.ok) {
                setSubmitError(res.error || 'Could not submit your selection.');
                return;
              }
              setSubmitModalOpen(false);
              setInfoMsg(
                `Selection submitted (${proofing.selectedCount} favorite${proofing.selectedCount === 1 ? '' : 's'}). The studio has been notified.`
              );
            }}
            className="w-full max-w-md rounded-2xl border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-[1.25rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  Submit Your Selection
                </h2>
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                  {proofing.selectedCount} favorite{proofing.selectedCount === 1 ? '' : 's'} will be locked and sent to the studio for review.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close submit dialog"
                onClick={() => setSubmitModalOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10 text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {submitError && <NotificationBanner tone="error" message={submitError} />}

            <div className="space-y-1.5">
              <label
                htmlFor="proofing-client-name"
                className="block text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED]"
              >
                Your name (optional)
              </label>
              <input
                id="proofing-client-name"
                type="text"
                maxLength={120}
                value={submitNameInput}
                onChange={(e) => setSubmitNameInput(e.target.value)}
                placeholder="e.g., Sarah Jenkins"
                className="w-full min-h-[42px] rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 text-[0.875rem] text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5"
              >
                Keep Selecting
              </button>
              <button
                type="submit"
                disabled={proofing.submitting}
                className="min-h-[40px] px-4 rounded-xl bg-[#315BDB] hover:bg-[#274BB8] text-white text-[0.8125rem] font-semibold disabled:opacity-50 studio-transition"
              >
                {proofing.submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
