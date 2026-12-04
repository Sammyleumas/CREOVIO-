import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { OSMO_MOTION } from '../../styles/tokens';

export interface BackgroundCarouselSlide {
  id: string;
  src: string;
  alt: string;
  label?: string;
}

export interface BackgroundCarouselProps {
  slides: readonly BackgroundCarouselSlide[];
  activeIndex?: number;
  paused?: boolean;
  intervalMs?: number;
  className?: string;
  onIndexChange?: (index: number) => void;
}

const SLIDE_CROSSFADE_DURATION = 1.05;
const SLIDE_DRIFT_DURATION = 6.5;

export function BackgroundCarousel({
  slides,
  activeIndex: controlledIndex,
  paused = false,
  intervalMs = 6000,
  className = '',
  onIndexChange,
}: BackgroundCarouselProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [internalIndex, setInternalIndex] = useState(0);

  const safeCount = slides.length;
  const isControlled = controlledIndex !== undefined;
  const rawIndex = isControlled ? controlledIndex : internalIndex;
  const currentIndex = safeCount > 0 ? ((rawIndex % safeCount) + safeCount) % safeCount : 0;

  useEffect(() => {
    if (safeCount <= 1 || paused || prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const nextIndex = (currentIndex + 1) % safeCount;
      if (!isControlled) {
        setInternalIndex(nextIndex);
      }
      onIndexChange?.(nextIndex);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [currentIndex, intervalMs, isControlled, onIndexChange, paused, prefersReducedMotion, safeCount]);

  if (safeCount === 0) {
    return null;
  }

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#16181C] ${className}`}
      aria-hidden="true"
    >
      {slides.map((slide, index) => {
        const isActive = index === currentIndex;
        return (
          <motion.div
            key={slide.id}
            className="absolute inset-0"
            initial={false}
            animate={{
              opacity: isActive ? 1 : 0,
              scale: prefersReducedMotion ? 1 : isActive ? 1 : 1.06,
            }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : {
                    opacity: {
                      duration: SLIDE_CROSSFADE_DURATION,
                      ease: OSMO_MOTION.easeExpo,
                    },
                    scale: {
                      duration: isActive ? SLIDE_DRIFT_DURATION : SLIDE_CROSSFADE_DURATION,
                      ease: OSMO_MOTION.easeHover,
                    },
                  }
            }
            style={{
              zIndex: isActive ? 1 : 0,
              willChange: 'transform, opacity',
            }}
          >
            <img
              src={slide.src}
              alt={slide.alt}
              loading={index === 0 ? 'eager' : 'lazy'}
              decoding="async"
              className="h-full w-full object-cover object-center select-none"
            />
          </motion.div>
        );
      })}

      {/* Atmospheric studio scrim for legible centered card & chrome across all photos */}
      <div
        className="absolute inset-0 z-10 backdrop-blur-[2px] bg-[#24262B]/44 dark:bg-[#16181C]/58"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(22, 24, 28, 0.22) 0%, rgba(22, 24, 28, 0.72) 100%)',
        }}
      />
    </div>
  );
}

export interface BackgroundCarouselControlsProps {
  slides: readonly BackgroundCarouselSlide[];
  activeIndex: number;
  paused: boolean;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onTogglePause: () => void;
}

export function BackgroundCarouselControls({
  slides,
  activeIndex,
  paused,
  onSelect,
  onPrev,
  onNext,
  onTogglePause,
}: BackgroundCarouselControlsProps) {
  if (slides.length <= 1) return null;
  const safeIdx = ((activeIndex % slides.length) + slides.length) % slides.length;
  const activeSlide = slides[safeIdx];

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 text-[#F6F3ED]"
      role="region"
      aria-label="Background showcase slideshow controls"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="osmo-eyebrow tabular-nums text-[#C5C8CE] shrink-0">
          {String(safeIdx + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
        </span>
        {activeSlide?.label && (
          <span className="truncate text-[0.8125rem] font-medium leading-[1.35] text-[#F6F3ED]/90">
            {activeSlide.label}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <div
          className="hidden sm:flex items-center gap-1 mr-1.5"
          role="tablist"
          aria-label="Showcase slides"
        >
          {slides.map((slide, index) => {
            const isActive = index === safeIdx;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Show slide ${index + 1}: ${slide.label ?? slide.alt}`}
                onClick={() => onSelect(index)}
                className="inline-flex items-center justify-center min-w-[28px] min-h-[44px] px-1 group"
              >
                <span
                  className={`block h-1.5 rounded-full studio-transition ${
                    isActive
                      ? 'w-7 bg-[#F6F3ED]'
                      : 'w-2.5 bg-[#F6F3ED]/38 group-hover:bg-[#F6F3ED]/72'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onPrev}
          aria-label="Previous showcase image"
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-white/18 bg-[#24262B]/65 text-[#F6F3ED] hover:bg-[#24262B]/90 backdrop-blur-md studio-transition"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onTogglePause}
          aria-label={paused ? 'Resume background slideshow' : 'Pause background slideshow'}
          aria-pressed={paused}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-white/18 bg-[#24262B]/65 text-[#F6F3ED] hover:bg-[#24262B]/90 backdrop-blur-md studio-transition"
        >
          {paused ? (
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          aria-label="Next showcase image"
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-white/18 bg-[#24262B]/65 text-[#F6F3ED] hover:bg-[#24262B]/90 backdrop-blur-md studio-transition"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
