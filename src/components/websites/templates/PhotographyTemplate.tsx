import { useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Grid,
  Heart,
  LayoutGrid,
  Mail,
  MapPin,
  Maximize2,
} from 'lucide-react';
import {
  FullscreenLightbox,
  SafeMediaImage,
  buildThemeSurfaceProps,
  getAspectRatioClass,
  getContainerWidthClass,
  getGridColsClass,
  getSectionPaddingClass,
  pickMediaByRoles,
  sanitizeHrefUrl,
  type LightboxItem,
  type TemplateRenderProps,
} from './templateUtils';
import {
  FannedCoverFlowDeck,
  PanoramicCurveStrip,
  type ShowcaseDeckItem,
} from './SignatureShowcaseDecks';

const PHOTO_HERO_SHOWCASE =
  '/assets/aistudio/d22830be4d01473b3e235bb7b7e3f790_e1fb90eb.jpg';

const PHOTOGRAPHY_SHOWCASE_FRAMES = [
  {
    id: 'photo-frame-1',
    url: '/assets/aistudio/d22830be4d01473b3e235bb7b7e3f790_e1fb90eb.jpg',
    title: 'Editorial Lens — Monochrome Frame',
    caption: 'Telephoto f/2.8 portrait capture with directional strobe lighting.',
    collection: 'Editorial Selects',
  },
  {
    id: 'photo-frame-2',
    url: '/assets/aistudio/dde4e9511f05882db4262091159e0726_cedf755f.jpg',
    title: 'Vertical Metropolis — Architectural Study',
    caption: 'High-contrast upward perspective framing urban geometry.',
    collection: 'Editorial Selects',
  },
  {
    id: 'photo-frame-3',
    url: '/assets/aistudio/49940f1070f586f072dfe219aa6953f4_b368b529.jpg',
    title: 'Canyon Moonrise — Natural Arch',
    caption: 'Blue-hour desert exposure aligning full moon through sculpted juniper.',
    collection: 'Editorial Selects',
  },
  {
    id: 'photo-frame-4',
    url: '/assets/aistudio/f94c3612dab9217fa82675729bf2ab62_67f1e889.jpg',
    title: 'Shutter Grip — Studio Detail',
    caption: 'Low-key monochrome macro study of prime lens barrel and tactile control.',
    collection: 'Detail Studies',
  },
];

export function PhotographyTemplate({ payload }: TemplateRenderProps) {
  const { theme_settings, layout_settings, brand_profile, sections, media, studio, project } =
    payload;
  const themeFx = buildThemeSurfaceProps(theme_settings);
  const containerClass = getContainerWidthClass(layout_settings.contentWidth);
  const padClass = getSectionPaddingClass(layout_settings.sectionSpacing);

  const [galleryMode, setGalleryMode] = useState<'masonry' | 'grid' | 'coverflow'>(
    layout_settings.galleryLayout === 'grid' ? 'grid' : 'masonry'
  );
  const [coverflowIdx, setCoverflowIdx] = useState(0);
  const [activeCollection, setActiveCollection] = useState<string>('All Plates');
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const heroMedia = pickMediaByRoles(media, undefined, ['hero', 'gallery']);
  const heroImageUrl =
    heroMedia[0]?.file?.preview_url || project.cover_image_url || PHOTO_HERO_SHOWCASE;

  const galleryRecords = useMemo(() => {
    const attached = media.filter(
      (m) =>
        ['gallery', 'hero'].includes(m.media_role) &&
        Boolean(m.file?.preview_url)
    );
    if (attached.length > 0) {
      return attached.map((m, idx) => ({
        id: m.id,
        url: m.file!.preview_url!,
        title: m.file?.display_name || m.file?.original_filename || `Plate ${idx + 1}`,
        caption: m.caption,
        collection:
          typeof m.display_settings?.collection === 'string' && m.display_settings.collection
            ? m.display_settings.collection
            : idx === 0
              ? 'Hero Plates'
              : 'Editorial',
      }));
    }
    return PHOTOGRAPHY_SHOWCASE_FRAMES;
  }, [media]);

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      galleryRecords.map((item) => ({
        id: item.id,
        url: item.url,
        title: item.title,
        caption: item.caption,
      })),
    [galleryRecords]
  );

  const favoriteCount = Object.values(favorites).filter(Boolean).length;
  const toggleFavorite = (id: string) =>
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div style={themeFx.rootStyle} className="min-h-screen transition-colors">
      {/* Minimal Studio Top Strip */}
      <header className="border-b border-current/10">
        <div
          className={`mx-auto ${containerClass} px-6 py-4 flex items-center justify-between gap-4`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {studio.logo_url && (
              <img
                src={studio.logo_url}
                alt={studio.name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded object-cover border border-current/15 shrink-0"
              />
            )}
            <span className="text-[0.875rem] font-medium leading-[1.25] truncate">
              {brand_profile.studioName || studio.name}
            </span>
          </div>
          <div className="flex items-center gap-5 text-[0.75rem] font-medium leading-[1.35] opacity-75 tabular-nums">
            {brand_profile.location && <span className="hidden sm:inline">{brand_profile.location}</span>}
            <span>{brand_profile.projectDate || 'Editorial Series'}</span>
          </div>
        </div>
      </header>

      <main>
        {sections
          .filter((sec) => sec.is_visible !== false)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((section) => {
            const content = section.section_content || {};

            if (section.section_type === 'photo_hero') {
              const heightClass =
                layout_settings.heroHeight === 'fullscreen'
                  ? 'min-h-[78vh]'
                  : layout_settings.heroHeight === 'compact'
                    ? 'min-h-[400px]'
                    : 'min-h-[540px]';

              return (
                <section
                  key={section.id}
                  className={`relative w-full overflow-hidden bg-[#16181C] text-[#F6F3ED] ${heightClass} flex items-center`}
                >
                  {/* Soft ambient atmospheric backdrop so foreground frame never has to crop */}
                  {heroImageUrl && (
                    <img
                      src={heroImageUrl}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-br from-[#16181C]/90 via-[#16181C]/75 to-[#16181C]/90" />

                  <div className="relative z-10 w-full py-12 sm:py-16 space-y-6">
                    <div className={`mx-auto w-full ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center`}>
                      <div className="lg:col-span-6 space-y-4">
                        <div className="flex flex-wrap items-center gap-4 text-[0.75rem] font-medium leading-[1.35] text-[#C5C8CE] tabular-nums">
                          <span>{String(content.kicker || 'Photography Monograph')}</span>
                          {Boolean(content.location) && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {String(content.location)}
                            </span>
                          )}
                          {Boolean(content.shootDate) && <span>{String(content.shootDate)}</span>}
                        </div>
                        <h1
                          className="font-editorial text-balance text-[2.25rem] sm:text-[2.75rem] font-normal leading-[1.15] tracking-[-0.01em]"
                        >
                          {String(content.headline || payload.website_title)}
                        </h1>
                        {Boolean(content.lead || payload.website_description) && (
                          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#C5C8CE] max-w-2xl">
                            {String(content.lead || payload.website_description)}
                          </p>
                        )}
                      </div>

                      <div className="lg:col-span-6">
                        {heroImageUrl ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (lightboxItems.length > 0) setLightboxIdx(0);
                            }}
                            className="group relative w-full rounded-2xl border border-white/10 bg-black/35 p-2 sm:p-3 overflow-hidden flex items-center justify-center"
                            aria-label="Inspect full resolution cover frame"
                          >
                            <img
                              src={heroImageUrl}
                              alt={String(content.headline || payload.website_title)}
                              referrerPolicy="no-referrer"
                              className="w-full h-auto max-h-[60vh] object-contain rounded-xl transition-transform duration-500 group-hover:scale-[1.01]"
                            />
                            {lightboxItems.length > 0 && (
                              <span className="absolute top-4 right-4 p-2 rounded-lg bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                <Maximize2 className="w-4 h-4" />
                              </span>
                            )}
                          </button>
                        ) : (
                          <div className="w-full min-h-[280px] rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-8 flex flex-col items-center justify-center text-center space-y-2.5">
                            <Camera className="w-7 h-7 text-[#9BB4FF] opacity-80" />
                            <div className="text-[0.9375rem] font-semibold text-[#F6F3ED]">
                              Cover Photograph Frame
                            </div>
                            <p className="text-[0.8125rem] leading-[1.5] text-[#C5C8CE] max-w-sm">
                              Attach photography deliverables or set a project cover in Media Library to display the hero plate here.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {galleryRecords.length > 1 && (
                      <PanoramicCurveStrip
                        items={galleryRecords.slice(0, 5).map((item) => ({
                          id: item.id,
                          url: item.url,
                          title: item.title,
                          category: item.collection,
                        }))}
                        onSelectItem={(item) => {
                          const found = galleryRecords.findIndex((g) => g.id === item.id);
                          setLightboxIdx(found >= 0 ? found : 0);
                        }}
                      />
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'photographer_intro') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start`}
                  >
                    <div className="lg:col-span-5 space-y-2">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        Photographer Statement
                      </div>
                      <h2
                        style={themeFx.headingStyle}
                        className="text-[1.3125rem] font-semibold leading-[1.3]"
                      >
                        {String(content.heading || 'About This Series')}
                      </h2>
                    </div>
                    <div className="lg:col-span-7 space-y-4">
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-85 whitespace-pre-line">
                        {String(content.body || payload.website_description)}
                      </p>
                      {Boolean(content.cameraNotes) && (
                        <div className="pt-3 border-t border-current/10 flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] opacity-70 tabular-nums">
                          <Camera className="w-3.5 h-3.5 shrink-0" />
                          <span>{String(content.cameraNotes)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'photo_collection') {
              const rawCols = Array.isArray(content.collections)
                ? (content.collections as string[])
                : ['All Plates', 'Hero Plates', 'Editorial'];
              const collections = rawCols.length > 0 ? rawCols : ['All Plates'];
              const allowFavorites = content.allowFavorites !== false;

              const visiblePlates = galleryRecords.filter((item) => {
                if (showFavoritesOnly && !favorites[item.id]) return false;
                if (activeCollection === 'All Plates' || activeCollection === collections[0]) {
                  return true;
                }
                return item.collection === activeCollection;
              });

              const aspectClass = getAspectRatioClass(layout_settings.imageAspectRatio);
              const colsClass = getGridColsClass(layout_settings.columns);

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-8`}>
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                      <div className="space-y-2">
                        <h2
                          style={themeFx.headingStyle}
                          className="text-[1.3125rem] font-semibold leading-[1.3]"
                        >
                          {String(content.heading || 'Curated Image Collection')}
                        </h2>
                        {Boolean(content.subheading) && (
                          <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-70">
                            {String(content.subheading)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {allowFavorites && (
                          <button
                            type="button"
                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-current/15 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] tabular-nums hover:border-current/40 transition-colors"
                          >
                            <Heart className="w-3.5 h-3.5" />
                            <span>
                              Favorites ({favoriteCount})
                              {showFavoritesOnly ? ' · Active' : ''}
                            </span>
                          </button>
                        )}

                        <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5">
                          <button
                            type="button"
                            onClick={() => setGalleryMode('coverflow')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[0.875rem] font-medium leading-[1.25] whitespace-nowrap shrink-0 ${
                              galleryMode === 'coverflow'
                                ? 'bg-[#24262B] text-[#F6F3ED]'
                                : 'opacity-70'
                            }`}
                          >
                            <span>Coverflow</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setGalleryMode('masonry')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[0.875rem] font-medium leading-[1.25] whitespace-nowrap shrink-0 ${
                              galleryMode === 'masonry'
                                ? 'bg-[#24262B] text-[#F6F3ED]'
                                : 'opacity-70'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span>Masonry</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setGalleryMode('grid')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[0.875rem] font-medium leading-[1.25] whitespace-nowrap shrink-0 ${
                              galleryMode === 'grid'
                                ? 'bg-[#24262B] text-[#F6F3ED]'
                                : 'opacity-70'
                            }`}
                          >
                            <Grid className="w-3.5 h-3.5" />
                            <span>Grid</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Collection Tabs */}
                    <div className="flex flex-wrap items-center gap-5 border-b border-current/10 pb-3">
                      {collections.map((col) => {
                        const isActive = activeCollection === col;
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setActiveCollection(col)}
                            className={`text-[0.875rem] font-medium leading-[1.25] pb-1 border-b-2 transition-colors ${
                              isActive
                                ? 'border-current opacity-100'
                                : 'border-transparent opacity-55 hover:opacity-90'
                            }`}
                          >
                            {col}
                          </button>
                        );
                      })}
                    </div>

                    {visiblePlates.length === 0 ? (
                      <div className="rounded-xl border border-current/15 p-10 text-center text-[0.9375rem] font-normal leading-[1.6] opacity-75">
                        {galleryRecords.length === 0
                          ? 'No photography plates attached yet. Upload or link project photographs in Media Library.'
                          : 'No frames match this filter yet.'}
                      </div>
                    ) : galleryMode === 'coverflow' ? (
                      <FannedCoverFlowDeck
                        items={visiblePlates.map(
                          (plate): ShowcaseDeckItem => ({
                            id: plate.id,
                            url: plate.url,
                            title: plate.title,
                            caption: plate.caption,
                            category: plate.collection,
                          })
                        )}
                        activeIndex={coverflowIdx}
                        onChangeIndex={setCoverflowIdx}
                        onOpenItem={(item) => {
                          const globalIdx = galleryRecords.findIndex((g) => g.id === item.id);
                          setLightboxIdx(globalIdx >= 0 ? globalIdx : 0);
                        }}
                        variant="gallery"
                        accentColor={theme_settings.accentColor}
                        favorites={allowFavorites ? favorites : undefined}
                        onToggleFavorite={allowFavorites ? toggleFavorite : undefined}
                        ctaLabel="Inspect Plate"
                      />
                    ) : galleryMode === 'masonry' ? (
                      <div
                        className={
                          layout_settings.columns === 2
                            ? 'columns-1 md:columns-2 gap-6 space-y-6'
                            : layout_settings.columns === 4
                              ? 'columns-1 sm:columns-2 lg:columns-4 gap-5 space-y-5'
                              : 'columns-1 sm:columns-2 lg:columns-3 gap-6 space-y-6'
                        }
                      >
                        {visiblePlates.map((plate) => {
                          const globalIdx = galleryRecords.findIndex((g) => g.id === plate.id);
                          const isFav = Boolean(favorites[plate.id]);
                          return (
                            <article
                              key={plate.id}
                              style={themeFx.surfaceStyle}
                              className="break-inside-avoid rounded-xl border border-current/10 overflow-hidden group"
                            >
                              <button
                                type="button"
                                onClick={() => setLightboxIdx(globalIdx >= 0 ? globalIdx : 0)}
                                className="relative block w-full text-left overflow-hidden"
                              >
                                <SafeMediaImage
                                  src={plate.url}
                                  alt={plate.title}
                                  fitMode="adaptive"
                                  maxNaturalHeightClass="max-h-[75vh]"
                                  className="w-full h-auto max-h-[75vh] object-contain block mx-auto group-hover:scale-[1.02] transition-transform duration-500"
                                />
                                <span className="absolute top-3 right-3 p-1.5 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </span>
                              </button>
                              <div className="p-3.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-[1rem] font-semibold leading-[1.35] truncate">{plate.title}</div>
                                  {plate.caption && (
                                    <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-65 truncate mt-0.5">
                                      {plate.caption}
                                    </div>
                                  )}
                                </div>
                                {allowFavorites && (
                                  <button
                                    type="button"
                                    onClick={() => toggleFavorite(plate.id)}
                                    className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] shrink-0 opacity-80 hover:opacity-100"
                                    aria-label={`Favorite ${plate.title}`}
                                  >
                                    <Heart
                                      className={`w-3.5 h-3.5 ${
                                        isFav ? 'fill-current' : ''
                                      }`}
                                    />
                                    <span>{isFav ? 'Saved' : 'Save'}</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className={`grid ${colsClass} gap-6 items-start`}>
                        {visiblePlates.map((plate) => {
                          const globalIdx = galleryRecords.findIndex((g) => g.id === plate.id);
                          const isFav = Boolean(favorites[plate.id]);
                          return (
                            <article
                              key={plate.id}
                              style={themeFx.surfaceStyle}
                              className="rounded-xl border border-current/10 overflow-hidden group flex flex-col"
                            >
                              <button
                                type="button"
                                onClick={() => setLightboxIdx(globalIdx >= 0 ? globalIdx : 0)}
                                className="relative block w-full text-left overflow-hidden"
                              >
                                <SafeMediaImage
                                  src={plate.url}
                                  alt={plate.title}
                                  aspectClass={aspectClass}
                                  fitMode={aspectClass ? 'cover' : 'adaptive'}
                                  maxNaturalHeightClass="max-h-[460px]"
                                  className={
                                    aspectClass
                                      ? 'w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500'
                                      : 'w-full h-auto max-h-[460px] object-contain block mx-auto group-hover:scale-[1.02] transition-transform duration-500'
                                  }
                                />
                              </button>
                              <div className="p-3.5 flex items-center justify-between gap-3 border-t border-current/10">
                                <div className="min-w-0">
                                  <div className="text-[1rem] font-semibold leading-[1.35] truncate">{plate.title}</div>
                                  {plate.caption && (
                                    <div className="text-[0.8125rem] font-normal leading-[1.5] opacity-65 truncate mt-0.5">
                                      {plate.caption}
                                    </div>
                                  )}
                                </div>
                                {allowFavorites && (
                                  <button
                                    type="button"
                                    onClick={() => toggleFavorite(plate.id)}
                                    className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] shrink-0"
                                  >
                                    <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                                    <span>{isFav ? 'Saved' : 'Save'}</span>
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'project_info') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                      {String(content.heading || 'Project Information')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
                      <div style={themeFx.surfaceStyle} className="rounded-xl border border-current/10 p-5 space-y-1">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">Location</div>
                        <div className="text-[0.9375rem] font-normal leading-[1.6]">{String(content.location || brand_profile.location || 'Studio')}</div>
                      </div>
                      <div style={themeFx.surfaceStyle} className="rounded-xl border border-current/10 p-5 space-y-1">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">Date</div>
                        <div className="text-[0.9375rem] font-normal leading-[1.6] tabular-nums">{String(content.dateLabel || brand_profile.projectDate || '2026')}</div>
                      </div>
                      <div style={themeFx.surfaceStyle} className="rounded-xl border border-current/10 p-5 space-y-1">
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">Archive Fidelity</div>
                        <div className="text-[0.9375rem] font-normal leading-[1.6]">
                          {String(content.deliverableSummary || 'Calibrated previews + lossless originals')}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            // Closing Brand & Studio Info
            const contactHref = sanitizeHrefUrl(brand_profile.contactWebsite || studio.website_url);
            return (
              <section key={section.id} className={padClass}>
                <div className={`mx-auto ${containerClass} px-6`}>
                  <div
                    style={themeFx.surfaceStyle}
                    className="rounded-2xl border border-current/10 p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6"
                  >
                    <div className="space-y-2 max-w-xl">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">
                        {brand_profile.studioName || studio.name}
                      </div>
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'End of Presentation')}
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
                          <span>Contact Photographer</span>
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
        items={lightboxItems}
        activeIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onNavigateIndex={(idx) => setLightboxIdx(idx)}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
      />
    </div>
  );
}
