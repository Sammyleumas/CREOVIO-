import { useMemo, useState } from 'react';
import {
  Archive,
  CalendarClock,
  Download,
  Eye,
  File,
  FileText,
  Film,
  History,
  Image as ImageIcon,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from '../../types/clientPortal';
import type { DownloadRecordItem } from '../../types/delivery';
import { NotificationBanner } from '../ui';
import { formatDateShort, formatRelativeTime } from '../workspace/helpers';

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
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function triggerSignedDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function renderFileTypeIcon(mime: string) {
  if (mime.startsWith('image/')) return <ImageIcon className="w-5 h-5" />;
  if (mime.startsWith('video/')) return <Film className="w-5 h-5" />;
  if (mime.includes('pdf') || mime.includes('document')) return <FileText className="w-5 h-5" />;
  return <File className="w-5 h-5" />;
}

function getEffectiveStatus(file: ClientDeliverableItem): {
  canDownload: boolean;
  label: string;
  reasonCode: string;
  expiresAt: string | null;
} {
  const ev = file.download_evaluation;
  if (ev) {
    return {
      canDownload: ev.canDownload,
      label: ev.reasonLabel,
      reasonCode: ev.reasonCode,
      expiresAt: ev.expiresAt,
    };
  }
  const fallbackOk = file.visibility_status === 'downloadable';
  return {
    canDownload: fallbackOk,
    label: fallbackOk ? 'Available for download' : 'Download disabled by creator',
    reasonCode: fallbackOk ? 'available' : 'file_downloads_disabled',
    expiresAt: null,
  };
}

export function ClientDeliverablesLibrary({
  deliverables,
  deliverySummary,
  downloadHistory = [],
  onDownloadOriginal,
  onDownloadZip,
  onPreviewFile,
  onTrackPreview,
}: ClientDeliverablesLibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'image' | 'video' | 'other'>('all');
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    file: ClientDeliverableItem;
    url: string;
    mimeType: string;
  } | null>(null);

  const filtered = useMemo(
    () =>
      deliverables.filter((item) => {
        const matchesSearch =
          !searchQuery.trim() ||
          item.display_name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          item.original_filename.toLowerCase().includes(searchQuery.trim().toLowerCase());
        if (!matchesSearch) return false;

        if (categoryFilter === 'image') return item.mime_type.startsWith('image/');
        if (categoryFilter === 'video') return item.mime_type.startsWith('video/');
        if (categoryFilter === 'other') {
          return !item.mime_type.startsWith('image/') && !item.mime_type.startsWith('video/');
        }
        return true;
      }),
    [categoryFilter, deliverables, searchQuery]
  );

  const authorizedItems = useMemo(
    () => deliverables.filter((item) => getEffectiveStatus(item).canDownload),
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
    const status = getEffectiveStatus(file);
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

  const defaultExpMs = deliverySummary?.defaultExpiration
    ? new Date(deliverySummary.defaultExpiration).getTime()
    : null;
  const projectExpired = Boolean(defaultExpMs && defaultExpMs <= Date.now());

  return (
    <div className="space-y-6">
      {/* Delivery Instructions & Expiration Notice */}
      {(deliverySummary?.deliveryInstructions || deliverySummary?.defaultExpiration) && (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <div className="space-y-1">
            {deliverySummary.deliveryInstructions && (
              <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] leading-[1.5]">
                {deliverySummary.deliveryInstructions}
              </p>
            )}
          </div>
          {deliverySummary.defaultExpiration && (
            <div
              className={`inline-flex items-center gap-1.5 text-[0.75rem] font-medium leading-[1.35] tabular-nums shrink-0 ${
                projectExpired
                  ? 'text-[#9A4229] dark:text-[#F5B5A2] font-semibold'
                  : 'text-[#727680] dark:text-[#9397A1]'
              }`}
            >
              <CalendarClock className="w-4 h-4" />
              <span>
                {projectExpired
                  ? 'Access expired'
                  : `Download window expires ${formatDateShort(deliverySummary.defaultExpiration)}`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Filter & Bulk ZIP Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-[10px] bg-white dark:bg-[#1E2025] border border-[#E7E5DF] dark:border-white/10 self-start">
          {[
            { id: 'all', label: `All (${deliverables.length})` },
            { id: 'image', label: 'Images' },
            { id: 'video', label: 'Video' },
            { id: 'other', label: 'Documents & Files' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setCategoryFilter(tab.id as 'all' | 'image' | 'video' | 'other')
              }
              className={`px-3 py-1.5 rounded-[8px] text-[0.875rem] font-medium leading-[1.25] tabular-nums studio-transition whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-[#315BDB] text-white'
                  : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-[#F6F3ED]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#727680] dark:text-[#9397A1] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter deliverables by filename..."
              aria-label="Filter deliverables"
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] pl-9 pr-3 py-2 text-[0.875rem] font-normal leading-[1.4] text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] focus:outline-none studio-transition"
            />
          </div>

          {onDownloadZip && deliverables.length > 0 && (
            <div className="flex items-center gap-2">
              {authorizedItems.length > 0 && zipEnabled && (
                <button
                  type="button"
                  onClick={handleSelectAllAuthorized}
                  className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] tabular-nums hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] whitespace-nowrap studio-transition"
                >
                  {selectedAuthorizedFiles.length === authorizedItems.length
                    ? 'Clear Selection'
                    : `Select Unlocked (${authorizedItems.length})`}
                </button>
              )}

              <button
                type="button"
                disabled={!zipEnabled || zipBusy || authorizedItems.length === 0}
                onClick={() => void handleBulkZip()}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] tabular-nums studio-transition whitespace-nowrap ${
                  zipEnabled && authorizedItems.length > 0
                    ? 'bg-[#315BDB] text-white hover:bg-[#274BB8] disabled:opacity-50'
                    : 'border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] text-[#727680] dark:text-[#9397A1] cursor-not-allowed opacity-70'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>
                  {zipBusy
                    ? 'Streaming ZIP...'
                    : !zipEnabled
                      ? 'ZIP Disabled by Creator'
                      : selectedAuthorizedFiles.length > 0
                        ? `Download Selected as ZIP (${selectedAuthorizedFiles.length} · ${formatBytes(selectedTotalBytes)})`
                        : `Download All Unlocked ZIP (${authorizedItems.length})`}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-12 text-center space-y-2 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            No deliverables available
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] max-w-md mx-auto">
            {deliverables.length === 0
              ? 'The studio has not shared files for this project yet.'
              : 'No deliverables matched your current search or filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((file) => {
            const effective = getEffectiveStatus(file);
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
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
              >
                {/* Selection Checkbox (enabled only for authorized files when ZIP is allowed) */}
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

                {/* Thumbnail / Icon */}
                <div className="w-full sm:w-28 h-20 rounded-xl bg-[#F6F3ED] dark:bg-[#16181C] border border-[#E7E5DF] dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center text-[#727680] dark:text-[#9397A1]">
                  {file.poster_url || (file.preview_url && file.mime_type.startsWith('image/')) ? (
                    <img
                      src={file.poster_url || file.preview_url || ''}
                      alt={file.display_name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    renderFileTypeIcon(file.mime_type)
                  )}
                </div>

                {/* Metadata */}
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
                    <span>{formatBytes(file.file_size_bytes)}</span>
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

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOpenPreview(file)}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#E7E5DF]/70 dark:hover:bg-[#2A2D34] disabled:opacity-50 whitespace-nowrap studio-transition"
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
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 space-y-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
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

      {/* Safe Preview Modal */}
      {previewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewModal.file.display_name}`}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 sm:p-8"
        >
          <div className="max-w-5xl w-full rounded-2xl border border-white/15 bg-[#1E2025] text-[#F6F3ED] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                  {previewModal.file.display_name}
                </div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1] tabular-nums">
                  {previewModal.file.original_filename} &middot;{' '}
                  {formatBytes(previewModal.file.file_size_bytes)} &middot; V
                  {previewModal.file.version_number}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {getEffectiveStatus(previewModal.file).canDownload && (
                  <button
                    type="button"
                    onClick={() => void handleDownload(previewModal.file)}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#315BDB] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap studio-transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Original</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label="Close preview"
                  className="p-2 rounded-[10px] hover:bg-white/10 text-[#E7E5DF]"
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
                  className="max-w-full max-h-[70vh] object-contain rounded-lg"
                />
              ) : previewModal.mimeType.startsWith('video/') ? (
                <video
                  src={previewModal.url}
                  controls
                  playsInline
                  className="max-h-[70vh] max-w-full rounded-lg"
                />
              ) : previewModal.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewModal.file.display_name}
                  src={previewModal.url}
                  className="w-full h-[70vh] rounded-lg bg-white"
                />
              ) : (
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#9397A1]">
                  Inline rendering is not supported for {previewModal.mimeType}.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
