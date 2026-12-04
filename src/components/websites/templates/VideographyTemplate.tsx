import { useMemo, useState } from 'react';
import {
  Clapperboard,
  ExternalLink,
  Film,
  Mail,
  Maximize2,
  Play,
  VideoOff,
} from 'lucide-react';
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
  type LightboxItem,
  type TemplateRenderProps,
} from './templateUtils';
import { FannedCoverFlowDeck, type ShowcaseDeckItem } from './SignatureShowcaseDecks';

const VIDEO_POSTER_SHOWCASE = '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg';
const VIDEOGRAPHY_SHOWCASE_FRAMES = [
  {
    id: 'bts-frame-1',
    url: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
    title: 'Stage Monitor Feed — Live Performance Cut',
    caption: 'Cinema camera flip-out monitor capturing live stage set at 00:00:00:00 timecode.',
  },
  {
    id: 'bts-frame-2',
    url: '/assets/aistudio/600b78a21af6a6cd06a86caf3fdc18e4_a5b1a98f.jpg',
    title: 'Cinema Rig & Director Monitor',
    caption: 'Primary camera operator framing full ensemble coverage with external monitor.',
  },
  {
    id: 'bts-frame-3',
    url: '/assets/aistudio/ee67625adcee8572d8b0c9c4f4b4487d_11747a6b.jpg',
    title: 'Steadicam Gimbal Portrait Capture',
    caption: 'Sony mirrorless rig on motorized gimbal tracking portrait lighting at 1/200s.',
  },
  {
    id: 'bts-frame-4',
    url: '/assets/aistudio/d7accbcc8115eab8564622cb9bfb422a_b9efc216.jpg',
    title: 'Multi-Cam Podcast Studio Angle',
    caption: 'Synchronized A-Cam tripod framing inside acoustic podcast studio at 00:06:30.',
  },
  {
    id: 'bts-frame-5',
    url: '/assets/aistudio/5640316f327d13a790205b608f687d75_981ae45c.jpg',
    title: 'Monochrome Interview Fluid Head',
    caption: 'Behind-the-scenes B-Cam setup capturing two-subject stage conversation.',
  },
];

export function VideographyTemplate({ payload }: TemplateRenderProps) {
  const { theme_settings, layout_settings, brand_profile, sections, media, studio, project } =
    payload;
  const themeFx = buildThemeSurfaceProps(theme_settings);
  const containerClass = getContainerWidthClass(layout_settings.contentWidth);
  const padClass = getSectionPaddingClass(layout_settings.sectionSpacing);

  const videoItems = useMemo(() => {
    const attached = media.filter(
      (m) =>
        m.media_role === 'video' ||
        m.file?.file_category === 'videography' ||
        (m.file?.mime_type || '').startsWith('video/')
    );
    return attached;
  }, [media]);

  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [btsView, setBtsView] = useState<'deck' | 'grid'>('deck');
  const [btsDeckIdx, setBtsDeckIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const selectedVideo =
    videoItems.find((v) => v.id === activeVideoId) || videoItems[0] || null;

  const posterMedia = pickMediaByRoles(media, undefined, ['poster', 'hero']);
  const heroPosterUrl =
    selectedVideo?.file?.poster_url ||
    posterMedia[0]?.file?.preview_url ||
    project.cover_image_url ||
    VIDEO_POSTER_SHOWCASE;

  const btsRecords = useMemo(() => {
    const attached = media.filter(
      (m) => ['bts', 'gallery'].includes(m.media_role) && Boolean(m.file?.preview_url)
    );
    if (attached.length > 0) {
      return attached.map((m, idx) => ({
        id: m.id,
        url: m.file!.preview_url!,
        title: m.file?.display_name || m.file?.original_filename || `BTS Frame ${idx + 1}`,
        caption: m.caption,
      }));
    }
    return VIDEOGRAPHY_SHOWCASE_FRAMES;
  }, [media]);

  const btsLightbox: LightboxItem[] = btsRecords;

  return (
    <div style={themeFx.rootStyle} className="min-h-screen transition-colors">
      {/* Screening Header */}
      <header className="border-b border-current/10">
        <div
          className={`mx-auto ${containerClass} px-6 py-4 flex items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Clapperboard className="w-4 h-4 shrink-0 opacity-80" />
            <span className="text-[0.875rem] font-medium leading-[1.25] truncate">
              {brand_profile.studioName || studio.name}
            </span>
          </div>
          <span className="text-[0.75rem] font-medium leading-[1.35] opacity-65 tabular-nums">
            {brand_profile.projectDate || 'Screening Room'}
          </span>
        </div>
      </header>

      <main>
        {sections
          .filter((sec) => sec.is_visible !== false)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((section) => {
            const content = section.section_content || {};

            if (section.section_type === 'video_hero') {
              return (
                <section
                  key={section.id}
                  className="relative overflow-hidden border-b border-current/10 bg-[#16181C] text-[#F6F3ED]"
                >
                  <img
                    src={heroPosterUrl}
                    alt={String(content.headline || payload.website_title)}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#16181C] via-[#16181C]/65 to-[#16181C]/45" />

                  <div className={`relative z-10 mx-auto ${containerClass} px-6 py-16 sm:py-24`}>
                    <div className="max-w-3xl space-y-5">
                      <div className="flex flex-wrap items-center gap-4 text-[0.75rem] font-medium leading-[1.35] text-[#C5C8CE] tabular-nums">
                        <span>{String(content.kicker || 'Film Screening Room')}</span>
                        {Boolean(content.runtime) && <span>{String(content.runtime)}</span>}
                        {Boolean(content.aspectSpec) && <span>{String(content.aspectSpec)}</span>}
                      </div>
                      <h1
                        style={{ fontFamily: themeFx.headingStyle.fontFamily }}
                        className="text-balance text-[1.875rem] sm:text-[2.25rem] font-semibold leading-[1.2] tracking-[-0.01em]"
                      >
                        {String(content.headline || payload.website_title)}
                      </h1>
                      {Boolean(content.lead || payload.website_description) && (
                        <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#C5C8CE] max-w-2xl">
                          {String(content.lead || payload.website_description)}
                        </p>
                      )}
                      <div>
                        <a
                          href="#screening-stage"
                          style={themeFx.buttonStyle}
                          className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Watch Screening Cut</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'main_video_player') {
              const activeTitle =
                selectedVideo?.file?.display_name ||
                selectedVideo?.file?.original_filename ||
                String(content.heading || 'Primary Screening Cut');

              const canPlayInBrowser =
                Boolean(selectedVideo?.file?.preview_url) &&
                selectedVideo?.file?.is_browser_playable_video !== false;

              return (
                <section
                  id="screening-stage"
                  key={section.id}
                  className={`border-b border-current/10 ${padClass}`}
                >
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Featured Screening')}
                        </h2>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">
                          {String(
                            content.description ||
                              'Browser screening player preserves master cinema binaries untouched.'
                          )}
                        </p>
                      </div>
                      {selectedVideo?.file && (
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-70 tabular-nums">
                          {selectedVideo.file.file_extension} ·{' '}
                          {formatBytesCompact(selectedVideo.file.file_size_bytes)}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl overflow-hidden border border-current/15 bg-black">
                      {canPlayInBrowser ? (
                        <video
                          key={selectedVideo!.id}
                          controls
                          playsInline
                          preload="metadata"
                          poster={selectedVideo?.file?.poster_url || heroPosterUrl}
                          className="w-full h-auto max-h-[76vh] bg-black mx-auto block"
                        >
                          <source
                            src={selectedVideo!.file!.preview_url!}
                            type={selectedVideo!.file!.mime_type || 'video/mp4'}
                          />
                          Your browser cannot play this video stream inline.
                        </video>
                      ) : selectedVideo ? (
                        <div className="aspect-video flex flex-col items-center justify-center p-8 text-center text-[#F6F3ED] space-y-3 bg-[#1E2025]">
                          <VideoOff className="w-8 h-8 opacity-65" />
                          <div className="text-[1rem] font-semibold leading-[1.35]">{activeTitle}</div>
                          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#9397A1] max-w-md tabular-nums">
                            This original master ({selectedVideo.file?.file_extension || 'cinema codec'},{' '}
                            {formatBytesCompact(selectedVideo.file?.file_size_bytes)}) is stored bit-identical
                            in private archival storage and requires a browser-ready MP4/WebM preview proxy for inline playback.
                          </p>
                        </div>
                      ) : (
                        <div className="relative aspect-video bg-[#1E2025]">
                          <img
                            src={heroPosterUrl}
                            alt="Screening frame placeholder"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover opacity-55"
                          />
                          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#F6F3ED]">
                            <Film className="w-8 h-8 mb-2 opacity-80" />
                            <div className="text-[1rem] font-semibold leading-[1.35]">Screening Player Ready</div>
                            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE] mt-1 max-w-md">
                              Attach an MP4 or WebM video deliverable in the Media Library to activate inline cinema screening.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'video_collection') {
              const colsClass = getGridColsClass(layout_settings.columns);
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="space-y-1">
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Reel Collection & Cutdowns')}
                      </h2>
                      {Boolean(content.subheading) && (
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">{String(content.subheading)}</p>
                      )}
                    </div>

                    {videoItems.length === 0 ? (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/10 p-6 text-[0.8125rem] font-normal leading-[1.5] opacity-75"
                      >
                        No video cuts linked yet. Attach project video deliverables inside the Media Library tab.
                      </div>
                    ) : (
                      <div className={`grid ${colsClass} gap-6`}>
                        {videoItems.map((vid, idx) => {
                          const isSelected = selectedVideo?.id === vid.id;
                          return (
                            <button
                              key={vid.id}
                              type="button"
                              onClick={() => setActiveVideoId(vid.id)}
                              style={themeFx.surfaceStyle}
                              className={`text-left rounded-xl border overflow-hidden transition-colors ${
                                isSelected ? 'border-current ring-1 ring-current' : 'border-current/15'
                              }`}
                            >
                              <div className="relative aspect-video bg-black">
                                <SafeMediaImage
                                  src={vid.file?.poster_url || heroPosterUrl}
                                  alt={vid.file?.display_name || `Reel ${idx + 1}`}
                                  aspectClass="aspect-video"
                                  fitMode="contain"
                                  frameClassName="opacity-85"
                                />
                                <span className="absolute inset-0 flex items-center justify-center">
                                  <span className="w-10 h-10 rounded-full bg-black/75 text-white flex items-center justify-center">
                                    <Play className="w-4 h-4 ml-0.5" />
                                  </span>
                                </span>
                              </div>
                              <div className="p-4 space-y-1">
                                <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                                  {vid.file?.display_name || vid.file?.original_filename || `Cut ${idx + 1}`}
                                </div>
                                <div className="text-[0.75rem] font-medium leading-[1.35] opacity-65 tabular-nums">
                                  {vid.file?.file_extension} · {formatBytesCompact(vid.file?.file_size_bytes)}
                                </div>
                                {vid.caption && (
                                  <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-75 line-clamp-2 pt-1">
                                    {vid.caption}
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

            if (section.section_type === 'production_info') {
              const credits = [
                { role: 'Director', value: String(content.director || 'Studio Direction') },
                { role: 'Cinematography', value: String(content.cinematography || '4K Digital Cinema') },
                { role: 'Color Grade', value: String(content.colorist || 'Rec.709 Master') },
                { role: 'Audio Mix', value: String(content.audioMix || '48kHz Stereo Master') },
              ];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                      {String(content.heading || 'Production Information')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {credits.map((c) => (
                        <div
                          key={c.role}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-5 space-y-1.5"
                        >
                          <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">{c.role}</div>
                          <div className="text-[0.9375rem] font-normal leading-[1.6] tabular-nums">{c.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'bts_gallery') {
              const colsClass = getGridColsClass(layout_settings.columns);
              const btsDeckItems: ShowcaseDeckItem[] = btsRecords.map((item, idx) => ({
                id: item.id,
                url: item.url,
                title: item.title,
                subtitle: 'Production Still',
                caption: item.caption,
                badge: 'Inspect Frame',
                metrics: [
                  { label: 'Unit', value: 'A-Cam' },
                  { label: 'Color', value: 'Rec.709' },
                  { label: 'Frame', value: `0${idx + 1}` },
                ],
              }));

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Behind the Scenes')}
                        </h2>
                        {Boolean(content.subheading) && (
                          <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">{String(content.subheading)}</p>
                        )}
                      </div>

                      <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 self-start">
                        <button
                          type="button"
                          onClick={() => setBtsView('deck')}
                          className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                            btsView === 'deck' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                          }`}
                        >
                          Showcase Deck
                        </button>
                        <button
                          type="button"
                          onClick={() => setBtsView('grid')}
                          className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                            btsView === 'grid' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                          }`}
                        >
                          Grid View
                        </button>
                      </div>
                    </div>

                    {btsView === 'deck' ? (
                      <FannedCoverFlowDeck
                        items={btsDeckItems}
                        activeIndex={btsDeckIdx}
                        onChangeIndex={setBtsDeckIdx}
                        onOpenItem={(_item, idx) => setLightboxIdx(idx)}
                        variant="detail"
                        accentColor={theme_settings.accentColor}
                        ctaLabel="Inspect Still"
                      />
                    ) : (
                      <div className={`grid ${colsClass} gap-5 items-start`}>
                        {btsRecords.map((item, idx) => {
                          const btsAspect = getAspectRatioClass(layout_settings.imageAspectRatio);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setLightboxIdx(idx)}
                              style={themeFx.surfaceStyle}
                              className="rounded-xl border border-current/10 overflow-hidden text-left group flex flex-col w-full"
                            >
                              <div className="relative w-full overflow-hidden">
                                <SafeMediaImage
                                  src={item.url}
                                  alt={item.title}
                                  aspectClass={btsAspect}
                                  fitMode={btsAspect ? 'cover' : 'adaptive'}
                                  maxNaturalHeightClass="max-h-[460px]"
                                  className={
                                    btsAspect
                                      ? 'w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500'
                                      : 'w-full h-auto max-h-[460px] object-contain block mx-auto group-hover:scale-[1.02] transition-transform duration-500'
                                  }
                                />
                                <span className="absolute top-2.5 right-2.5 p-1.5 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <div className="p-3.5 border-t border-current/10 w-full">
                                <div className="text-[1rem] font-semibold leading-[1.35] truncate">{item.title}</div>
                                {item.caption && (
                                  <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-65 truncate mt-0.5">{item.caption}</div>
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

            // Closing
            const contactHref = sanitizeHrefUrl(brand_profile.contactWebsite || studio.website_url);
            return (
              <section key={section.id} className={padClass}>
                <div className={`mx-auto ${containerClass} px-6`}>
                  <div
                    style={themeFx.surfaceStyle}
                    className="rounded-2xl border border-current/10 p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
                  >
                    <div className="space-y-2 max-w-xl">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        {brand_profile.studioName || studio.name}
                      </div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Produced by Studio')}
                      </h2>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-75">
                        {String(content.body || brand_profile.creatorBio)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {(brand_profile.contactEmail || studio.contact_email) && (
                        <a
                          href={`mailto:${brand_profile.contactEmail || studio.contact_email}`}
                          style={themeFx.buttonStyle}
                          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Contact Producer</span>
                        </a>
                      )}
                      {contactHref && (
                        <a
                          href={contactHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <span>Studio Reel</span>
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
        items={btsLightbox}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onNavigateIndex={(idx) => setLightboxIdx(idx)}
      />
    </div>
  );
}
