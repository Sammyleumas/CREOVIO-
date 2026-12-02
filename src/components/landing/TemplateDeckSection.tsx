import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Layers } from 'lucide-react';
import { OsmoRotateButton, OsmoSplitText } from '../motion/OsmoMotion';
import { OSMO_MOTION, OSMO_TYPOGRAPHY } from '../../styles/tokens';
import type { ShowcaseDisciplineKey } from './RadialShowcaseDeck';

export interface TemplateShowcaseItem {
  key: ShowcaseDisciplineKey;
  indexLabel: string;
  label: string;
  headline: string;
  summary: string;
  formats: string;
  image: string;
  imageAlt: string;
  highlights: string[];
}

export const CREOVIO_TEMPLATES: TemplateShowcaseItem[] = [
  {
    key: 'photography',
    indexLabel: '01',
    label: 'Photography',
    headline: 'Editorial proof galleries with lossless RAW & TIFF handover',
    summary:
      'Present full shoots in curated masonry collections with EXIF specs, client favorite selections, and untouched original downloads.',
    formats: 'JPG · PNG · TIFF · RAW (DNG / CR3 / NEF / ARW)',
    image: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
    imageAlt: 'High-contrast architectural editorial photography gallery showcase',
    highlights: [
      'Full-bleed photographic hero & multi-album curation',
      'Client proofing selection & fullscreen lightbox',
      'Byte-identical original binary downloads via signed URLs',
    ],
  },
  {
    key: 'videography',
    indexLabel: '02',
    label: 'Videography',
    headline: 'Cinema screening room with frame-accurate timestamp notes',
    summary:
      'Deliver graded cuts inside a cinema theater presentation where clients leave time-coded feedback and download uncompressed masters.',
    formats: 'MP4 · MOV (PRORES) · MKV · WEBM',
    image: '/src/assets/images/showcase_videography_cinema_1795779083400.jpg',
    imageAlt: 'Cinema studio camera rig and atmospheric film screening room',
    highlights: [
      'Separate streaming preview proxy vs. untouched master file',
      'Click-to-comment timestamp markers on every cut version',
      'Unlock ProRes & 4K masters only after approval and payment',
    ],
  },
  {
    key: 'graphic_design',
    indexLabel: '03',
    label: 'Graphic Design',
    headline: 'Pinned canvas annotations & side-by-side version diffs',
    summary:
      'Collect exact spatial feedback directly on posters, packaging, and social campaigns without ambiguous email threads.',
    formats: 'PSD · AI · PDF · SVG · PNG · JPEG',
    image: '/src/assets/images/showcase_graphic_poster_1795779084859.jpg',
    imageAlt: 'Swiss editorial graphic design poster exhibition showcase',
    highlights: [
      'Version-locked X/Y annotation pins across V1, V2, V3',
      'Before-and-after revision comparison slider',
      'Enforce revision round limits cleanly on the backend',
    ],
  },
  {
    key: 'brand_identity',
    indexLabel: '04',
    label: 'Brand Identity',
    headline: 'Interactive 3D emblem stage, color specs & guidelines PDF',
    summary:
      'Turn brand handovers into an executive digital brand book featuring clear-space construction grids, HEX/CMYK palettes, and vector packs.',
    formats: 'AI · EPS · SVG · PDF · PSD',
    image: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
    imageAlt: 'Luxury matte obsidian and ivory brand stationery presentation',
    highlights: [
      'Interactive 3D logo & packaging preview stage',
      'Primary/secondary logo lockups & copyable HEX palettes',
      'One-click brand kit archive unlocked upon sign-off',
    ],
  },
  {
    key: 'web_design_dev',
    indexLabel: '05',
    label: 'Web Design & Dev',
    headline: 'Desktop, tablet & mobile staging frames with source handover',
    summary:
      'Showcase responsive builds in interactive device frames alongside live staging links, design tokens, and SHA-256 verified source ZIPs.',
    formats: 'ZIP · HTML · CSS · JS · PDF DOCS',
    image: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
    imageAlt: 'Laptop displaying interactive 3D web design landing page over sculpted backdrop',
    highlights: [
      'Synchronized desktop, tablet, and mobile viewport mockups',
      'Interactive staging URL preview & technical handover notes',
      'Paystack final invoice gate before source archive release',
    ],
  },
];

interface TemplateDeckSectionProps {
  activeTemplate: ShowcaseDisciplineKey;
  onSelectTemplate: (key: ShowcaseDisciplineKey) => void;
  onUseTemplate: () => void;
}

export function TemplateDeckSection({
  activeTemplate,
  onSelectTemplate,
  onUseTemplate,
}: TemplateDeckSectionProps) {
  const prefersReduced = useReducedMotion();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activeIndex = Math.max(
    0,
    CREOVIO_TEMPLATES.findIndex((t) => t.key === activeTemplate)
  );
  const current = CREOVIO_TEMPLATES[activeIndex] ?? CREOVIO_TEMPLATES[0];

  const handleStep = (delta: number) => {
    const nextIdx = (activeIndex + delta + CREOVIO_TEMPLATES.length) % CREOVIO_TEMPLATES.length;
    onSelectTemplate(CREOVIO_TEMPLATES[nextIdx].key);
  };

  // Compute relative circular distance for Osmo's Flick Cards stack
  const getDeckTransform = (idx: number) => {
    const total = CREOVIO_TEMPLATES.length;
    let diff = idx - activeIndex;
    if (diff > total / 2) diff -= total;
    if (diff < -total / 2) diff += total;

    if (diff === 0) {
      return { x: '0%', y: '0%', rotate: 0, scale: 1, opacity: 1, zIndex: 30 };
    }
    if (diff === 1) {
      return { x: '11%', y: '4%', rotate: 4, scale: 0.92, opacity: 0.9, zIndex: 20 };
    }
    if (diff === -1) {
      return { x: '-11%', y: '4%', rotate: -4, scale: 0.92, opacity: 0.9, zIndex: 20 };
    }
    if (diff > 1) {
      return { x: '20%', y: '7%', rotate: 8, scale: 0.84, opacity: 0.5, zIndex: 10 };
    }
    return { x: '-20%', y: '7%', rotate: -8, scale: 0.84, opacity: 0.5, zIndex: 10 };
  };

  return (
    <section
      id="templates"
      className="border-y border-[var(--osmo-border)] bg-[var(--osmo-surface)] text-[var(--osmo-text)] osmo-transition overflow-hidden"
    >
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 py-20 lg:py-28">
        {/* Header + Interactive Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="max-w-2xl space-y-4">
            <div className="osmo-eyebrow text-[var(--osmo-accent)]">
              Unified Presentation Engine
            </div>
            <OsmoSplitText
              as="h2"
              text="Five specialized templates, one delivery workflow"
              className={OSMO_TYPOGRAPHY.sectionDisplay}
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[6px] bg-[var(--osmo-bg)] border border-[var(--osmo-border)]"
            role="tablist"
            aria-label="Creative project templates"
          >
            {CREOVIO_TEMPLATES.map((tpl) => {
              const isActive = tpl.key === activeTemplate;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectTemplate(tpl.key)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-[4px] font-osmo-display font-medium text-[0.875rem] tracking-[-0.01em] osmo-transition whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#315BDB] text-white'
                      : 'text-[var(--osmo-text-muted)] hover:text-[var(--osmo-text)]'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stacked Tilted Card Deck + Editorial Spec Panel */}
        <div className="mt-14 lg:mt-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Osmo Flick Cards Stack */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="relative w-full max-w-[660px] h-[270px] sm:h-[380px] lg:h-[430px] flex items-center justify-center">
              {CREOVIO_TEMPLATES.map((tpl, idx) => {
                const pos = getDeckTransform(idx);
                const isActive = idx === activeIndex;
                const isBroken = Boolean(failedImages[tpl.key]);

                return (
                  <motion.button
                    key={tpl.key}
                    type="button"
                    data-cursor={isActive ? 'Active' : 'Preview'}
                    aria-label={`Select ${tpl.label} template`}
                    onClick={() => onSelectTemplate(tpl.key)}
                    animate={{
                      x: pos.x,
                      y: pos.y,
                      rotate: pos.rotate,
                      scale: pos.scale,
                      opacity: pos.opacity,
                    }}
                    transition={{
                      duration: prefersReduced ? 0 : 0.6,
                      ease: OSMO_MOTION.ease,
                    }}
                    style={{ zIndex: pos.zIndex }}
                    className={`absolute inset-x-4 sm:inset-x-8 top-2 bottom-2 rounded-[12px] overflow-hidden border text-left p-2 bg-[#201D1D] shadow-[0_20px_50px_rgba(21,19,19,0.22)] ${
                      isActive
                        ? 'border-[#315BDB] ring-1 ring-[#315BDB]/45'
                        : 'border-white/12 cursor-pointer'
                    }`}
                  >
                    <div className="relative w-full h-full rounded-[8px] overflow-hidden bg-[#151313] flex items-center justify-center">
                      {isBroken ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-[#B8B8B8]">
                          <Layers className="w-8 h-8 mb-2 text-[#9BB4FF]" />
                          <span className="font-osmo-display text-[1rem]">{tpl.label}</span>
                        </div>
                      ) : (
                        <img
                          src={tpl.image}
                          alt={tpl.imageAlt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [tpl.key]: true }))
                          }
                          className="w-full h-full object-contain"
                        />
                      )}

                      {/* Subtle dark scrim for non-active cards */}
                      {!isActive && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-[#151313]/55 osmo-transition"
                        />
                      )}

                      {/* Crisp bottom index overlay inside card frame */}
                      <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#151313]/90 via-[#151313]/45 to-transparent flex items-center justify-between gap-4">
                        <span className="font-osmo-display font-medium text-[0.9375rem] text-[#F4F4F4]">
                          {tpl.label}
                        </span>
                        <span className="osmo-eyebrow text-[#DCE5F8] tabular-nums">
                          {tpl.indexLabel} / 05
                        </span>
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Deck Controls */}
            <div className="mt-6 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                aria-label="Previous template"
                className="w-11 h-11 rounded-[4px] border border-[var(--osmo-border)] bg-[var(--osmo-bg)] hover:bg-[#315BDB] hover:text-white hover:border-[#315BDB] flex items-center justify-center osmo-transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="osmo-eyebrow tabular-nums text-[var(--osmo-text-muted)] px-2">
                {current.indexLabel} &mdash; 05
              </span>
              <button
                type="button"
                onClick={() => handleStep(1)}
                aria-label="Next template"
                className="w-11 h-11 rounded-[4px] border border-[var(--osmo-border)] bg-[var(--osmo-bg)] hover:bg-[#315BDB] hover:text-white hover:border-[#315BDB] flex items-center justify-center osmo-transition"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right: Active Template Details */}
          <div className="lg:col-span-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.key}
                initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: prefersReduced ? 0 : 0.35, ease: OSMO_MOTION.ease }}
                className="rounded-[16px] border border-[var(--osmo-border)] bg-[var(--osmo-bg)] p-7 sm:p-9 flex flex-col justify-between gap-7"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="osmo-eyebrow text-[var(--osmo-accent)]">
                      {current.label}
                    </span>
                    <span className="osmo-eyebrow text-[var(--osmo-text-dim)] tabular-nums">
                      {current.formats}
                    </span>
                  </div>

                  <h3 className={OSMO_TYPOGRAPHY.cardHeading}>{current.headline}</h3>

                  <p className={`${OSMO_TYPOGRAPHY.bodyParagraph} text-[var(--osmo-text-muted)]`}>
                    {current.summary}
                  </p>

                  <ul className="space-y-3 pt-3 border-t border-[var(--osmo-border)]">
                    {current.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-3 font-osmo-sans text-[0.9375rem] leading-[1.45] text-[var(--osmo-text)]"
                      >
                        <span className="mt-1 w-5 h-5 rounded-[3px] bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[var(--osmo-accent)] flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-[var(--osmo-border)] flex flex-wrap items-center justify-between gap-4">
                  <span className="osmo-eyebrow text-[var(--osmo-text-dim)]">
                    Auto-fits uploaded media
                  </span>
                  <OsmoRotateButton
                    variant="cobalt"
                    size="md"
                    label="Use Template"
                    icon={<ArrowRight className="w-4 h-4" />}
                    onClick={onUseTemplate}
                  />
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
