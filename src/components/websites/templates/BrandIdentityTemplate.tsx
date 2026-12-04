import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Box,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Mail,
} from 'lucide-react';
import { hexToRgbString } from '../../../lib/websiteTemplates';
import type { BrandColorSwatch } from '../../../types/websiteBuilder';
import {
  FullscreenLightbox,
  SafeMediaImage,
  buildThemeSurfaceProps,
  formatBytesCompact,
  getAspectRatioClass,
  getContainerWidthClass,
  getSectionPaddingClass,
  pickMediaByRoles,
  sanitizeHrefUrl,
  type LightboxItem,
  type TemplateRenderProps,
} from './templateUtils';
import { FannedCoverFlowDeck, type ShowcaseDeckItem } from './SignatureShowcaseDecks';

function OptionalBrandEmblem3D({ accentColor }: { accentColor: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;

    try {
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 260;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(0, 0.2, 4.4);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const group = new THREE.Group();
      const ringGeo = new THREE.TorusKnotGeometry(0.95, 0.24, 120, 24);
      const ringMat = new THREE.MeshStandardMaterial({
        color: '#24262B',
        metalness: 0.72,
        roughness: 0.24,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      group.add(ring);

      const coreGeo = new THREE.OctahedronGeometry(0.45, 0);
      const coreMat = new THREE.MeshStandardMaterial({
        color: accentColor || '#315BDB',
        metalness: 0.45,
        roughness: 0.35,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      group.add(core);

      scene.add(group);

      const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.2);
      keyLight.position.set(3, 4, 5);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(accentColor || '#315BDB', 1.1);
      fillLight.position.set(-4, -2, 3);
      scene.add(fillLight);

      scene.add(new THREE.AmbientLight('#FFFFFF', 0.85));

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        group.rotation.y += 0.0065;
        group.rotation.x = Math.sin(Date.now() * 0.0008) * 0.15;
        renderer?.render(scene, camera);
      };
      animate();

      const onResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || 320;
        const h = container.clientHeight || 260;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', onResize);
        ringGeo.dispose();
        ringMat.dispose();
        coreGeo.dispose();
        coreMat.dispose();
        renderer?.dispose();
      };
    } catch {
      setWebglFailed(true);
      return () => {
        cancelAnimationFrame(rafId);
      };
    }
  }, [accentColor]);

  if (webglFailed) {
    return (
      <div className="h-64 rounded-2xl border border-current/15 flex flex-col items-center justify-center p-6 text-center">
        <Box className="w-8 h-8 opacity-50 mb-2" />
        <span className="text-[0.8125rem] font-normal leading-[1.5] opacity-65">3D Brand Emblem Specimen</span>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="h-64 w-full rounded-2xl border border-current/10 bg-black/[0.03]"
      aria-label="Interactive 3D brand emblem preview"
    />
  );
}

export function BrandIdentityTemplate({ payload }: TemplateRenderProps) {
  const { theme_settings, layout_settings, brand_profile, sections, media, studio, project } =
    payload;
  const themeFx = buildThemeSurfaceProps(theme_settings);
  const containerClass = getContainerWidthClass(layout_settings.contentWidth);
  const padClass = getSectionPaddingClass(layout_settings.sectionSpacing);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [appsView, setAppsView] = useState<'deck' | 'grid'>('deck');
  const [appsDeckIdx, setAppsDeckIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [lightboxPool, setLightboxPool] = useState<LightboxItem[]>([]);

  const primaryLogos = pickMediaByRoles(media, undefined, ['logo_primary']);
  const secondaryLogos = pickMediaByRoles(media, undefined, ['logo_secondary']);
  const brandMarks = pickMediaByRoles(media, undefined, ['brand_mark']);
  const patterns = pickMediaByRoles(media, undefined, ['brand_pattern']);
  const mockups = pickMediaByRoles(media, undefined, ['mockup', 'gallery']);
  const guidelinesDocs = pickMediaByRoles(media, undefined, ['brand_guideline']);

  const handleCopyHex = (hex: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      setTimeout(() => setCopiedHex(null), 1600);
    }
  };

  return (
    <div style={themeFx.rootStyle} className="min-h-screen transition-colors">
      <header className="border-b border-current/10">
        <div
          className={`mx-auto ${containerClass} px-6 py-4 flex items-center justify-between gap-4`}
        >
          <span className="text-[0.875rem] font-medium leading-[1.25]">
            {brand_profile.studioName || studio.name}
          </span>
          <span className="text-[0.75rem] font-medium leading-[1.35] opacity-65">Brand Guidelines Book</span>
        </div>
      </header>

      <main>
        {sections
          .filter((sec) => sec.is_visible !== false)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((section) => {
            const content = section.section_content || {};

            if (section.section_type === 'brand_hero') {
              const show3d = Boolean(content.enableOptional3dEmblem);
              const heroUrl =
                primaryLogos[0]?.file?.preview_url ||
                mockups[0]?.file?.preview_url ||
                project.cover_image_url ||
                '';

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center`}
                  >
                    <div className="lg:col-span-7 space-y-5">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        {String(content.kicker || 'Brand Identity Presentation')}
                      </div>
                      <h1
                        className="font-editorial text-balance text-[2.25rem] sm:text-[2.75rem] font-normal leading-[1.15] tracking-[-0.01em]"
                      >
                        {String(content.headline || payload.website_title)}
                      </h1>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75 max-w-xl">
                        {String(content.lead || payload.website_description)}
                      </p>
                      <div className="pt-2 flex flex-wrap gap-6 text-[0.75rem] font-medium leading-[1.35] opacity-70 tabular-nums">
                        <span>Client: {project.client_name || brand_profile.studioName}</span>
                        <span>Date: {brand_profile.projectDate || '2026'}</span>
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      {show3d ? (
                        <OptionalBrandEmblem3D accentColor={theme_settings.accentColor} />
                      ) : heroUrl ? (
                        <div className="rounded-2xl overflow-hidden border border-current/10 bg-black/[0.03] dark:bg-white/[0.04]">
                          <SafeMediaImage
                            src={heroUrl}
                            alt={String(content.headline || payload.website_title)}
                            fitMode="adaptive"
                            maxNaturalHeightClass="max-h-[520px]"
                          />
                        </div>
                      ) : (
                        <div
                          style={themeFx.surfaceStyle}
                          className="min-h-[260px] rounded-2xl border border-dashed border-current/20 p-8 flex flex-col items-center justify-center text-center space-y-3"
                        >
                          <div
                            style={{ fontFamily: themeFx.headingStyle.fontFamily }}
                            className="w-16 h-16 rounded-2xl border border-current/15 flex items-center justify-center text-[1.5rem] font-semibold tracking-tight"
                          >
                            {(project.title || brand_profile.studioName || 'BR')
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                          <div className="text-[0.9375rem] font-semibold">
                            {project.title || 'Brand Identity System'}
                          </div>
                          <p className="text-[0.8125rem] leading-[1.5] opacity-70 max-w-xs">
                            Attach your primary logo or cover artwork in Media Library to display the brand hero specimen.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'brand_story') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8`}
                  >
                    <div className="lg:col-span-5 space-y-2">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">01 / Strategy</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Brand Introduction & Story')}
                      </h2>
                    </div>
                    <div className="lg:col-span-7 space-y-4">
                      {Boolean(content.introduction) && (
                        <p
                          style={themeFx.headingStyle}
                          className="text-[1rem] font-semibold leading-[1.35] opacity-90"
                        >
                          {String(content.introduction)}
                        </p>
                      )}
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75 whitespace-pre-line">
                        {String(content.story || payload.website_description)}
                      </p>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'logo_showcase') {
              const slots = [
                {
                  label: 'Primary Logo',
                  caption: String(content.primaryCaption || 'Primary Signature Wordmark'),
                  mediaItem: primaryLogos[0],
                  darkSurface: false,
                  fallbackSymbol: (brand_profile.studioName || project.title).slice(0, 12),
                },
                {
                  label: 'Secondary Variation',
                  caption: String(content.secondaryCaption || 'Stacked Monochrome Lockup'),
                  mediaItem: secondaryLogos[0],
                  darkSurface: true,
                  fallbackSymbol: project.title || 'Studio',
                },
                {
                  label: 'Brand Mark / Monogram',
                  caption: String(content.markCaption || 'Standalone Emblem & Seal'),
                  mediaItem: brandMarks[0],
                  darkSurface: false,
                  fallbackSymbol: (project.title || 'CR').slice(0, 2),
                },
              ];

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="space-y-1">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">02 / Identity Marks</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Logo System')}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {slots.map((slot) => (
                        <div
                          key={slot.label}
                          style={themeFx.surfaceStyle}
                          className="rounded-2xl border border-current/10 overflow-hidden flex flex-col"
                        >
                          <div
                            className={`min-h-[200px] max-h-[280px] flex items-center justify-center p-6 sm:p-8 ${
                              slot.darkSurface
                                ? 'bg-[#24262B] text-[#F6F3ED]'
                                : 'bg-black/[0.03]'
                            }`}
                          >
                            {slot.mediaItem?.file?.preview_url ? (
                              <img
                                src={slot.mediaItem.file.preview_url}
                                alt={slot.label}
                                referrerPolicy="no-referrer"
                                className="max-h-[210px] w-auto max-w-full object-contain"
                              />
                            ) : (
                              <div
                                style={
                                  slot.darkSurface
                                    ? undefined
                                    : { fontFamily: themeFx.headingStyle.fontFamily }
                                }
                                className="text-[1.3125rem] font-semibold leading-[1.3] text-center"
                              >
                                {slot.fallbackSymbol}
                              </div>
                            )}
                          </div>
                          <div className="p-5 space-y-1 border-t border-current/10">
                            <div className="text-[1rem] font-semibold leading-[1.35]">
                              {slot.label}
                            </div>
                            <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">{slot.caption}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'logo_construction') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center`}
                  >
                    <div className="lg:col-span-6 space-y-4">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">03 / Proportions</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Logo Construction & Clear Space')}
                      </h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-80">
                        {String(
                          content.clearSpaceRule ||
                            'Preserve 1x emblem height on all four sides of the logo mark.'
                        )}
                      </p>
                      <div className="grid grid-cols-2 gap-4 pt-2">
                        <div style={themeFx.surfaceStyle} className="rounded-xl border border-current/10 p-4">
                          <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                            Digital Minimum
                          </div>
                          <div className="text-[0.9375rem] font-semibold leading-[1.5] mt-1 tabular-nums">
                            {String(content.minDigitalPx || '96 px')}
                          </div>
                        </div>
                        <div style={themeFx.surfaceStyle} className="rounded-xl border border-current/10 p-4">
                          <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                            Print Minimum
                          </div>
                          <div className="text-[0.9375rem] font-semibold leading-[1.5] mt-1 tabular-nums">
                            {String(content.minPrintMm || '24 mm')}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Architectural Clear-Space Construction SVG */}
                    <div className="lg:col-span-6">
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-2xl border border-current/10 p-8 flex items-center justify-center"
                      >
                        <svg viewBox="0 0 360 180" className="w-full max-w-sm h-auto" aria-label="Logo clear space construction grid">
                          <rect x="20" y="20" width="320" height="140" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="4 4" />
                          <rect x="65" y="55" width="230" height="70" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
                          <line x1="20" y1="55" x2="340" y2="55" stroke="currentColor" strokeOpacity="0.18" />
                          <line x1="20" y1="125" x2="340" y2="125" stroke="currentColor" strokeOpacity="0.18" />
                          <line x1="65" y1="20" x2="65" y2="160" stroke="currentColor" strokeOpacity="0.18" />
                          <line x1="295" y1="20" x2="295" y2="160" stroke="currentColor" strokeOpacity="0.18" />
                          <text x="42" y="94" fill="currentColor" opacity="0.6" fontSize="12" fontFamily="Source Sans 3, sans-serif">
                            1x
                          </text>
                          <text x="172" y="42" fill="currentColor" opacity="0.6" fontSize="12" fontFamily="Source Sans 3, sans-serif">
                            1x
                          </text>
                          <text
                            x="180"
                            y="97"
                            textAnchor="middle"
                            fill="currentColor"
                            fontSize="20"
                            fontWeight="600"
                            fontFamily="Source Sans 3, sans-serif"
                          >
                            {(project.title || 'Brand').slice(0, 12)}
                          </text>
                        </svg>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'color_palette') {
              const swatches: BrandColorSwatch[] = Array.isArray(content.swatches)
                ? (content.swatches as BrandColorSwatch[])
                : [];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="space-y-1">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">04 / Color System</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Color Architecture')}
                      </h2>
                      {Boolean(content.subheading) && (
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">{String(content.subheading)}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {swatches.map((swatch, idx) => (
                        <div
                          key={swatch.id || idx}
                          style={themeFx.surfaceStyle}
                          className="rounded-2xl border border-current/10 overflow-hidden"
                        >
                          <div
                            className="h-32 border-b border-current/10"
                            style={{ backgroundColor: swatch.hex }}
                          />
                          <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[1rem] font-semibold leading-[1.35]">{swatch.name}</span>
                              <span className="text-[0.75rem] font-medium leading-[1.35] opacity-60 capitalize">
                                {swatch.role}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] opacity-80 tabular-nums">
                              <span>{swatch.hex.toUpperCase()}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyHex(swatch.hex.toUpperCase())}
                                className="inline-flex items-center gap-1 opacity-75 hover:opacity-100 text-[0.75rem] font-semibold leading-[1.2]"
                                title="Copy HEX code"
                              >
                                {copiedHex === swatch.hex.toUpperCase() ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="text-[0.75rem] font-medium leading-[1.35] opacity-65 tabular-nums">
                              RGB ({hexToRgbString(swatch.hex)})
                            </div>
                            {swatch.usageNote && (
                              <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-70 pt-1">{swatch.usageNote}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'typography_system') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="space-y-1">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">05 / Typography</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Brand Typography')}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div style={themeFx.surfaceStyle} className="rounded-2xl border border-current/10 p-6 space-y-4">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">Display Typeface</div>
                        <div style={themeFx.headingStyle} className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">
                          Aa Bb Cc Dd
                        </div>
                        <div className="text-[1rem] font-semibold leading-[1.35]">{String(content.displayFontName || 'Source Sans 3')}</div>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">{String(content.displayFontRole || '')}</p>
                      </div>

                      <div style={themeFx.surfaceStyle} className="rounded-2xl border border-current/10 p-6 space-y-4">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">Body & UI Typeface</div>
                        <div className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums">
                          The quick brown fox jumps — 0123456789
                        </div>
                        <div className="text-[1rem] font-semibold leading-[1.35]">{String(content.bodyFontName || 'Source Sans 3')}</div>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">{String(content.bodyFontRole || '')}</p>
                      </div>
                    </div>

                    {Boolean(content.specimenQuote) && (
                      <blockquote
                        className="font-editorial text-[1.125rem] font-normal leading-[1.6] italic opacity-90 border-y border-current/15 py-5"
                      >
                        &ldquo;{String(content.specimenQuote)}&rdquo;
                      </blockquote>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'brand_applications') {
              const customApps = [
                ...patterns.map((p, idx) => ({
                  id: p.id,
                  title: p.file?.display_name || p.file?.original_filename || `Brand Pattern ${idx + 1}`,
                  note: p.caption || String(content.patternsNote || ''),
                  img: p.file?.preview_url || '',
                })),
                ...mockups.map((m, idx) => ({
                  id: m.id,
                  title: m.file?.display_name || m.file?.original_filename || `Application Mockup ${idx + 1}`,
                  note:
                    m.caption ||
                    String(idx === 0 ? content.stationeryNote || '' : content.merchandiseNote || ''),
                  img: m.file?.preview_url || '',
                })),
              ].filter((card) => Boolean(card.img));

              const attachedApps = customApps;

              const specCards = [
                {
                  id: 'spec-patterns',
                  title: 'Brand Patterns & Grid',
                  note:
                    String(content.patternsNote || '') ||
                    'Geometric grid motif derived from primary emblem proportions.',
                },
                {
                  id: 'spec-stationery',
                  title: 'Stationery Specifications',
                  note:
                    String(content.stationeryNote || '') ||
                    'Letterheads, visiting cards, and presentation folders.',
                },
                {
                  id: 'spec-merch',
                  title: 'Merchandise & Packaging',
                  note:
                    String(content.merchandiseNote || '') ||
                    'Tactile packaging sleeves, labels, and physical collateral.',
                },
              ];

              const appDeckItems: ShowcaseDeckItem[] = attachedApps.map((card, idx) => ({
                id: card.id,
                url: card.img,
                title: card.title,
                subtitle: 'Brand Application',
                caption: card.note,
                badge: 'Inspect Mockup',
                metrics: [
                  { label: 'System', value: 'Identity' },
                  { label: 'Print', value: 'CMYK / Foil' },
                  { label: 'Plate', value: `0${idx + 1}` },
                ],
              }));

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">06 / Applications</div>
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Brand Applications & Mockups')}
                        </h2>
                      </div>

                      {attachedApps.length > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 self-start">
                          <button
                            type="button"
                            onClick={() => setAppsView('deck')}
                            className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                              appsView === 'deck' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                            }`}
                          >
                            Showcase Deck
                          </button>
                          <button
                            type="button"
                            onClick={() => setAppsView('grid')}
                            className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                              appsView === 'grid' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                            }`}
                          >
                            Grid View
                          </button>
                        </div>
                      )}
                    </div>

                    {attachedApps.length === 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {specCards.map((card, idx) => (
                          <div
                            key={card.id}
                            style={themeFx.surfaceStyle}
                            className="rounded-2xl border border-current/10 p-6 space-y-2.5"
                          >
                            <div className="text-[0.75rem] font-medium opacity-55 tabular-nums">
                              0{idx + 1} / Touchpoint
                            </div>
                            <div className="text-[1rem] font-semibold leading-[1.35]">{card.title}</div>
                            <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">
                              {card.note}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : appsView === 'deck' ? (
                      <FannedCoverFlowDeck
                        items={appDeckItems}
                        activeIndex={appsDeckIdx}
                        onChangeIndex={setAppsDeckIdx}
                        onOpenItem={(_item, idx) => {
                          setLightboxPool(
                            attachedApps.map((c) => ({
                              id: c.id,
                              url: c.img,
                              title: c.title,
                              caption: c.note,
                            }))
                          );
                          setLightboxIdx(idx);
                        }}
                        variant="detail"
                        accentColor={theme_settings.accentColor}
                        ctaLabel="Inspect Application"
                      />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
                        {attachedApps.map((card, idx) => {
                          const appAspect = getAspectRatioClass(layout_settings.imageAspectRatio);
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => {
                                setLightboxPool(
                                  attachedApps.map((c) => ({
                                    id: c.id,
                                    url: c.img,
                                    title: c.title,
                                    caption: c.note,
                                  }))
                                );
                                setLightboxIdx(idx);
                              }}
                              style={themeFx.surfaceStyle}
                              className="rounded-2xl border border-current/10 overflow-hidden text-left"
                            >
                              <SafeMediaImage
                                src={card.img}
                                alt={card.title}
                                aspectClass={appAspect}
                                fitMode={appAspect ? 'cover' : 'adaptive'}
                                maxNaturalHeightClass="max-h-[440px]"
                              />
                              <div className="p-5 space-y-1.5 border-t border-current/10">
                                <div className="text-[1rem] font-semibold leading-[1.35]">{card.title}</div>
                                <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">{card.note}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'brand_guidelines_doc') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="space-y-1">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">07 / Documentation</div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Brand Guidelines Document & Vector Suite')}
                      </h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75">{String(content.summary || '')}</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {guidelinesDocs.length > 0 ? (
                        guidelinesDocs.map((doc) => (
                          <div
                            key={doc.id}
                            style={themeFx.surfaceStyle}
                            className="rounded-xl border border-current/10 p-5 flex items-center justify-between gap-4"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FileText className="w-5 h-5 shrink-0 opacity-75" />
                              <div className="min-w-0">
                                <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                                  {doc.file?.display_name || doc.file?.original_filename}
                                </div>
                                <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">
                                  {doc.file?.file_extension} · {formatBytesCompact(doc.file?.file_size_bytes)}
                                </div>
                              </div>
                            </div>
                            {doc.file?.preview_url && (
                              <a
                                href={doc.file.preview_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] underline shrink-0"
                              >
                                <span>Inspect</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-5 text-[0.8125rem] font-normal leading-[1.5] opacity-75 md:col-span-2"
                        >
                          Supported vector &amp; guideline master specifications: SVG, PNG, PDF, PSD, AI (attach your Brand Guidelines PDF in Media Library to link a live preview).
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            const contactHref = sanitizeHrefUrl(brand_profile.contactWebsite || studio.website_url);
            return (
              <section key={section.id} className={padClass}>
                <div className={`mx-auto ${containerClass} px-6`}>
                  <div
                    style={themeFx.surfaceStyle}
                    className="rounded-2xl border border-current/10 p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6"
                  >
                    <div className="space-y-1.5 max-w-xl">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        {brand_profile.studioName || studio.name}
                      </div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Identity System Complete')}
                      </h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75">{String(content.body || brand_profile.creatorBio)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {(brand_profile.contactEmail || studio.contact_email) && (
                        <a
                          href={`mailto:${brand_profile.contactEmail || studio.contact_email}`}
                          style={themeFx.buttonStyle}
                          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Contact Brand Studio</span>
                        </a>
                      )}
                      {contactHref && (
                        <a
                          href={contactHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <span>Studio Website</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
      </main>

      <FullscreenLightbox
        items={lightboxPool}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onNavigateIndex={(idx) => setLightboxIdx(idx)}
      />
    </div>
  );
}
