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
  getContainerWidthClass,
  getGridColsClass,
  getSectionPaddingClass,
  pickMediaByRoles,
  sanitizeHrefUrl,
  type LightboxItem,
  type TemplateRenderProps,
} from './templateUtils';

const VIDEO_POSTER_FALLBACK = '/src/assets/images/showcase_videography_cinema_1795779083400.jpg';
const BTS_FALLBACKS = [
  {
    id: 'bts-sample-1',
    url: '/src/assets/images/showcase_videography_cinema_1795779083400.jpg',
    title: 'On-Set Lighting Setup — A-Cam Mattebox',
    caption: 'Sample behind-the-scenes frame — attach BTS stills in Media Library.',
  },
  {
    id: 'bts-sample-2',
    url: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
    title: 'Location Scouting Frame',
    caption: 'Natural window contrast study prior to principal shoot.',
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
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const selectedVideo =
    videoItems.find((v) => v.id === activeVideoId) || videoItems[0] || null;

  const posterMedia = pickMediaByRoles(media, undefined, ['poster', 'hero']);
  const heroPosterUrl =
    selectedVideo?.file?.poster_url ||
    posterMedia[0]?.file?.preview_url ||
    project.cover_image_url ||
    VIDEO_POSTER_FALLBACK;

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
    return BTS_FALLBACKS;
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
            <span className="text-xs font-semibold uppercase tracking-[0.18em] truncate">
              {brand_profile.studioName || studio.name}
            </span>
          </div>
          <span className="text-xs font-mono opacity-65">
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
                  className="relative overflow-hidden border-b border-current/10 bg-[#0D0F0E] text-[#F7F7F4]"
                >
                  <img
                    src={heroPosterUrl}
                    alt={String(content.headline || payload.website_title)}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F0E] via-[#0D0F0E]/65 to-[#0D0F0E]/45" />

                  <div className={`relative z-10 mx-auto ${containerClass} px-6 py-16 sm:py-24`}>
                    <div className="max-w-3xl space-y-5">
                      <div className="flex flex-wrap items-center gap-4 text-xs uppercase tracking-[0.18em] text-[#DCDDDA] font-mono">
                        <span>{String(content.kicker || 'Film Screening Room')}</span>
                        {Boolean(content.runtime) && <span>{String(content.runtime)}</span>}
                        {Boolean(content.aspectSpec) && <span>{String(content.aspectSpec)}</span>}
                      </div>
                      <h1
                        style={{ fontFamily: themeFx.headingStyle.fontFamily }}
                        className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]"
                      >
                        {String(content.headline || payload.website_title)}
                      </h1>
                      {Boolean(content.lead || payload.website_description) && (
                        <p className="text-sm sm:text-base text-[#DCDDDA] leading-relaxed max-w-2xl">
                          {String(content.lead || payload.website_description)}
                        </p>
                      )}
                      <div>
                        <a
                          href="#screening-stage"
                          style={themeFx.buttonStyle}
                          className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold"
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
                        <h2 style={themeFx.headingStyle} className="text-2xl font-semibold">
                          {String(content.heading || 'Featured Screening')}
                        </h2>
                        <p className="text-xs sm:text-sm opacity-75">
                          {String(
                            content.description ||
                              'Browser screening player preserves master cinema binaries untouched.'
                          )}
                        </p>
                      </div>
                      {selectedVideo?.file && (
                        <div className="text-xs font-mono opacity-70">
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
                          className="w-full aspect-video bg-black"
                        >
                          <source
                            src={selectedVideo!.file!.preview_url!}
                            type={selectedVideo!.file!.mime_type || 'video/mp4'}
                          />
                          Your browser cannot play this video stream inline.
                        </video>
                      ) : selectedVideo ? (
                        <div className="aspect-video flex flex-col items-center justify-center p-8 text-center text-[#F7F7F4] space-y-3 bg-[#151716]">
                          <VideoOff className="w-8 h-8 opacity-65" />
                          <div className="text-base font-semibold">{activeTitle}</div>
                          <p className="text-xs text-[#9CA19C] max-w-md leading-relaxed">
                            This original master ({selectedVideo.file?.file_extension || 'cinema codec'},{' '}
                            {formatBytesCompact(selectedVideo.file?.file_size_bytes)}) is stored bit-identical
                            in private archival storage and requires a browser-ready MP4/WebM preview proxy for inline playback.
                          </p>
                        </div>
                      ) : (
                        <div className="relative aspect-video bg-[#151716]">
                          <img
                            src={heroPosterUrl}
                            alt="Screening frame placeholder"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover opacity-55"
                          />
                          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#F7F7F4]">
                            <Film className="w-8 h-8 mb-2 opacity-80" />
                            <div className="text-sm font-semibold">Screening Player Ready</div>
                            <p className="text-xs text-[#DCDDDA] mt-1 max-w-md">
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
                      <h2 style={themeFx.headingStyle} className="text-2xl font-semibold">
                        {String(content.heading || 'Reel Collection & Cutdowns')}
                      </h2>
                      {Boolean(content.subheading) && (
                        <p className="text-xs sm:text-sm opacity-75">{String(content.subheading)}</p>
                      )}
                    </div>

                    {videoItems.length === 0 ? (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/10 p-6 text-xs opacity-75"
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
                                  className="w-full h-full object-cover opacity-80"
                                />
                                <span className="absolute inset-0 flex items-center justify-center">
                                  <span className="w-10 h-10 rounded-full bg-black/75 text-white flex items-center justify-center">
                                    <Play className="w-4 h-4 ml-0.5" />
                                  </span>
                                </span>
                              </div>
                              <div className="p-4 space-y-1">
                                <div className="text-xs font-semibold truncate">
                                  {vid.file?.display_name || vid.file?.original_filename || `Cut ${idx + 1}`}
                                </div>
                                <div className="text-[11px] opacity-65 font-mono">
                                  {vid.file?.file_extension} · {formatBytesCompact(vid.file?.file_size_bytes)}
                                </div>
                                {vid.caption && (
                                  <div className="text-xs opacity-75 line-clamp-2 pt-1">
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
                    <h2 style={themeFx.headingStyle} className="text-2xl font-semibold">
                      {String(content.heading || 'Production Information')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {credits.map((c) => (
                        <div
                          key={c.role}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-5 space-y-1.5"
                        >
                          <div className="text-xs uppercase tracking-[0.14em] opacity-60">{c.role}</div>
                          <div className="text-sm font-medium">{c.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'bts_gallery') {
              const colsClass = getGridColsClass(layout_settings.columns);
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="space-y-1">
                      <h2 style={themeFx.headingStyle} className="text-2xl font-semibold">
                        {String(content.heading || 'Behind the Scenes')}
                      </h2>
                      {Boolean(content.subheading) && (
                        <p className="text-xs sm:text-sm opacity-75">{String(content.subheading)}</p>
                      )}
                    </div>
                    <div className={`grid ${colsClass} gap-5`}>
                      {btsRecords.map((item, idx) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setLightboxIdx(idx)}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 overflow-hidden text-left group"
                        >
                          <div className="relative aspect-[16/10] overflow-hidden">
                            <SafeMediaImage
                              src={item.url}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            />
                            <span className="absolute top-2.5 right-2.5 p-1.5 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                              <Maximize2 className="w-3.5 h-3.5" />
                            </span>
                          </div>
                          <div className="p-3.5">
                            <div className="text-xs font-medium truncate">{item.title}</div>
                            {item.caption && (
                              <div className="text-[11px] opacity-65 truncate mt-0.5">{item.caption}</div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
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
                      <div className="text-xs uppercase tracking-[0.16em] opacity-60">
                        {brand_profile.studioName || studio.name}
                      </div>
                      <h2 style={themeFx.headingStyle} className="text-2xl font-semibold">
                        {String(content.heading || 'Produced by Studio')}
                      </h2>
                      <p className="text-sm opacity-75 leading-relaxed">
                        {String(content.body || brand_profile.creatorBio)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {(brand_profile.contactEmail || studio.contact_email) && (
                        <a
                          href={`mailto:${brand_profile.contactEmail || studio.contact_email}`}
                          style={themeFx.buttonStyle}
                          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold"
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2.5 text-xs font-medium"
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
