import { useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Heart, ImageOff, Maximize2, Play } from 'lucide-react';
import { OSMO_MOTION } from '../../../styles/tokens';

export interface ShowcaseDeckItem {
  id: string;
  url: string;
  title: string;
  subtitle?: string | null;
  caption?: string | null;
  category?: string;
  badge?: string;
  isVideo?: boolean;
  metrics?: Array<{ label: string; value: string }>;
}

function AdaptiveCardVisual({
  url,
  alt,
  className = '',
}: {
  url?: string | null;
  alt: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  if (!url || errored) {
    return (
      <div className={`w-full h-full flex flex-col items-center justify-center bg-[#181A1F] text-[#9397A1] p-6 text-center ${className}`}>
        <ImageOff className="w-6 h-6 mb-2 opacity-60" />
        <span className="text-[0.75rem] font-medium leading-[1.35] truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#14161A] flex items-center justify-center ${className}`}>
      <img
        src={url}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-30 blur-2xl scale-110 pointer-events-none"
      />
      <img
        src={url}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className="relative z-10 w-full h-full object-contain transition-transform duration-500"
      />
    </div>
  );
}

/**
 * Pattern derived from Images 1, 2 & 4:
 * Overlapping 5-card fanned/coverflow carousel where the center card steps forward
 * with crisp typography, flanking cards recede symmetrically, and circular arrow buttons step through.
 */
interface FannedCoverFlowDeckProps {
  items: ShowcaseDeckItem[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onOpenItem?: (item: ShowcaseDeckItem, index: number) => void;
  variant?: 'gallery' | 'detail';
  accentColor?: string;
  favorites?: Record<string, boolean>;
  onToggleFavorite?: (id: string) => void;
  ctaLabel?: string;
}

export function FannedCoverFlowDeck({
  items,
  activeIndex,
  onChangeIndex,
  onOpenItem,
  variant = 'gallery',
  accentColor = '#315BDB',
  favorites,
  onToggleFavorite,
  ctaLabel = 'Inspect Frame',
}: FannedCoverFlowDeckProps) {
  const prefersReduced = useReducedMotion();
  const safeCount = items.length;
  if (safeCount === 0) return null;

  const currentIdx = ((activeIndex % safeCount) + safeCount) % safeCount;

  const getSlotStyle = (idx: number): {
    x: string;
    scale: number;
    opacity: number;
    zIndex: number;
    visible: boolean;
  } => {
    let diff = idx - currentIdx;
    if (safeCount > 2) {
      if (diff > safeCount / 2) diff -= safeCount;
      if (diff < -safeCount / 2) diff += safeCount;
    }

    if (diff === 0) {
      return { x: '0%', scale: 1, opacity: 1, zIndex: 30, visible: true };
    }
    if (diff === -1) {
      return { x: '-62%', scale: 0.86, opacity: 0.92, zIndex: 20, visible: true };
    }
    if (diff === 1) {
      return { x: '62%', scale: 0.86, opacity: 0.92, zIndex: 20, visible: true };
    }
    if (diff === -2) {
      return { x: '-116%', scale: 0.72, opacity: 0.68, zIndex: 10, visible: true };
    }
    if (diff === 2) {
      return { x: '116%', scale: 0.72, opacity: 0.68, zIndex: 10, visible: true };
    }
    return {
      x: diff < 0 ? '-150%' : '150%',
      scale: 0.6,
      opacity: 0,
      zIndex: 0,
      visible: false,
    };
  };

  const step = (delta: number) => {
    onChangeIndex((currentIdx + delta + safeCount) % safeCount);
  };

  const activeItem = items[currentIdx];

  return (
    <div className="space-y-7 select-none">
      {/* Desktop / Tablet 5-Slot Overlapping Coverflow Stage */}
      <div className="hidden md:flex relative h-[430px] lg:h-[470px] w-full items-center justify-center overflow-hidden">
        {items.map((item, idx) => {
          const slot = getSlotStyle(idx);
          const isActive = idx === currentIdx;
          const isFav = Boolean(favorites?.[item.id]);

          if (!slot.visible) return null;

          if (variant === 'detail') {
            return (
              <motion.div
                key={item.id}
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
                  if (isActive) {
                    onOpenItem?.(item, idx);
                  } else {
                    onChangeIndex(idx);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isActive) onOpenItem?.(item, idx);
                    else onChangeIndex(idx);
                  }
                }}
                className={`absolute w-[290px] lg:w-[320px] rounded-2xl overflow-hidden bg-white text-[#24262B] border transition-shadow cursor-pointer focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                  isActive
                    ? 'shadow-[0_26px_64px_rgba(0,0,0,0.34)] border-white/80'
                    : 'shadow-[0_14px_34px_rgba(0,0,0,0.22)] border-white/25'
                }`}
              >
                <div className="relative h-[195px] lg:h-[215px] overflow-hidden">
                  <AdaptiveCardVisual url={item.url} alt={item.title} />
                  {item.isVideo && (
                    <span className="absolute bottom-3 right-3 z-20 w-9 h-9 rounded-full bg-black/75 text-white flex items-center justify-center border border-white/20">
                      <Play className="w-4 h-4 ml-0.5" />
                    </span>
                  )}
                </div>

                <div className="p-5 space-y-3 text-left">
                  <div>
                    <h3 className="text-[1rem] font-semibold leading-[1.3] truncate text-[#24262B]">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] truncate mt-0.5">
                        {item.subtitle}
                      </p>
                    )}
                  </div>

                  {item.caption && (
                    <p className="text-[0.8125rem] font-normal leading-[1.45] text-[#5B5F68] line-clamp-2">
                      {item.caption}
                    </p>
                  )}

                  {item.metrics && item.metrics.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E7E5DF] tabular-nums">
                      {item.metrics.slice(0, 3).map((m) => (
                        <div key={m.label}>
                          <div className="text-[0.6875rem] text-[#5B5F68] truncate">{m.label}</div>
                          <div className="text-[0.8125rem] font-semibold text-[#315BDB] truncate">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E7E5DF] flex items-center justify-between gap-3">
                    <span className="text-[0.75rem] font-semibold text-[#24262B] truncate">
                      {item.badge || ctaLabel}
                    </span>
                    <span
                      style={{ backgroundColor: accentColor }}
                      className="w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0"
                    >
                      {item.isVideo ? (
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </div>
                </div>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={item.id}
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
                if (isActive) {
                  onOpenItem?.(item, idx);
                } else {
                  onChangeIndex(idx);
                }
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isActive) onOpenItem?.(item, idx);
                  else onChangeIndex(idx);
                }
              }}
              className={`absolute w-[285px] lg:w-[340px] h-[390px] lg:h-[430px] rounded-2xl overflow-hidden border cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
                isActive
                  ? 'border-white/40 shadow-[0_24px_60px_rgba(18,20,26,0.3)]'
                  : 'border-black/15 shadow-[0_14px_34px_rgba(18,20,26,0.16)]'
              }`}
            >
              <AdaptiveCardVisual url={item.url} alt={item.title} />

              <div
                aria-hidden="true"
                className={`absolute inset-0 z-10 transition-opacity duration-300 ${
                  isActive
                    ? 'bg-gradient-to-t from-black/85 via-black/25 to-transparent'
                    : 'bg-black/40 group-hover:bg-black/25'
                }`}
              />

              {item.isVideo && (
                <span className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-white/90 text-[#16181C] flex items-center justify-center shadow">
                  <Play className="w-3.5 h-3.5 ml-0.5" />
                </span>
              )}

              {onToggleFavorite && isActive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(item.id);
                  }}
                  aria-label={`Favorite ${item.title}`}
                  className="absolute top-3.5 right-3.5 z-30 min-h-[36px] px-2.5 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white text-[0.75rem] font-medium inline-flex items-center gap-1 hover:bg-black/85"
                >
                  <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current text-[#9BB4FF]' : ''}`} />
                  <span>{isFav ? 'Saved' : 'Save'}</span>
                </button>
              )}

              <div className="absolute inset-x-0 bottom-0 z-20 p-5 text-white space-y-2.5 text-left">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-[1rem] font-semibold leading-[1.3] truncate">
                    {item.title}
                  </h3>
                  {item.category && (
                    <span className="text-[0.6875rem] font-medium text-white/75 shrink-0">
                      {item.category}
                    </span>
                  )}
                </div>
                {item.caption && isActive && (
                  <p className="text-[0.8125rem] leading-[1.45] text-white/80 line-clamp-2">
                    {item.caption}
                  </p>
                )}
                {isActive && (
                  <div className="pt-1">
                    <span className="inline-flex items-center justify-center w-full rounded-full bg-white text-[#16181C] py-2 px-4 text-[0.8125rem] font-semibold">
                      {ctaLabel}
                    </span>
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Responsive Clean Card View for Mobile (<768px) */}
      <div className="md:hidden">
        <div
          onClick={() => onOpenItem?.(activeItem, currentIdx)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenItem?.(activeItem, currentIdx);
            }
          }}
          className="rounded-2xl overflow-hidden border border-current/15 bg-[#16181C] text-white shadow-lg"
        >
          <div className="relative h-[280px] sm:h-[320px]">
            <AdaptiveCardVisual url={activeItem.url} alt={activeItem.title} />
            <div className="absolute inset-x-0 bottom-0 z-20 p-4 bg-gradient-to-t from-black/85 via-black/35 to-transparent">
              <div className="text-[1rem] font-semibold truncate">{activeItem.title}</div>
              {activeItem.caption && (
                <p className="text-[0.8125rem] text-white/80 line-clamp-2 mt-0.5">
                  {activeItem.caption}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Circular Arrow Stepper Bar (Image 1 & 4 Pattern) */}
      {safeCount > 1 && (
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous showcase item"
            className="w-11 h-11 rounded-full border border-current/25 flex items-center justify-center hover:border-current hover:bg-current/5 transition-colors focus-visible:outline-2 focus-visible:outline-[#315BDB]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-[0.8125rem] font-medium opacity-75 tabular-nums px-2">
            {String(currentIdx + 1).padStart(2, '0')} / {String(safeCount).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next showcase item"
            className="w-11 h-11 rounded-full border border-current/25 flex items-center justify-center hover:border-current hover:bg-current/5 transition-colors focus-visible:outline-2 focus-visible:outline-[#315BDB]"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Pattern derived from Image 6 ("Atelier Arc"):
 * Panoramic horizontally curving perspective strip anchored cleanly below atmospheric heroes.
 */
export function PanoramicCurveStrip({
  items,
  onSelectItem,
}: {
  items: ShowcaseDeckItem[];
  onSelectItem?: (item: ShowcaseDeckItem, index: number) => void;
}) {
  const prefersReduced = useReducedMotion();
  const displayItems = items.slice(0, 5);
  if (displayItems.length === 0) return null;

  const getPerspectiveCardStyle = (idx: number, total: number): CSSProperties => {
    if (prefersReduced || total <= 1) return {};
    const mid = (total - 1) / 2;
    const offset = idx - mid;
    const rotateY = -offset * 12;
    const scaleY = 1 + Math.abs(offset) * 0.045;
    return {
      transform: `perspective(1100px) rotateY(${rotateY}deg) scaleY(${scaleY})`,
    };
  };

  return (
    <div className="w-full overflow-hidden pt-6 pb-2">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4 items-center max-w-6xl mx-auto px-4">
        {displayItems.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectItem?.(item, idx)}
            style={getPerspectiveCardStyle(idx, displayItems.length)}
            className={`group relative rounded-xl overflow-hidden border border-white/20 bg-[#16181C] aspect-[3/4] text-left transition-transform duration-300 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-[#315BDB] ${
              idx === 4 ? 'hidden md:block' : idx === 3 ? 'hidden sm:block' : ''
            }`}
          >
            <AdaptiveCardVisual url={item.url} alt={item.title} />
            <div className="absolute inset-x-0 bottom-0 z-20 p-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
              <div className="text-[0.8125rem] font-semibold text-white truncate">{item.title}</div>
              {item.category && (
                <div className="text-[0.6875rem] text-white/75 truncate">{item.category}</div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Pattern derived from Image 3 ("03 URBAN CULTURE"):
 * Dark architectural 3-column canvas with left condensed editorial index rail,
 * center vertical perspective-tilted card stack (2 above, 1 center focal, 2 below),
 * and right vertical studio cadence rail.
 */
export function VerticalPerspectiveStack({
  items,
  activeIndex,
  onChangeIndex,
  onOpenItem,
  disciplineLabel = 'GRAPHIC SYSTEM',
  subLines = ['POSTERS', 'PRINT', 'SOCIAL', 'MOCKUPS'],
  yearLabel = 'EST. 2026',
  sideStatement = 'MORE THAN A VISUAL',
  footerCadence = ['FORM', 'RHYTHM', 'GRID', 'CRAFT'],
}: {
  items: ShowcaseDeckItem[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onOpenItem?: (item: ShowcaseDeckItem, index: number) => void;
  disciplineLabel?: string;
  subLines?: string[];
  yearLabel?: string;
  sideStatement?: string;
  footerCadence?: string[];
}) {
  const prefersReduced = useReducedMotion();
  const safeCount = items.length;
  if (safeCount === 0) return null;

  const currentIdx = ((activeIndex % safeCount) + safeCount) % safeCount;
  const activeItem = items[currentIdx];

  const slotAt = (offset: number) => {
    const idx = (currentIdx + offset + safeCount) % safeCount;
    return { item: items[idx], idx };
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
            {subLines.map((line) => (
              <div
                key={line}
                className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/60"
              >
                {line}
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div className="font-semibold text-[3rem] sm:text-[3.75rem] leading-none tracking-[-0.04em] text-white/85 tabular-nums">
              {String(currentIdx + 1).padStart(2, '0')}
            </div>
            <div className="w-10 h-px bg-white/45" />
            <h3 className="text-[1.5rem] sm:text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.02em] uppercase">
              {activeItem.title}
            </h3>
            <p className="font-mono text-[0.6875rem] uppercase tracking-[0.16em] text-white/60">
              {activeItem.category || disciplineLabel}
            </p>
          </div>
        </div>

        {/* Center Vertical Perspective Stack */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div className="w-full max-w-[440px] flex flex-col items-center">
            {upperFar && (
              <button
                type="button"
                onClick={() => onChangeIndex(upperFar.idx)}
                aria-label={`View ${upperFar.item.title}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(34deg) scale(0.84)' }
                }
                className="w-full h-16 sm:h-20 rounded-xl overflow-hidden border border-white/15 opacity-55 hover:opacity-85 transition-opacity -mb-3 relative z-10"
              >
                <AdaptiveCardVisual url={upperFar.item.url} alt={upperFar.item.title} />
              </button>
            )}

            {upperNear && (
              <button
                type="button"
                onClick={() => onChangeIndex(upperNear.idx)}
                aria-label={`View ${upperNear.item.title}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(22deg) scale(0.92)' }
                }
                className="w-full h-20 sm:h-24 rounded-xl overflow-hidden border border-white/20 opacity-80 hover:opacity-100 transition-opacity -mb-2 relative z-20"
              >
                <AdaptiveCardVisual url={upperNear.item.url} alt={upperNear.item.title} />
              </button>
            )}

            {/* Focal Center Frame */}
            <button
              type="button"
              onClick={() => onOpenItem?.(activeItem, currentIdx)}
              aria-label={`Inspect ${activeItem.title} fullscreen`}
              className="group relative z-30 w-full h-[270px] sm:h-[320px] rounded-xl overflow-hidden border border-white/30 shadow-[0_24px_60px_rgba(0,0,0,0.55)] bg-[#14161A] focus-visible:outline-2 focus-visible:outline-[#315BDB]"
            >
              <AdaptiveCardVisual url={activeItem.url} alt={activeItem.title} />
              <span className="absolute top-3 right-3 z-20 p-2 rounded-lg bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                <Maximize2 className="w-4 h-4" />
              </span>
            </button>

            {lowerNear && (
              <button
                type="button"
                onClick={() => onChangeIndex(lowerNear.idx)}
                aria-label={`View ${lowerNear.item.title}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(-22deg) scale(0.92)' }
                }
                className="w-full h-20 sm:h-24 rounded-xl overflow-hidden border border-white/20 opacity-80 hover:opacity-100 transition-opacity -mt-2 relative z-20"
              >
                <AdaptiveCardVisual url={lowerNear.item.url} alt={lowerNear.item.title} />
              </button>
            )}

            {lowerFar && (
              <button
                type="button"
                onClick={() => onChangeIndex(lowerFar.idx)}
                aria-label={`View ${lowerFar.item.title}`}
                style={
                  prefersReduced
                    ? undefined
                    : { transform: 'perspective(900px) rotateX(-34deg) scale(0.84)' }
                }
                className="w-full h-16 sm:h-20 rounded-xl overflow-hidden border border-white/15 opacity-55 hover:opacity-85 transition-opacity -mt-3 relative z-10"
              >
                <AdaptiveCardVisual url={lowerFar.item.url} alt={lowerFar.item.title} />
              </button>
            )}
          </div>

          {safeCount > 1 && (
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                onClick={() => onChangeIndex((currentIdx - 1 + safeCount) % safeCount)}
                aria-label="Previous work"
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
                aria-label="Next work"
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
              {yearLabel}
            </div>
            <div className="w-8 h-px bg-white/40 lg:ml-auto" />
          </div>

          <div className="hidden lg:flex items-center gap-4">
            <div className="w-px h-24 bg-white/30" />
            <div className="font-mono text-[0.6875rem] uppercase tracking-[0.22em] text-white/70 max-w-[110px] leading-relaxed">
              {sideStatement}
            </div>
          </div>

          <div className="space-y-1">
            {footerCadence.map((word) => (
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
