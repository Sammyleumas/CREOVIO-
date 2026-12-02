import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageOff,
  X,
} from 'lucide-react';
import type {
  PublicWebsitePayload,
  WebsiteLayoutSettings,
  WebsiteMediaRecord,
  WebsiteMediaRole,
  WebsiteThemeSettings,
} from '../../../types/websiteBuilder';
import { getFontFamilyCss } from '../../../lib/websiteTemplates';

export interface TemplateRenderProps {
  payload: PublicWebsitePayload;
  isPreview?: boolean;
}

export function sanitizeHrefUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeHttpsIframeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function formatBytesCompact(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function pickMediaByRoles(
  media: WebsiteMediaRecord[],
  sectionId: string | undefined,
  roles: WebsiteMediaRole[]
): WebsiteMediaRecord[] {
  const roleSet = new Set(roles);
  const sectionMatches = sectionId
    ? media.filter((m) => m.section_id === sectionId && roleSet.has(m.media_role))
    : [];
  if (sectionMatches.length > 0) return sectionMatches;
  return media.filter((m) => roleSet.has(m.media_role));
}

export function getContainerWidthClass(width: WebsiteLayoutSettings['contentWidth']): string {
  switch (width) {
    case 'narrow':
      return 'max-w-4xl';
    case 'wide':
      return 'max-w-[1360px]';
    default:
      return 'max-w-6xl';
  }
}

export function getSectionPaddingClass(spacing: WebsiteLayoutSettings['sectionSpacing']): string {
  switch (spacing) {
    case 'compact':
      return 'py-8 sm:py-10';
    case 'airy':
      return 'py-16 sm:py-24';
    default:
      return 'py-12 sm:py-16';
  }
}

export function getAspectRatioClass(ratio: WebsiteLayoutSettings['imageAspectRatio']): string {
  switch (ratio) {
    case '16:9':
      return 'aspect-video';
    case '4:3':
      return 'aspect-[4/3]';
    case '1:1':
      return 'aspect-square';
    case '3:4':
      return 'aspect-[3/4]';
    default:
      return '';
  }
}

export function getGridColsClass(cols: WebsiteLayoutSettings['columns']): string {
  switch (cols) {
    case 2:
      return 'grid-cols-1 md:grid-cols-2';
    case 4:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    default:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
  }
}

export function getContrastInkColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.56 ? '#24262B' : '#FFFFFF';
}

export function buildThemeSurfaceProps(theme: WebsiteThemeSettings) {
  return {
    rootStyle: {
      backgroundColor: theme.backgroundColor,
      color: theme.textColor,
      fontFamily: getFontFamilyCss(theme.bodyFont),
    },
    headingStyle: {
      fontFamily: getFontFamilyCss(theme.headingFont),
      color: theme.textColor,
    },
    surfaceStyle: {
      backgroundColor: theme.surfaceColor,
      color: theme.textColor,
    },
    buttonStyle:
      theme.buttonStyle === 'outline'
        ? {
            border: `1px solid ${theme.primaryColor}`,
            color: theme.primaryColor,
            backgroundColor: 'transparent',
          }
        : theme.buttonStyle === 'minimal'
          ? {
              color: theme.primaryColor,
              backgroundColor: 'transparent',
              textDecoration: 'underline',
            }
          : {
              backgroundColor: theme.accentColor,
              color: getContrastInkColor(theme.accentColor),
            },
  };
}

interface SafeMediaImageProps {
  src?: string | null;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  fitMode?: 'adaptive' | 'cover' | 'contain';
  maxNaturalHeightClass?: string;
  frameClassName?: string;
  labelFallback?: string;
}

export function SafeMediaImage({
  src,
  fallbackSrc,
  alt,
  className,
  aspectClass = '',
  fitMode = 'adaptive',
  maxNaturalHeightClass = 'max-h-[75vh]',
  frameClassName = '',
  labelFallback,
}: SafeMediaImageProps) {
  const [errored, setErrored] = useState(false);
  const activeSrc = !errored && src ? src : fallbackSrc;
  const hasFixedAspect = Boolean(aspectClass);

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-black/5 dark:bg-white/5 text-current/60 p-6 text-center ${
          aspectClass || 'min-h-[200px]'
        } ${frameClassName}`}
      >
        <ImageOff className="w-6 h-6 opacity-50" />
        <span className="text-[0.75rem] font-medium leading-[1.35]">
          {labelFallback || alt || 'Media preview'}
        </span>
      </div>
    );
  }

  const resolvedImgClass =
    className ||
    (hasFixedAspect
      ? fitMode === 'contain'
        ? 'w-full h-full object-contain'
        : 'w-full h-full object-cover'
      : `w-full h-auto ${maxNaturalHeightClass} object-contain block mx-auto`);

  const containerBg =
    !hasFixedAspect || fitMode === 'contain'
      ? 'bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-center'
      : '';

  return (
    <div className={`overflow-hidden ${aspectClass} ${containerBg} ${frameClassName}`}>
      <img
        src={activeSrc}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => {
          if (!errored && fallbackSrc && activeSrc !== fallbackSrc) {
            setErrored(true);
          }
        }}
        className={resolvedImgClass}
      />
    </div>
  );
}

export interface LightboxItem {
  id: string;
  url: string;
  title: string;
  caption?: string | null;
}

interface FullscreenLightboxProps {
  items: LightboxItem[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigateIndex: (index: number) => void;
  favorites?: Record<string, boolean>;
  onToggleFavorite?: (id: string) => void;
}

export function FullscreenLightbox({
  items,
  activeIndex,
  onClose,
  onNavigateIndex,
  favorites,
  onToggleFavorite,
}: FullscreenLightboxProps) {
  useEffect(() => {
    if (activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && items.length > 1) {
        onNavigateIndex((activeIndex + 1) % items.length);
      }
      if (e.key === 'ArrowLeft' && items.length > 1) {
        onNavigateIndex((activeIndex - 1 + items.length) % items.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, items.length, onClose, onNavigateIndex]);

  if (activeIndex === null || !items[activeIndex]) return null;
  const current = items[activeIndex];
  const isFav = Boolean(favorites?.[current.id]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16181C]/95 text-[#F6F3ED] flex flex-col justify-between p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen media viewer"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#9397A1] tabular-nums">
            {activeIndex + 1} / {items.length}
          </div>
          <div className="text-[1rem] font-semibold leading-[1.35] truncate">{current.title}</div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(current.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0 transition-colors ${
                isFav
                  ? 'border-[#315BDB] bg-[#315BDB] text-white'
                  : 'border-white/20 bg-white/5 text-[#F6F3ED] hover:bg-white/10'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              <span>{isFav ? 'Shortlisted' : 'Favorite'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-white/20 bg-white/5 hover:bg-white/10"
            aria-label="Close fullscreen viewer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onNavigateIndex((activeIndex - 1 + items.length) % items.length)}
            className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full border border-white/20 bg-black/50 hover:bg-black/80"
            aria-label="Previous plate"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={current.url}
          alt={current.title}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full object-contain rounded-lg"
        />

        {items.length > 1 && (
          <button
            type="button"
            onClick={() => onNavigateIndex((activeIndex + 1) % items.length)}
            className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full border border-white/20 bg-black/50 hover:bg-black/80"
            aria-label="Next plate"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {current.caption && (
        <div className="text-center text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE] max-w-2xl mx-auto">
          {current.caption}
        </div>
      )}
    </div>
  );
}
