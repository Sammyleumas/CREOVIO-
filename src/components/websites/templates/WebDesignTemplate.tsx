import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Check,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Maximize2,
  Monitor,
  ShieldAlert,
  Smartphone,
  Tablet,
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
  getGridColsClass,
  getSectionPaddingClass,
  pickMediaByRoles,
  sanitizeHrefUrl,
  sanitizeHttpsIframeUrl,
  type LightboxItem,
  type TemplateRenderProps,
} from './templateUtils';
import { FannedCoverFlowDeck, type ShowcaseDeckItem } from './SignatureShowcaseDecks';

export function WebDesignTemplate({ payload }: TemplateRenderProps) {
  const { theme_settings, layout_settings, brand_profile, sections, media, studio, project } =
    payload;
  const themeFx = buildThemeSurfaceProps(theme_settings);
  const containerClass = getContainerWidthClass(layout_settings.contentWidth);
  const padClass = getSectionPaddingClass(layout_settings.sectionSpacing);

  const [deviceFrame, setDeviceFrame] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [activeScreenshotIdx, setActiveScreenshotIdx] = useState(0);
  const [galleryView, setGalleryView] = useState<'deck' | 'grid'>('deck');
  const [deckIdx, setDeckIdx] = useState(0);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const heroSection = sections.find((s) => s.section_type === 'web_hero');
  const livePreviewSection = sections.find((s) => s.section_type === 'live_website_preview');
  const globalLiveUrl = sanitizeHrefUrl(
    livePreviewSection?.section_content?.liveWebsiteUrl || heroSection?.section_content?.liveWebsiteUrl
  );

  const screenshots = useMemo(() => {
    const attached = media.filter(
      (m) =>
        ['screenshot', 'mockup', 'hero', 'gallery'].includes(m.media_role) &&
        Boolean(m.file?.preview_url)
    );
    return attached.map((m, idx) => ({
      id: m.id,
      url: m.file!.preview_url!,
      title: m.file?.display_name || m.file?.original_filename || `Screen ${idx + 1}`,
      caption: m.caption,
    }));
  }, [media]);

  const handoverDocs = pickMediaByRoles(media, undefined, ['handover_doc', 'brand_guideline']);
  const lightboxItems: LightboxItem[] = screenshots;

  const handleCopy = (hex: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      setTimeout(() => setCopiedHex(null), 1500);
    }
  };

  return (
    <div style={themeFx.rootStyle} className="min-h-screen transition-colors">
      <header className="border-b border-current/10">
        <div
          className={`mx-auto ${containerClass} px-6 py-4 flex items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="w-4 h-4 shrink-0 opacity-75" />
            <span className="text-[0.875rem] font-medium leading-[1.25] truncate">
              {brand_profile.studioName || studio.name}
            </span>
          </div>
          {globalLiveUrl && (
            <a
              href={globalLiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={themeFx.buttonStyle}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] shrink-0"
            >
              <span>Visit Live Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </header>

      <main>
        {sections
          .filter((sec) => sec.is_visible !== false)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((section) => {
            const content = section.section_content || {};

            if (section.section_type === 'web_hero') {
              const ctaUrl = sanitizeHrefUrl(content.liveWebsiteUrl || globalLiveUrl);
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="max-w-3xl space-y-4">
                      <div className="flex flex-wrap items-center gap-4 text-[0.75rem] font-medium leading-[1.35] opacity-65 tabular-nums">
                        <span>{String(content.kicker || 'Web Design & Development')}</span>
                        {Boolean(content.releaseTag) && <span>{String(content.releaseTag)}</span>}
                      </div>
                      <h1
                        style={themeFx.headingStyle}
                        className="text-balance text-[1.875rem] sm:text-[2.25rem] font-semibold leading-[1.2] tracking-[-0.01em]"
                      >
                        {String(content.headline || payload.website_title)}
                      </h1>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-80 max-w-2xl">
                        {String(content.lead || payload.website_description)}
                      </p>
                      {ctaUrl && (
                        <div className="pt-2">
                          <a
                            href={ctaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={themeFx.buttonStyle}
                            className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                          >
                            <span>Open Staging Deployment</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl overflow-hidden border border-current/15 bg-[#16181C] shadow-lg">
                      <div className="h-8 bg-[#1E2025] px-4 flex items-center justify-between text-[0.75rem] font-medium text-[#9397A1] border-b border-white/10">
                        <span className="truncate">{screenshots[0]?.title || payload.website_title}</span>
                        <span className="shrink-0 opacity-75">Scrollable UI Preview</span>
                      </div>
                      <div className="max-h-[620px] overflow-y-auto bg-[#16181C]">
                        {screenshots[0]?.url || project.cover_image_url ? (
                          <SafeMediaImage
                            src={screenshots[0]?.url || project.cover_image_url}
                            alt={String(content.headline || payload.website_title)}
                            className="w-full h-auto block"
                          />
                        ) : (
                          <div className="min-h-[260px] flex flex-col items-center justify-center p-8 text-center text-[#C5C8CE] space-y-2">
                            <Monitor className="w-7 h-7 text-[#9BB4FF] opacity-80" />
                            <div className="text-[0.9375rem] font-semibold text-[#F6F3ED]">
                              UI Build Preview Frame
                            </div>
                            <p className="text-[0.8125rem] opacity-75 max-w-sm">
                              Attach desktop screenshots or set a project cover in Media Library to display the build preview here.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'project_overview') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8`}
                  >
                    <div className="lg:col-span-4">
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Overview & Objectives')}
                      </h2>
                    </div>
                    <div className="lg:col-span-8">
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-80 whitespace-pre-line">
                        {String(content.body || payload.website_description)}
                      </p>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'device_mockups') {
              const safeIdx = activeScreenshotIdx < screenshots.length ? activeScreenshotIdx : 0;
              const activeScreenshot = screenshots[safeIdx] || screenshots[0];
              const frameWidthClass =
                deviceFrame === 'mobile'
                  ? 'max-w-[360px]'
                  : deviceFrame === 'tablet'
                    ? 'max-w-[740px]'
                    : 'max-w-full';

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Responsive Device Showcase')}
                        </h2>
                        {Boolean(content.subheading) && (
                          <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">
                            {String(content.subheading)}
                          </p>
                        )}
                      </div>

                      <div className="inline-flex items-center rounded-lg border border-current/15 p-1 gap-1 shrink-0">
                        {[
                          { id: 'desktop', label: 'Desktop', icon: Monitor },
                          { id: 'tablet', label: 'Tablet', icon: Tablet },
                          { id: 'mobile', label: 'Mobile', icon: Smartphone },
                        ].map((d) => {
                          const Icon = d.icon;
                          const active = deviceFrame === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                setDeviceFrame(d.id as 'desktop' | 'tablet' | 'mobile')
                              }
                              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[0.875rem] font-medium leading-[1.25] whitespace-nowrap shrink-0 transition-colors ${
                                active ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70 hover:opacity-100'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{d.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {screenshots.length > 1 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {screenshots.map((shot, sIdx) => (
                          <button
                            key={shot.id}
                            type="button"
                            onClick={() => setActiveScreenshotIdx(sIdx)}
                            className={`px-3 py-1.5 rounded-lg border text-[0.75rem] font-medium leading-[1.25] transition-colors truncate max-w-[200px] ${
                              sIdx === safeIdx
                                ? 'border-current bg-current/10 font-semibold'
                                : 'border-current/15 opacity-70 hover:opacity-100'
                            }`}
                          >
                            {shot.title}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="rounded-2xl border border-current/10 bg-black/[0.03] p-4 sm:p-8 flex justify-center">
                      <div
                        className={`w-full ${frameWidthClass} transition-all duration-300 rounded-2xl border-4 border-[#24262B] bg-[#16181C] overflow-hidden shadow-xl`}
                      >
                        <div className="h-7 bg-[#1E2025] px-3 flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#9397A1] tabular-nums">
                          <span className="truncate">{activeScreenshot?.title || 'Staging Viewport'}</span>
                          <span className="shrink-0">
                            {deviceFrame === 'desktop'
                              ? '1440px · Scroll'
                              : deviceFrame === 'tablet'
                                ? '768px · Scroll'
                                : '390px · Scroll'}
                          </span>
                        </div>
                        <div className="max-h-[560px] overflow-y-auto bg-[#16181C]">
                          {activeScreenshot?.url || project.cover_image_url ? (
                            <SafeMediaImage
                              src={activeScreenshot?.url || project.cover_image_url}
                              alt={`${deviceFrame} viewport preview`}
                              className="w-full h-auto block"
                            />
                          ) : (
                            <div className="min-h-[240px] flex flex-col items-center justify-center p-8 text-center text-[#C5C8CE] space-y-2">
                              <Monitor className="w-6 h-6 opacity-70" />
                              <p className="text-[0.8125rem] opacity-75 max-w-xs">
                                Attach web UI screenshots in Media Library to preview responsive layouts here.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'live_website_preview') {
              const safeIframeUrl = sanitizeHttpsIframeUrl(content.liveWebsiteUrl || globalLiveUrl);
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-5`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Live Website Preview')}
                        </h2>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">
                          {String(
                            content.previewCaption ||
                              'Sandboxed HTTPS staging preview (uploaded HTML/JS files are never executed inline).'
                          )}
                        </p>
                      </div>
                      {safeIframeUrl && (
                        <a
                          href={safeIframeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] shrink-0"
                        >
                          <span>Launch External Tab</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {safeIframeUrl ? (
                      <div className="rounded-2xl overflow-hidden border border-current/15 bg-white">
                        <iframe
                          src={safeIframeUrl}
                          title={String(content.heading || 'Live Website Preview')}
                          sandbox="allow-scripts allow-same-origin"
                          referrerPolicy="no-referrer"
                          className="w-full h-[520px] border-0"
                        />
                      </div>
                    ) : (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/15 p-6 flex items-start gap-3 text-[0.8125rem] font-normal leading-[1.5] opacity-80"
                      >
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          No live HTTPS staging URL configured yet. Add an external <code className="font-mono">https://</code> deployment URL in the Content Editor to enable the sandboxed preview frame.
                        </span>
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'screenshots_gallery') {
              const colsClass = getGridColsClass(layout_settings.columns);
              const deckItems: ShowcaseDeckItem[] = screenshots.map((shot, idx) => ({
                id: shot.id,
                url: shot.url,
                title: shot.title,
                subtitle: idx === 0 ? 'Primary Build View' : 'Interface Capture',
                caption: shot.caption,
                badge: 'Inspect Screen',
                metrics: [
                  { label: 'Viewport', value: 'Responsive' },
                  { label: 'Fidelity', value: 'Retina' },
                  { label: 'Screen', value: `0${idx + 1}` },
                ],
              }));

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'UI Screenshots Gallery')}
                        </h2>
                        {Boolean(content.subheading) && (
                          <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">
                            {String(content.subheading)}
                          </p>
                        )}
                      </div>

                      {screenshots.length > 0 && (
                        <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 self-start">
                          <button
                            type="button"
                            onClick={() => setGalleryView('deck')}
                            className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                              galleryView === 'deck' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                            }`}
                          >
                            Showcase Deck
                          </button>
                          <button
                            type="button"
                            onClick={() => setGalleryView('grid')}
                            className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                              galleryView === 'grid' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                            }`}
                          >
                            Grid View
                          </button>
                        </div>
                      )}
                    </div>

                    {screenshots.length === 0 ? (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/15 p-8 text-center text-[0.875rem] opacity-75"
                      >
                        No UI screenshots attached yet. Upload desktop or mobile interface captures in Media Library.
                      </div>
                    ) : galleryView === 'deck' ? (
                      <FannedCoverFlowDeck
                        items={deckItems}
                        activeIndex={deckIdx}
                        onChangeIndex={setDeckIdx}
                        onOpenItem={(_item, idx) => setLightboxIdx(idx)}
                        variant="detail"
                        accentColor={theme_settings.accentColor}
                        ctaLabel="Inspect Screen"
                      />
                    ) : (
                      <div className={`grid ${colsClass} gap-6 items-start`}>
                        {screenshots.map((shot, idx) => {
                          const shotAspect = getAspectRatioClass(layout_settings.imageAspectRatio);
                          return (
                            <button
                              key={shot.id}
                              type="button"
                              onClick={() => setLightboxIdx(idx)}
                              style={themeFx.surfaceStyle}
                              className="rounded-xl border border-current/10 overflow-hidden text-left group flex flex-col w-full"
                            >
                              <div className="relative w-full overflow-hidden">
                                <SafeMediaImage
                                  src={shot.url}
                                  alt={shot.title}
                                  aspectClass={shotAspect}
                                  fitMode={shotAspect ? 'cover' : 'adaptive'}
                                  maxNaturalHeightClass="max-h-[460px]"
                                  className={
                                    shotAspect
                                      ? 'w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500'
                                      : 'w-full h-auto max-h-[460px] object-contain block mx-auto group-hover:scale-[1.02] transition-transform duration-500'
                                  }
                                />
                                <span className="absolute top-2.5 right-2.5 p-1.5 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <div className="p-4 border-t border-current/10 w-full">
                                <div className="text-[1rem] font-semibold leading-[1.35] truncate">{shot.title}</div>
                                {shot.caption && (
                                  <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-65 truncate mt-0.5">
                                    {shot.caption}
                                  </div>
                                )}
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

            if (section.section_type === 'design_system_tokens') {
              const tokens: BrandColorSwatch[] = Array.isArray(content.tokens)
                ? (content.tokens as BrandColorSwatch[])
                : [];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Design System & Tokens')}
                      </h2>
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-70">
                        Display: {String(content.displayFont || 'Source Sans 3')} · Body:{' '}
                        {String(content.bodyFont || 'Source Sans 3')}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {tokens.map((tok, i) => (
                        <div
                          key={tok.id || i}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-4 space-y-3"
                        >
                          <div
                            className="h-14 rounded-lg border border-current/10"
                            style={{ backgroundColor: tok.hex }}
                          />
                          <div className="flex items-center justify-between text-[0.8125rem] font-semibold leading-[1.35]">
                            <span>{tok.name}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(tok.hex.toUpperCase())}
                              className="inline-flex items-center gap-1 text-[0.75rem] font-semibold leading-[1.2] tabular-nums opacity-70 hover:opacity-100"
                            >
                              {copiedHex === tok.hex.toUpperCase() ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{tok.hex.toUpperCase()}</span>
                            </button>
                          </div>
                          <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60 tabular-nums">
                            RGB ({hexToRgbString(tok.hex)})
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'technical_features') {
              const stack = Array.isArray(content.stack) ? (content.stack as string[]) : [];
              const features = Array.isArray(content.features)
                ? (content.features as string[])
                : [];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3] flex items-center gap-2">
                      <Code2 className="w-5 h-5" />
                      <span>{String(content.heading || 'Technical Stack & Features')}</span>
                    </h2>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      <div
                        style={themeFx.surfaceStyle}
                        className="lg:col-span-5 rounded-xl border border-current/10 p-6 space-y-3"
                      >
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                          Technology Stack
                        </div>
                        <ul className="space-y-2 text-[0.9375rem] font-normal leading-[1.6]">
                          {stack.map((item, idx) => (
                            <li key={idx} className="border-b border-current/10 pb-2 last:border-0">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div
                        style={themeFx.surfaceStyle}
                        className="lg:col-span-7 rounded-xl border border-current/10 p-6 space-y-3"
                      >
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                          Delivered Capabilities
                        </div>
                        <ul className="space-y-2.5 text-[0.9375rem] font-normal leading-[1.6]">
                          {features.map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <CheckCircle2 className="w-4 h-4 shrink-0 mt-1 text-[#657F70]" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'handover_docs') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-5`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                      {String(content.heading || 'Documentation & Handover')}
                    </h2>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75">{String(content.body || '')}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {handoverDocs.length > 0 ? (
                        handoverDocs.map((doc) => (
                          <div
                            key={doc.id}
                            style={themeFx.surfaceStyle}
                            className="rounded-xl border border-current/10 p-4 flex items-center justify-between gap-4"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <FileText className="w-4 h-4 shrink-0 opacity-75" />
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
                                className="text-[0.875rem] font-semibold leading-[1.2] underline shrink-0"
                              >
                                View Doc
                              </a>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-5 text-[0.8125rem] font-normal leading-[1.5] opacity-70 sm:col-span-2"
                        >
                          Attach specification PDFs or release checklists in Media Library to list handover documentation here.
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
                    className="rounded-2xl border border-current/10 p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
                  >
                    <div className="space-y-1.5">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        {brand_profile.studioName || studio.name}
                      </div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Engineering & Design Studio')}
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
                          <span>Contact Team</span>
                        </a>
                      )}
                      {contactHref && (
                        <a
                          href={contactHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <span>Studio URL</span>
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
        items={lightboxItems}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onNavigateIndex={(idx) => setLightboxIdx(idx)}
      />
    </div>
  );
}
