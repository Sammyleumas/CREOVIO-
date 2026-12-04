import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { TemplatePreviewVisual } from '../websites/TemplatePreviewVisual';
import { OSMO_MOTION } from '../../styles/tokens';

export type ShowcaseDisciplineKey =
  | 'photography'
  | 'videography'
  | 'graphic_design'
  | 'brand_identity'
  | 'web_design_dev';

interface OrbitCardItem {
  id: string;
  discipline: ShowcaseDisciplineKey;
  title: string;
  tag: string;
  image: string;
  alt: string;
}

const ORBIT_ITEMS: OrbitCardItem[] = [
  {
    id: 'photo-1',
    discipline: 'photography',
    title: 'Editorial Proof Gallery',
    tag: 'RAW · TIFF',
    image: '/assets/aistudio/dde4e9511f05882db4262091159e0726_cedf755f.jpg',
    alt: 'Monochrome upward architectural photography perspective',
  },
  {
    id: 'video-1',
    discipline: 'videography',
    title: 'Cinema Screening Room',
    tag: '4K · PRORES',
    image: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
    alt: 'Cinema camera monitor displaying live stage screening cut',
  },
  {
    id: 'graphic-1',
    discipline: 'graphic_design',
    title: 'Pinned Poster Canvas',
    tag: 'PSD · PDF',
    image: '/src/assets/images/poster_campaign_showcase_1796375888583.jpg',
    alt: 'Swiss-modernist cobalt and cream exhibition posters mounted on architectural gallery wall',
  },
  {
    id: 'brand-1',
    discipline: 'brand_identity',
    title: 'Identity Brand Book',
    tag: 'AI · SVG',
    image: '/src/assets/images/brand_identity_stationery_1796375889886.jpg',
    alt: 'Luxury charcoal brand book, cobalt foil business cards, and brass seal on travertine stone',
  },
  {
    id: 'web-1',
    discipline: 'web_design_dev',
    title: 'Interactive Web Showcase',
    tag: 'UI · LIVE',
    image: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
    alt: 'Laptop presenting interactive 3D web design landing experience',
  },
  {
    id: 'web-2',
    discipline: 'web_design_dev',
    title: 'Full-Stack Build Stage',
    tag: 'TSX · ZIP',
    image: '/assets/aistudio/57b8ee1a9a9adb3616fb56daf9eba43e_af91e3ab.jpg',
    alt: 'Web developer dual-screen engineering and project status workstation',
  },
  {
    id: 'video-2',
    discipline: 'videography',
    title: 'Director Monitor Rig',
    tag: 'BTS · LOG',
    image: '/assets/aistudio/600b78a21af6a6cd06a86caf3fdc18e4_a5b1a98f.jpg',
    alt: 'Cinema rig operator framing full ensemble coverage with monitor',
  },
  {
    id: 'photo-2',
    discipline: 'photography',
    title: 'Fine Art & Location',
    tag: 'DNG · 16-BIT',
    image: '/assets/aistudio/49940f1070f586f072dfe219aa6953f4_b368b529.jpg',
    alt: 'Blue-hour desert moonrise framed inside canyon arch and juniper',
  },
];

// Duplicate once around the full 360-degree ring (16 slots) so the upper arc is always populated smoothly.
const RING_SLOTS = [...ORBIT_ITEMS, ...ORBIT_ITEMS];

interface RadialShowcaseDeckProps {
  onSelectDiscipline: (discipline: ShowcaseDisciplineKey) => void;
}

export function RadialShowcaseDeck({ onSelectDiscipline }: RadialShowcaseDeckProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setInView(entries[0].isIntersecting);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="relative w-full overflow-hidden pt-4 sm:pt-8 select-none">
      {/* Desktop / Tablet Semicircular Radial Orbit (Osmo .radial-marquee pattern) */}
      <div
        className="hidden sm:block relative mx-auto w-full max-w-[1380px] h-[360px] md:h-[420px] lg:h-[480px] overflow-hidden"
        style={{
          WebkitMaskImage: 'linear-gradient(to bottom, #000 72%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, #000 72%, transparent 100%)',
        }}
      >
        <motion.div
          initial={prefersReduced ? false : { rotate: -18, opacity: 0 }}
          animate={{ rotate: 0, opacity: 1 }}
          transition={{ duration: prefersReduced ? 0 : 1.4, ease: OSMO_MOTION.easeExpo }}
          className="absolute left-1/2 top-[110px] md:top-[125px] lg:top-[140px] -translate-x-1/2 w-[720px] h-[720px] md:w-[880px] md:h-[880px] lg:w-[1040px] lg:h-[1040px] [--orbit-r:340px] md:[--orbit-r:420px] lg:[--orbit-r:500px]"
        >
          {/* Matched circular architectural guide ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-[var(--osmo-border)] opacity-85"
          />

          <div
            className="w-full h-full relative animate-osmo-orbit"
            style={{
              animationPlayState: prefersReduced || !inView ? 'paused' : 'running',
            }}
          >
            {RING_SLOTS.map((item, idx) => {
              const angle = (360 / RING_SLOTS.length) * idx;
              const key = `${item.id}-${idx}`;
              const isBroken = Boolean(failedImages[key]);

              return (
                <div
                  key={key}
                  className="absolute left-1/2 top-1/2 w-[210px] md:w-[245px] lg:w-[275px]"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(calc(-1 * var(--orbit-r)))`,
                  }}
                >
                  <button
                    type="button"
                    data-cursor="Explore"
                    onClick={() => onSelectDiscipline(item.discipline)}
                    className="group w-full text-left rounded-[6px] bg-[#201D1D] text-[#F4F4F4] p-1.5 border border-white/10 shadow-[0_14px_32px_rgba(21,19,19,0.18)] hover:border-[#4D74EA] hover:-translate-y-1 osmo-transition focus-visible:outline-2 focus-visible:outline-[#315BDB]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[3px] bg-[#312E2E]">
                      {!item.image || isBroken ? (
                        <TemplatePreviewVisual
                          template={{ type: item.discipline, name: item.title }}
                        />
                      ) : (
                        <img
                          src={item.image}
                          alt={item.alt}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [key]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-[1.04] osmo-transition"
                        />
                      )}
                    </div>
                    <div className="px-2.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="font-osmo-display font-medium text-[0.8125rem] tracking-[-0.015em] text-[#F4F4F4] truncate">
                        {item.title}
                      </span>
                      <span className="osmo-eyebrow text-[#817F7F] group-hover:text-[#9BB4FF] shrink-0 osmo-transition">
                        {item.tag}
                      </span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>

      {/* Responsive Clean Horizontal / Stacked Deck on Narrow Mobile (<640px) */}
      <div className="sm:hidden grid grid-cols-2 gap-3 px-1 pb-2">
        {ORBIT_ITEMS.map((item) => {
          const isBroken = Boolean(failedImages[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectDiscipline(item.discipline)}
              className="text-left rounded-[6px] bg-[#201D1D] text-[#F4F4F4] p-1.5 border border-white/10 shadow-[0_8px_20px_rgba(21,19,19,0.14)]"
            >
              <div className="aspect-[16/10] w-full overflow-hidden rounded-[3px] bg-[#312E2E]">
                {!item.image || isBroken ? (
                  <TemplatePreviewVisual
                    template={{ type: item.discipline, name: item.title }}
                  />
                ) : (
                  <img
                    src={item.image}
                    alt={item.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                    }
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="px-2 py-2 space-y-1">
                <div className="font-osmo-display font-medium text-[0.8125rem] leading-tight text-[#F4F4F4] truncate">
                  {item.title}
                </div>
                <div className="osmo-eyebrow text-[#817F7F]">{item.tag}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
