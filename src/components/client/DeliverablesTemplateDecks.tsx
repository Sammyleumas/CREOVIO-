import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  Download,
  Eye,
  File,
  FileText,
  Film,
  Heart,
  Image as ImageIcon,
  Lock,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from '../../types/clientPortal';
import { OSMO_MOTION } from '../../styles/tokens';
import { formatDateShort } from '../workspace/helpers';

export interface EffectiveDeliverableStatus {
  canDownload: boolean;
  label: string;
  reasonCode: string;
  expiresAt: string | null;
}

export function formatDeliverableBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function getDeliverableEffectiveStatus(
  file: ClientDeliverableItem
): EffectiveDeliverableStatus {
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

export function renderDeliverableTypeIcon(mime: string, className = 'w-6 h-6') {
  if (mime.startsWith('image/')) return <ImageIcon className={className} />;
  if (mime.startsWith('video/')) return <Film className={className} />;
  if (mime.includes('pdf') || mime.includes('document')) return <FileText className={className} />;
  return <File className={className} />;
}

export function AdaptiveDeliverableVisual({
  file,
  className = '',
}: {
  file: ClientDeliverableItem;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);
  const visualUrl =
    file.poster_url || (file.preview_url && file.mime_type.startsWith('image/') ? file.preview_url : null);

  if (!visualUrl || errored) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1B1D23] via-[#15171C] to-[#242834] text-[#C5C8CE] p-5 text-center ${className}`}
      >
        <div className="w-11 h-11 rounded-xl bg-white/8 border border-white/15 flex items-center justify-center text-[#9BB4FF] mb-2.5">
          {renderDeliverableTypeIcon(file.mime_type, 'w-5 h-5')}
        </div>
        <span className="font-mono text-[0.75rem] uppercase tracking-[0.12em] text-white/90">
          {file.file_extension || 'FILE'}
        </span>
        <span className="text-[0.75rem] text-white/60 truncate max-w-full mt-1">
          {formatDeliverableBytes(file.file_size_bytes)}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#14161A] flex items-center justify-center ${className}`}
    >
      <img
        src={visualUrl}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-30 blur-2xl scale-110 pointer-events-none"
      />
      <img
        src={visualUrl}
        alt={file.display_name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className="relative z-10 w-full h-full object-contain transition-transform duration-500"
      />
    </div>
  );
}

/**
 * Patterns 1, 2 & 3 (Voyage + Atelier Arc + Nepalora):
 * Atmospheric overview header with overlapping frosted spec bar, 4-column guarantee strip,
 * and 3-card Bento summary (dark policy card + frosted preview card + dot-ratio readiness card).
 */
export function DeliverablesOverviewHeader({
  deliverables,
  authorizedCount,
  deliverySummary,
  zipEnabled,
  zipBusy,
  selectedCount,
  selectedTotalBytes,
  onTriggerBulkZip,
  onPreviewFirst,
}: {
  deliverables: ClientDeliverableItem[];
  authorizedCount: number;
  deliverySummary?: ClientProjectDeliverySummary;
  zipEnabled: boolean;
  zipBusy: boolean;
  selectedCount: number;
  selectedTotalBytes: number;
  onTriggerBulkZip?: () => void;
  onPreviewFirst?: (file: ClientDeliverableItem) => void;
}) {
  const totalBytes = deliverables.reduce((acc, f) => acc + (f.file_size_bytes || 0), 0);
  const imageCount = deliverables.filter((f) => f.mime_type.startsWith('image/')).length;
  const videoCount = deliverables.filter((f) => f.mime_type.startsWith('video/')).length;
  const docCount = deliverables.length - imageCount - videoCount;
  const lockedCount = Math.max(0, deliverables.length - authorizedCount);

  const defaultExpMs = deliverySummary?.defaultExpiration
    ? new Date(deliverySummary.defaultExpiration).getTime()
    : null;
  const projectExpired = Boolean(defaultExpMs && defaultExpMs <= Date.now());

  const visualSamples = deliverables
    .filter(
      (d) => Boolean(d.poster_url) || (Boolean(d.preview_url) && d.mime_type.startsWith('image/'))
    )
    .slice(0, 5);
  const heroLeadFile = visualSamples[0] ?? deliverables[0] ?? null;

  const renderDotMeter = (count: number, total: number) => {
    const slots = 10;
    const filled = total > 0 ? Math.round((count / total) * slots) : 0;
    return (
      <div className="flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: slots }).map((_, idx) => (
          <span
            key={idx}
            className={`w-2 h-2 rounded-full ${
              idx < filled ? 'bg-[#315BDB] dark:bg-[#4D74EA]' : 'bg-[#E7E5DF] dark:bg-white/15'
            }`}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Pattern 2 + 1: Atmospheric Top Showcase + Overlapping Frosted Control Bar */}
      <div className="relative">
        <div className="relative rounded-2xl overflow-hidden bg-[#181B22] text-[#F6F3ED] border border-white/10 p-6 sm:p-8 lg:p-10 pb-14 sm:pb-16">
          {heroLeadFile && (heroLeadFile.poster_url || heroLeadFile.preview_url) && (
            <img
              src={heroLeadFile.poster_url || heroLeadFile.preview_url || ''}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-20 blur-2xl scale-110 pointer-events-none"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#16181C]/92 via-[#1E222D]/82 to-[#16181C]/95"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 text-[0.75rem] font-medium text-[#9BB4FF] tabular-nums">
                <span>Client Deliverables Vault</span>
                <span aria-hidden="true">&middot;</span>
                <span>{deliverables.length} Original File{deliverables.length === 1 ? '' : 's'}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{formatDeliverableBytes(totalBytes)} Total</span>
              </div>
              <h2 className="font-editorial text-balance text-[1.75rem] sm:text-[2.25rem] font-normal leading-[1.15] tracking-[-0.015em] text-white">
                Review calibrated previews &amp; download untouched studio originals
              </h2>
              <p className="text-[0.875rem] leading-[1.55] text-[#C5C8CE] max-w-xl">
                {deliverySummary?.deliveryInstructions?.trim() ||
                  'Every deliverable is verified with a SHA-256 checksum and served without compression once release conditions are satisfied.'}
              </p>
            </div>

            {visualSamples.length > 0 && (
              <div className="flex items-center gap-2.5 self-start lg:self-center">
                {visualSamples.slice(0, 4).map((sample, idx) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => onPreviewFirst?.(sample)}
                    title={`Preview ${sample.display_name}`}
                    className={`group relative w-16 h-20 sm:w-20 sm:h-24 rounded-xl overflow-hidden border border-white/20 bg-[#14161A] transition-transform duration-300 hover:-translate-y-1 ${
                      idx === 1 || idx === 2 ? 'sm:-translate-y-1' : ''
                    } ${idx === 3 ? 'hidden sm:block' : ''}`}
                  >
                    <AdaptiveDeliverableVisual file={sample} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Overlapping Floating Frosted Spec & Action Strip (Pattern 1 — Voyage bar) */}
        <div className="relative z-20 mx-3 sm:mx-6 -mt-8 creovio-glass rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 flex-1 min-w-0 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E5DF] dark:divide-white/10">
            <div className="flex items-center gap-3 pt-1 sm:pt-0 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[#315BDB] dark:text-[#9BB4FF] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                  Release Status
                </div>
                <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] truncate tabular-nums">
                  {authorizedCount} of {deliverables.length} Unlocked
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-6 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[#315BDB] dark:text-[#9BB4FF] flex items-center justify-center shrink-0">
                <Archive className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                  Archive Payload
                </div>
                <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] truncate tabular-nums">
                  {formatDeliverableBytes(totalBytes)} Original
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-6 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[#315BDB] dark:text-[#9BB4FF] flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                  Access Window
                </div>
                <div
                  className={`text-[0.875rem] font-semibold truncate tabular-nums ${
                    projectExpired
                      ? 'text-[#9A4229] dark:text-[#F5B5A2]'
                      : 'text-[#24262B] dark:text-[#F6F3ED]'
                  }`}
                >
                  {deliverySummary?.defaultExpiration
                    ? projectExpired
                      ? 'Window Expired'
                      : `Until ${formatDateShort(deliverySummary.defaultExpiration)}`
                    : 'Open Until Revoked'}
                </div>
              </div>
            </div>
          </div>

          {onTriggerBulkZip && deliverables.length > 0 && (
            <button
              type="button"
              disabled={!zipEnabled || zipBusy || authorizedCount === 0}
              onClick={onTriggerBulkZip}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[0.875rem] font-semibold tabular-nums whitespace-nowrap shrink-0 studio-transition ${
                zipEnabled && authorizedCount > 0
                  ? 'bg-[#315BDB] text-white hover:bg-[#274BB8] disabled:opacity-50'
                  : 'border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] text-[#727680] dark:text-[#9397A1] cursor-not-allowed opacity-75'
              }`}
            >
              <Archive className="w-4 h-4" />
              <span>
                {zipBusy
                  ? 'Preparing ZIP...'
                  : !zipEnabled
                    ? 'ZIP Archive Disabled'
                    : selectedCount > 0
                      ? `Download Selected ZIP (${selectedCount} · ${formatDeliverableBytes(selectedTotalBytes)})`
                      : `Download All ZIP (${authorizedCount})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Pattern 1 & 3: 4-Column Tabular Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 px-2 pt-2">
        <div className="space-y-0.5">
          <div className="text-[1.5rem] sm:text-[1.75rem] font-semibold leading-tight text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
            {deliverables.length} File{deliverables.length === 1 ? '' : 's'}
          </div>
          <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
            Curated Project Deliverables
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[1.5rem] sm:text-[1.75rem] font-semibold leading-tight text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
            Bit-Identical
          </div>
          <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
            Zero Recompression Originals
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[1.5rem] sm:text-[1.75rem] font-semibold leading-tight text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
            SHA-256
          </div>
          <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
            Verified File Integrity
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[1.5rem] sm:text-[1.75rem] font-semibold leading-tight text-[#315BDB] dark:text-[#7D9CF4] tabular-nums">
            {lockedCount === 0 ? '100% Ready' : `${authorizedCount}/${deliverables.length} Ready`}
          </div>
          <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
            Policy Authorization Status
          </div>
        </div>
      </div>

      {/* Pattern 3: 3-Card Bento Breakdown (Obsidian Card + Frosted Preview Card + Dot Matrix Card) */}
      {deliverables.length > 1 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {/* Card 1: Dark Statement Card */}
          <div className="rounded-2xl bg-[#161922] text-[#F6F3ED] border border-white/10 p-6 flex flex-col justify-between gap-5">
            <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#9BB4FF]">
              <span>Zero-Loss Delivery Policy</span>
              <span>{lockedCount === 0 ? 'All Unlocked' : `${lockedCount} Gated`}</span>
            </div>
            <p className="text-[0.9375rem] leading-[1.55] text-[#E7E5DF]">
              {lockedCount === 0
                ? 'All release gates have cleared. Original masters are signed for direct individual or bulk ZIP download.'
                : `${authorizedCount} file${authorizedCount === 1 ? ' is' : 's are'} currently unlocked while ${lockedCount} remain${lockedCount === 1 ? 's' : ''} protected until creator release conditions pass.`}
            </p>
            <div className="text-[0.75rem] font-medium text-[#9397A1] pt-2 border-t border-white/10">
              Client account sign-in is not required.
            </div>
          </div>

          {/* Card 2: Frosted Highlight Card */}
          {heroLeadFile && (
            <button
              type="button"
              onClick={() => onPreviewFirst?.(heroLeadFile)}
              className="group relative rounded-2xl overflow-hidden border border-[#E7E5DF] dark:border-white/10 bg-[#14161A] min-h-[200px] text-left focus-visible:outline-2 focus-visible:outline-[#315BDB]"
            >
              <AdaptiveDeliverableVisual file={heroLeadFile} />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
              />
              <div className="absolute top-3.5 inset-x-4 z-20 flex justify-center">
                <span className="creovio-glass-dark text-white text-[0.75rem] font-medium px-4 py-1.5 rounded-full truncate max-w-full">
                  Featured Preview &middot; V{heroLeadFile.version_number}
                </span>
              </div>
              <div className="absolute inset-x-0 bottom-0 z-20 p-4 text-white">
                <div className="text-[0.9375rem] font-semibold truncate">
                  {heroLeadFile.display_name}
                </div>
                <div className="text-[0.75rem] text-white/75 truncate tabular-nums">
                  {heroLeadFile.file_extension} &middot;{' '}
                  {formatDeliverableBytes(heroLeadFile.file_size_bytes)}
                </div>
              </div>
            </button>
          )}

          {/* Card 3: Dot-Matrix File Breakdown Card */}
          <div className="creovio-glass rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[1.75rem] font-semibold leading-none text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
                {deliverables.length} Assets
              </div>
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                Format &amp; Unlock Distribution
              </div>
            </div>

            <div className="space-y-2.5 text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE] tabular-nums">
              <div className="flex items-center justify-between gap-3">
                <span>Images</span>
                {renderDotMeter(imageCount, deliverables.length)}
                <span className="w-6 text-right font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  {imageCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Video</span>
                {renderDotMeter(videoCount, deliverables.length)}
                <span className="w-6 text-right font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  {videoCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Docs &amp; Source</span>
                {renderDotMeter(docCount, deliverables.length)}
                <span className="w-6 text-right font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                  {docCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Pattern 6 & 3 (Dark Canvas 5-Card Fanned Detail Deck + Nepalora Circular Stepper):
 * Center active deliverable card flanked by 2 cards on each side with tabular specs,
 * bottom checksum/policy bar, and circular Preview / Download action icons.
 */
export function ClientDeliverableFannedDeck({
  files,
  activeIndex,
  onChangeIndex,
  busyFileId,
  zipEnabled,
  selectedIds,
  onToggleSelect,
  favoriteIds,
  favoriteBusyFileId,
  favoriteDisabled,
  onToggleFavorite,
  onPreview,
  onDownload,
}: {
  files: ClientDeliverableItem[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  busyFileId: string | null;
  zipEnabled: boolean;
  selectedIds: string[];
  onToggleSelect?: (fileId: string) => void;
  favoriteIds?: Set<string>;
  favoriteBusyFileId?: string | null;
  favoriteDisabled?: boolean;
  onToggleFavorite?: (fileId: string) => void;
  onPreview: (file: ClientDeliverableItem) => void;
  onDownload: (file: ClientDeliverableItem) => void;
}) {
  const prefersReduced = useReducedMotion();
  const safeCount = files.length;
  if (safeCount === 0) return null;

  const currentIdx = ((activeIndex % safeCount) + safeCount) % safeCount;
  const activeFile = files[currentIdx];

  const getSlotStyle = (idx: number) => {
    let diff = idx - currentIdx;
    if (safeCount > 2) {
      if (diff > safeCount / 2) diff -= safeCount;
      if (diff < -safeCount / 2) diff += safeCount;
    }

    if (diff === 0) return { x: '0%', scale: 1, opacity: 1, zIndex: 30, visible: true };
    if (diff === -1) return { x: '-62%', scale: 0.86, opacity: 0.92, zIndex: 20, visible: true };
    if (diff === 1) return { x: '62%', scale: 0.86, opacity: 0.92, zIndex: 20, visible: true };
    if (diff === -2) return { x: '-116%', scale: 0.72, opacity: 0.68, zIndex: 10, visible: true };
    if (diff === 2) return { x: '116%', scale: 0.72, opacity: 0.68, zIndex: 10, visible: true };
    return { x: diff < 0 ? '-150%' : '150%', scale: 0.6, opacity: 0, zIndex: 0, visible: false };
  };

  const renderCardActions = (file: ClientDeliverableItem, compact = false) => {
    const status = getDeliverableEffectiveStatus(file);
    const isBusy = busyFileId === file.id;
    const isVideo = file.mime_type.startsWith('video/');
    const canPreview =
      Boolean(file.preview_url) ||
      file.mime_type.startsWith('image/') ||
      isVideo ||
      file.mime_type === 'application/pdf';

    return (
      <div className="pt-2.5 border-t border-[#E7E5DF] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[0.6875rem] text-[#5B5F68] truncate">
            {status.canDownload ? 'Original Ready' : 'Access Restricted'}
          </div>
          <div className="font-mono text-[0.75rem] font-semibold text-[#24262B] truncate tabular-nums">
            {file.sha256_checksum.slice(0, 10)}&hellip;
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canPreview && (
            <button
              type="button"
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation();
                onPreview(file);
              }}
              aria-label={`Preview ${file.display_name}`}
              title="Preview file"
              className="w-9 h-9 rounded-full border border-[#E7E5DF] bg-[#F6F3ED] text-[#24262B] hover:border-[#315BDB] hover:text-[#315BDB] flex items-center justify-center studio-transition disabled:opacity-50"
            >
              {isVideo ? <Play className="w-3.5 h-3.5 ml-0.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            disabled={!status.canDownload || isBusy}
            onClick={(e) => {
              e.stopPropagation();
              onDownload(file);
            }}
            aria-label={
              status.canDownload
                ? `Download original ${file.original_filename}`
                : status.label
            }
            title={status.canDownload ? 'Download Original' : status.label}
            className={`${
              compact ? 'px-3.5 h-9 gap-1.5' : 'w-9 h-9'
            } rounded-full flex items-center justify-center studio-transition ${
              status.canDownload
                ? 'bg-[#315BDB] text-white hover:bg-[#274BB8] disabled:opacity-50'
                : 'bg-[#E7E5DF] text-[#5B5F68] cursor-not-allowed'
            }`}
          >
            {status.canDownload ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            {compact && (
              <span className="text-[0.75rem] font-semibold">
                {isBusy ? 'Preparing...' : status.canDownload ? 'Download' : 'Locked'}
              </span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl bg-[#16181C] border border-white/10 p-5 sm:p-8 lg:p-10 space-y-6 select-none overflow-hidden">
      {/* Desktop / Tablet 5-Card Fanned Detail Deck */}
      <div className="hidden md:flex relative h-[460px] lg:h-[490px] w-full items-center justify-center overflow-hidden">
        {files.map((file, idx) => {
          const slot = getSlotStyle(idx);
          if (!slot.visible) return null;

          const isActive = idx === currentIdx;
          const status = getDeliverableEffectiveStatus(file);
          const isChecked = selectedIds.includes(file.id);
          const isVideo = file.mime_type.startsWith('video/');

          return (
            <motion.div
              key={file.id}
              animate={{
                x: slot.x,
                scale: slot.scale,
                opacity: slot.opacity,
              }}
              transition={{
                duration: prefersReduced ? 0 : 0.48,
                ease: OSMO_MOTION.easeExpo,
              }}
              style={{ zIndex: slot.zIndex }}
              onClick={() => {
                if (!isActive) onChangeIndex(idx);
              }}
              className={`absolute w-[300px] lg:w-[332px] rounded-2xl overflow-hidden bg-white text-[#24262B] border transition-shadow ${
                isActive
                  ? 'shadow-[0_28px_68px_rgba(0,0,0,0.48)] border-white'
                  : 'shadow-[0_14px_34px_rgba(0,0,0,0.28)] border-white/30 cursor-pointer'
              }`}
            >
              <div className="relative h-[195px] lg:h-[210px] overflow-hidden bg-[#14161A]">
                <AdaptiveDeliverableVisual file={file} />
                {onToggleSelect && (
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-3 left-3 z-20 w-7 h-7 rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-[#315BDB] border-[#315BDB] text-white'
                        : 'bg-black/60 border-white/25 text-white hover:bg-black/80'
                    } ${!status.canDownload || !zipEnabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    title={`Select ${file.display_name} for ZIP`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      disabled={!status.canDownload || !zipEnabled}
                      checked={status.canDownload && isChecked}
                      onChange={() => onToggleSelect(file.id)}
                      aria-label={`Select ${file.display_name} for ZIP download`}
                    />
                    {isChecked && <Check className="w-3.5 h-3.5" />}
                  </label>
                )}
                {onToggleFavorite && (
                  <button
                    type="button"
                    disabled={favoriteDisabled || favoriteBusyFileId === file.id}
                    aria-pressed={favoriteIds?.has(file.id) ?? false}
                    aria-label={
                      favoriteIds?.has(file.id)
                        ? `Remove ${file.display_name} from favorites`
                        : `Add ${file.display_name} to favorites`
                    }
                    title={favoriteIds?.has(file.id) ? 'Favorited' : 'Save to favorites'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(file.id);
                    }}
                    className={`absolute top-2.5 right-2.5 z-20 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center border transition-[transform,opacity,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                      favoriteIds?.has(file.id)
                        ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                        : 'bg-black/60 border-white/25 text-white hover:bg-black/80'
                    } ${favoriteDisabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Heart
                      className={`w-4 h-4 ${favoriteIds?.has(file.id) ? 'fill-current' : ''}`}
                    />
                  </button>
                )}
                {isVideo && (
                  <span className="absolute bottom-3 right-3 z-20 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center border border-white/20">
                    <Play className="w-3.5 h-3.5 ml-0.5" />
                  </span>
                )}
              </div>

              <div className="p-5 space-y-3 text-left">
                <div>
                  <h3 className="text-[1rem] font-semibold leading-[1.3] truncate text-[#24262B]">
                    {file.display_name}
                  </h3>
                  <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] truncate mt-0.5">
                    {file.original_filename}
                  </p>
                </div>

                <p
                  className={`text-[0.8125rem] font-normal leading-[1.4] truncate ${
                    status.canDownload ? 'text-[#345040]' : 'text-[#9A4229]'
                  }`}
                >
                  {status.label}
                </p>

                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#E7E5DF] tabular-nums">
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Format</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB] truncate">
                      {file.file_extension || 'FILE'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Size</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB] truncate">
                      {formatDeliverableBytes(file.file_size_bytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Version</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB] truncate">
                      V{file.version_number}
                    </div>
                  </div>
                </div>

                {renderCardActions(file)}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Mobile Clean Active Card (<768px) */}
      <div className="md:hidden">
        {(() => {
          const status = getDeliverableEffectiveStatus(activeFile);
          return (
            <div className="rounded-2xl overflow-hidden bg-white text-[#24262B] border border-white/80 shadow-xl">
              <div className="relative h-[220px] bg-[#14161A]">
                <AdaptiveDeliverableVisual file={activeFile} />
                {onToggleFavorite && (
                  <button
                    type="button"
                    disabled={favoriteDisabled || favoriteBusyFileId === activeFile.id}
                    aria-pressed={favoriteIds?.has(activeFile.id) ?? false}
                    aria-label={
                      favoriteIds?.has(activeFile.id)
                        ? `Remove ${activeFile.display_name} from favorites`
                        : `Add ${activeFile.display_name} to favorites`
                    }
                    onClick={() => onToggleFavorite(activeFile.id)}
                    className={`absolute top-3 right-3 z-20 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center border transition-[transform,opacity,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                      favoriteIds?.has(activeFile.id)
                        ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                        : 'bg-black/60 border-white/25 text-white hover:bg-black/80'
                    } ${favoriteDisabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <Heart
                      className={`w-4 h-4 ${favoriteIds?.has(activeFile.id) ? 'fill-current' : ''}`}
                    />
                  </button>
                )}
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <h3 className="text-[1rem] font-semibold truncate">{activeFile.display_name}</h3>
                  <p className="text-[0.75rem] text-[#5B5F68] truncate">
                    {activeFile.original_filename}
                  </p>
                </div>
                <div className="text-[0.8125rem] font-medium text-[#5B5F68]">
                  {status.label}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E7E5DF] tabular-nums">
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Format</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB]">
                      {activeFile.file_extension}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Size</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB]">
                      {formatDeliverableBytes(activeFile.file_size_bytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] text-[#5B5F68]">Version</div>
                    <div className="text-[0.8125rem] font-semibold text-[#315BDB]">
                      V{activeFile.version_number}
                    </div>
                  </div>
                </div>
                {renderCardActions(activeFile, true)}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Circular Arrow Stepper Bar (Patterns 3 & 4) */}
      {safeCount > 1 && (
        <div className="flex items-center justify-center gap-4 text-[#F6F3ED]">
          <button
            type="button"
            onClick={() => onChangeIndex((currentIdx - 1 + safeCount) % safeCount)}
            aria-label="Previous deliverable"
            className="w-11 h-11 rounded-full border border-white/25 flex items-center justify-center hover:border-white hover:bg-white/10 studio-transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-mono text-[0.8125rem] text-white/80 tabular-nums px-2">
            {String(currentIdx + 1).padStart(2, '0')} / {String(safeCount).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => onChangeIndex((currentIdx + 1) % safeCount)}
            aria-label="Next deliverable"
            className="w-11 h-11 rounded-full border border-white/25 flex items-center justify-center hover:border-white hover:bg-white/10 studio-transition"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Pattern 5 ("03 URBAN CULTURE"):
 * Dark matte charcoal 3-column architectural deliverable inspection stage with
 * left condensed metadata + bold numeric index & download actions, center 5-card tilted stack,
 * and right release verification rail.
 */
export function ClientDeliverablePerspectiveStack({
  files,
  activeIndex,
  onChangeIndex,
  busyFileId,
  favoriteIds,
  favoriteBusyFileId,
  favoriteDisabled,
  onToggleFavorite,
  onPreview,
  onDownload,
}: {
  files: ClientDeliverableItem[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  busyFileId: string | null;
  favoriteIds?: Set<string>;
  favoriteBusyFileId?: string | null;
  favoriteDisabled?: boolean;
  onToggleFavorite?: (fileId: string) => void;
  onPreview: (file: ClientDeliverableItem) => void;
  onDownload: (file: ClientDeliverableItem) => void;
}) {
  const prefersReduced = useReducedMotion();
  const safeCount = files.length;
  if (safeCount === 0) return null;

  const currentIdx = ((activeIndex % safeCount) + safeCount) % safeCount;
  const activeFile = files[currentIdx];
  const activeStatus = getDeliverableEffectiveStatus(activeFile);
  const isBusy = busyFileId === activeFile.id;
  const canPreview =
    Boolean(activeFile.preview_url) ||
    activeFile.mime_type.startsWith('image/') ||
    activeFile.mime_type.startsWith('video/') ||
    activeFile.mime_type === 'application/pdf';

  const slotAt = (offset: number) => {
    const idx = (currentIdx + offset + safeCount) % safeCount;
    return { file: files[idx], idx };
  };

  const upperFar = safeCount >= 5 ? slotAt(-2) : null;
  const upperNear = safeCount >= 3 ? slotAt(-1) : null;
  const lowerNear = safeCount >= 2 ? slotAt(1) : null;
  const lowerFar = safeCount >= 4 ? slotAt(2) : null;

  return (
    <div className="rounded-2xl bg-[#1F1F1F] text-[#F4F4F4] border border-white/10 p-6 sm:p-10 lg:p-12 overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Editorial Rail */}
        <div className="lg:col-span-3 flex lg:flex-col justify-between lg:h-[520px] gap-6">
          <div className="space-y-1.5">
            <div className="w-8 h-px bg-white/40 mb-2" />
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/65">
              {activeFile.file_extension || 'FILE'}
            </div>
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/65 tabular-nums">
              {formatDeliverableBytes(activeFile.file_size_bytes)}
            </div>
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/65 tabular-nums">
              VERSION {activeFile.version_number}
            </div>
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-[#9BB4FF] tabular-nums">
              {activeFile.sha256_checksum.slice(0, 12)}
            </div>
          </div>

          <div className="space-y-3 min-w-0">
            <div className="font-semibold text-[3rem] sm:text-[3.75rem] leading-none tracking-[-0.04em] text-white/85 tabular-nums">
              {String(currentIdx + 1).padStart(2, '0')}
            </div>
            <div className="w-10 h-px bg-white/45" />
            <h3 className="text-[1.25rem] sm:text-[1.5rem] font-semibold leading-[1.15] tracking-[-0.02em] break-words">
              {activeFile.display_name}
            </h3>
            <p className="text-[0.75rem] text-white/65 truncate">{activeFile.original_filename}</p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {onToggleFavorite && (
                <button
                  type="button"
                  disabled={favoriteDisabled || favoriteBusyFileId === activeFile.id}
                  aria-pressed={favoriteIds?.has(activeFile.id) ?? false}
                  onClick={() => onToggleFavorite(activeFile.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border px-3 py-2 text-[0.8125rem] font-semibold transition-[transform,opacity,background-color,color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                    favoriteIds?.has(activeFile.id)
                      ? 'bg-[#C94A5A] border-[#C94A5A] text-white'
                      : 'border-white/20 text-white hover:bg-white/10'
                  } ${favoriteDisabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${favoriteIds?.has(activeFile.id) ? 'fill-current' : ''}`}
                  />
                  <span>{favoriteIds?.has(activeFile.id) ? 'Favorited' : 'Favorite'}</span>
                </button>
              )}
              {canPreview && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onPreview(activeFile)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-white/20 px-3 py-2 text-[0.8125rem] font-semibold text-white hover:bg-white/10 studio-transition"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
              )}
              <button
                type="button"
                disabled={!activeStatus.canDownload || isBusy}
                onClick={() => onDownload(activeFile)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-semibold studio-transition ${
                  activeStatus.canDownload
                    ? 'bg-[#315BDB] text-white hover:bg-[#274BB8]'
                    : 'bg-white/10 text-white/50 cursor-not-allowed'
                }`}
              >
                {activeStatus.canDownload ? (
                  <Download className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBusy
                    ? 'Preparing...'
                    : activeStatus.canDownload
                      ? 'Download Original'
                      : 'Locked'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Center Vertical Perspective Stack */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div className="w-full max-w-[440px] flex flex-col items-center">
            {upperFar && (
              <button
                type="button"
                onClick={() => onChangeIndex(upperFar.idx)}
                aria-label={`Select ${upperFar.file.display_name}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(34deg) scale(0.84)' }
                }
                className="w-full h-16 sm:h-20 rounded-xl overflow-hidden border border-white/15 opacity-55 hover:opacity-85 transition-opacity -mb-3 relative z-10"
              >
                <AdaptiveDeliverableVisual file={upperFar.file} />
              </button>
            )}

            {upperNear && (
              <button
                type="button"
                onClick={() => onChangeIndex(upperNear.idx)}
                aria-label={`Select ${upperNear.file.display_name}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(22deg) scale(0.92)' }
                }
                className="w-full h-20 sm:h-24 rounded-xl overflow-hidden border border-white/20 opacity-80 hover:opacity-100 transition-opacity -mb-2 relative z-20"
              >
                <AdaptiveDeliverableVisual file={upperNear.file} />
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                canPreview ? onPreview(activeFile) : onDownload(activeFile)
              }
              aria-label={`Inspect ${activeFile.display_name}`}
              className="group relative z-30 w-full h-[270px] sm:h-[320px] rounded-xl overflow-hidden border border-white/30 shadow-[0_24px_60px_rgba(0,0,0,0.55)] bg-[#14161A] focus-visible:outline-2 focus-visible:outline-[#315BDB]"
            >
              <AdaptiveDeliverableVisual file={activeFile} />
              <span className="absolute top-3 right-3 z-20 p-2 rounded-lg bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                <Eye className="w-4 h-4" />
              </span>
            </button>

            {lowerNear && (
              <button
                type="button"
                onClick={() => onChangeIndex(lowerNear.idx)}
                aria-label={`Select ${lowerNear.file.display_name}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(-22deg) scale(0.92)' }
                }
                className="w-full h-20 sm:h-24 rounded-xl overflow-hidden border border-white/20 opacity-80 hover:opacity-100 transition-opacity -mt-2 relative z-20"
              >
                <AdaptiveDeliverableVisual file={lowerNear.file} />
              </button>
            )}

            {lowerFar && (
              <button
                type="button"
                onClick={() => onChangeIndex(lowerFar.idx)}
                aria-label={`Select ${lowerFar.file.display_name}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(-34deg) scale(0.84)' }
                }
                className="w-full h-16 sm:h-20 rounded-xl overflow-hidden border border-white/15 opacity-55 hover:opacity-85 transition-opacity -mt-3 relative z-10"
              >
                <AdaptiveDeliverableVisual file={lowerFar.file} />
              </button>
            )}
          </div>

          {safeCount > 1 && (
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                onClick={() => onChangeIndex((currentIdx - 1 + safeCount) % safeCount)}
                aria-label="Previous deliverable"
                className="w-10 h-10 rounded-full border border-white/25 text-white hover:bg-white/10 flex items-center justify-center"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-[0.75rem] text-white/75 tabular-nums">
                {String(currentIdx + 1).padStart(2, '0')} / {String(safeCount).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => onChangeIndex((currentIdx + 1) % safeCount)}
                aria-label="Next deliverable"
                className="w-10 h-10 rounded-full border border-white/25 text-white hover:bg-white/10 flex items-center justify-center"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Right Editorial Rail */}
        <div className="lg:col-span-3 flex lg:flex-col justify-between lg:items-end lg:text-right lg:h-[520px] gap-6">
          <div className="space-y-2">
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/65">
              {activeStatus.canDownload ? 'ORIGINAL UNLOCKED' : 'POLICY GATED'}
            </div>
            <div className="w-8 h-px bg-white/40 lg:ml-auto" />
          </div>

          <div className="hidden lg:flex items-center gap-4">
            <div className="w-px h-24 bg-white/30" />
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.2em] text-white/75 max-w-[125px] leading-relaxed">
              {activeStatus.label}
            </div>
          </div>

          <div className="space-y-1">
            {['BIT-IDENTICAL', 'SHA-256 VERIFIED', 'ZERO LOSS', 'CREOVIO VAULT'].map((word) => (
              <div
                key={word}
                className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/60"
              >
                {word}
              </div>
            ))}
            <div className="w-8 h-px bg-white/40 lg:ml-auto mt-2" />
          </div>
        </div>
      </div>
    </div>
  );
}
