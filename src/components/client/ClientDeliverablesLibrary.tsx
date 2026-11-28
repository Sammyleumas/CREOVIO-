import { useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  File,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ClientDeliverableItem } from '../../types/clientPortal';

interface ClientDeliverablesLibraryProps {
  deliverables: ClientDeliverableItem[];
  onDownloadOriginal: (
    file: ClientDeliverableItem
  ) => Promise<{ url?: string; originalFilename?: string; error?: string }>;
  onPreviewFile?: (
    file: ClientDeliverableItem
  ) => Promise<{
    previewable: boolean;
    url?: string;
    mimeType?: string;
    reason?: string;
    error?: string;
  }>;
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

export function ClientDeliverablesLibrary({
  deliverables,
  onDownloadOriginal,
  onPreviewFile,
}: ClientDeliverablesLibraryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'image' | 'video' | 'other'>('all');
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    file: ClientDeliverableItem;
    url: string;
    mimeType: string;
  } | null>(null);

  const filtered = deliverables.filter((item) => {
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
  });

  const handleOpenPreview = async (file: ClientDeliverableItem) => {
    setErrorMsg(null);
    if (file.preview_url) {
      setPreviewModal({ file, url: file.preview_url, mimeType: file.mime_type });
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
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDownload = async (file: ClientDeliverableItem) => {
    if (file.visibility_status !== 'downloadable') return;
    setErrorMsg(null);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-white dark:bg-[#1E211F] border border-[#DCDDDA] dark:border-white/10 self-start">
          {[
            { id: 'all', label: `All (${deliverables.length})` },
            {
              id: 'image',
              label: 'Images',
            },
            {
              id: 'video',
              label: 'Video',
            },
            {
              id: 'other',
              label: 'Documents & Files',
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setCategoryFilter(tab.id as 'all' | 'image' | 'video' | 'other')
              }
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                  : 'text-[#4F544F] dark:text-[#B8BCB8] hover:text-[#171918] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#6C706C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter deliverables by filename..."
            aria-label="Filter deliverables"
            className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] pl-9 pr-3 py-2 text-xs focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-12 text-center space-y-2">
          <p className="font-display text-base font-semibold">No deliverables available</p>
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] max-w-md mx-auto">
            {deliverables.length === 0
              ? 'The studio has not shared files for this project yet.'
              : 'No deliverables matched your current search or filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((file) => {
            const canDownload = file.visibility_status === 'downloadable';
            const canPreview =
              Boolean(file.preview_url) ||
              file.mime_type.startsWith('image/') ||
              file.mime_type.startsWith('video/') ||
              file.mime_type === 'application/pdf';
            const isBusy = busyFileId === file.id;

            return (
              <div
                key={file.id}
                className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                {/* Thumbnail / Icon */}
                <div className="w-full sm:w-28 h-20 rounded-xl bg-[#F7F7F4] dark:bg-[#171918] border border-[#DCDDDA] dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center text-[#6C706C] dark:text-[#9CA19C]">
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
                    <h3 className="font-semibold text-sm truncate">{file.display_name}</h3>
                    <span className="font-mono text-xs text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                      V{file.version_number}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-[#6C706C] dark:text-[#9CA19C] truncate">
                    {file.original_filename}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4F544F] dark:text-[#B8BCB8] tabular-nums">
                    <span>{file.file_extension}</span>
                    <span>&middot;</span>
                    <span>{formatBytes(file.file_size_bytes)}</span>
                    <span>&middot;</span>
                    <span className="font-mono" title={file.sha256_checksum}>
                      SHA-256: {file.sha256_checksum.slice(0, 10)}&hellip;
                    </span>
                    <span>&middot;</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        canDownload
                          ? 'text-[#567617] dark:text-[#B7D96C]'
                          : 'text-[#6C706C] dark:text-[#9CA19C]'
                      }`}
                    >
                      {canDownload ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Original Downloadable</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Preview Only</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOpenPreview(file)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2 text-xs font-semibold hover:bg-[#ECECE7] dark:hover:bg-[#252925] disabled:opacity-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canDownload || isBusy}
                    onClick={() => void handleDownload(file)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                      canDownload
                        ? 'bg-[#B7D96C] text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50'
                        : 'border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] text-[#6C706C] dark:text-[#9CA19C] cursor-not-allowed opacity-70'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {isBusy ? 'Preparing...' : canDownload ? 'Download Original' : 'Preview Only'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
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
          <div className="max-w-5xl w-full rounded-2xl border border-white/15 bg-[#171918] text-[#F7F7F4] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">
                  {previewModal.file.display_name}
                </div>
                <div className="font-mono text-[11px] text-[#9CA19C] tabular-nums">
                  {previewModal.file.original_filename} &middot;{' '}
                  {formatBytes(previewModal.file.file_size_bytes)} &middot; V
                  {previewModal.file.version_number}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewModal.file.visibility_status === 'downloadable' && (
                  <button
                    type="button"
                    onClick={() => void handleDownload(previewModal.file)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3 py-1.5 text-xs font-semibold text-[#171918]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Original</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label="Close preview"
                  className="p-2 rounded-lg hover:bg-white/10 text-[#DCDDDA]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6 flex items-center justify-center bg-[#0F1110]">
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
                  className="max-w-full max-h-[70vh] rounded-lg"
                />
              ) : previewModal.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewModal.file.display_name}
                  src={previewModal.url}
                  className="w-full h-[70vh] rounded-lg bg-white"
                />
              ) : (
                <p className="text-sm text-[#9CA19C]">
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
