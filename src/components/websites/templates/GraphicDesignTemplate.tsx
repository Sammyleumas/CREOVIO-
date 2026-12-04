import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Layers,
  Mail,
  Maximize2,
  MoveHorizontal,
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
import { VerticalPerspectiveStack, type ShowcaseDeckItem } from './SignatureShowcaseDecks';

const POSTER_HERO_SHOWCASE =
  '/src/assets/images/poster_campaign_showcase_1796375888583.jpg';

const GRAPHIC_DESIGN_SHOWCASE_FRAMES = [
  {
    id: 'poster-frame-1',
    url: '/src/assets/images/poster_campaign_showcase_1796375888583.jpg',
    title: 'Swiss Typographic Exhibition Series',
    caption: 'Large-format gallery installation framed in brushed aluminum under warm spotlighting.',
    category: 'Flyers & Posters',
  },
  {
    id: 'poster-frame-2',
    url: '/src/assets/images/poster_vertical_print_1796375888539.jpg',
    title: 'Cultural Festival Print Edition',
    caption: 'Uncoated cotton art poster with expressive indigo and burnt amber ink plates.',
    category: 'Flyers & Posters',
  },
  {
    id: 'poster-frame-3',
    url: '/src/assets/images/poster_social_flatlay_1796375888858.jpg',
    title: 'Urban Beat Campaign & Social Suite',
    caption: 'Embossed event flyers paired with synchronized social carousel device frames.',
    category: 'Social Media',
  },
  {
    id: 'poster-frame-4',
    url: '/src/assets/images/poster_campaign_showcase_1796375888583.jpg',
    title: 'Gallery Wall Environmental Mockup',
    caption: 'Full-scale architectural wall framing demonstrating real-world poster contrast.',
    category: 'Mockups',
  },
];

export function GraphicDesignTemplate({ payload }: TemplateRenderProps) {
  const { theme_settings, layout_settings, brand_profile, sections, media, studio, project } =
    payload;
  const themeFx = buildThemeSurfaceProps(theme_settings);
  const containerClass = getContainerWidthClass(layout_settings.contentWidth);
  const padClass = getSectionPaddingClass(layout_settings.sectionSpacing);

  const [activeCategory, setActiveCategory] = useState('All Works');
  const [galleryView, setGalleryView] = useState<'stack' | 'grid'>('stack');
  const [stackIdx, setStackIdx] = useState(0);
  const [sliderPercent, setSliderPercent] = useState(52);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const heroMedia = pickMediaByRoles(media, undefined, ['hero', 'mockup', 'gallery']);
  const heroImageUrl =
    heroMedia[0]?.file?.preview_url || project.cover_image_url || POSTER_HERO_SHOWCASE;

  const galleryRecords = useMemo(() => {
    const attached = media.filter(
      (m) =>
        ['gallery', 'mockup', 'hero'].includes(m.media_role) &&
        Boolean(m.file?.preview_url)
    );
    if (attached.length === 0) {
      return GRAPHIC_DESIGN_SHOWCASE_FRAMES;
    }
    return attached.map((m, idx) => ({
      id: m.id,
      url: m.file!.preview_url!,
      title: m.file?.display_name || m.file?.original_filename || `Artwork ${idx + 1}`,
      caption: m.caption,
      category:
        m.media_role === 'mockup'
          ? 'Mockups'
          : typeof m.display_settings?.category === 'string' && m.display_settings.category
            ? m.display_settings.category
            : 'Flyers & Posters',
    }));
  }, [media]);

  const mockupMedia = media.filter((m) => m.media_role === 'mockup' && m.file?.preview_url);
  const beforeItem = media.find((m) => m.media_role === 'before_image' && m.file?.preview_url);
  const afterItem = media.find((m) => m.media_role === 'after_image' && m.file?.preview_url);

  const lightboxItems: LightboxItem[] = galleryRecords.map((g) => ({
    id: g.id,
    url: g.url,
    title: g.title,
    caption: g.caption,
  }));

  return (
    <div style={themeFx.rootStyle} className="min-h-screen transition-colors">
      <header className="border-b border-current/10">
        <div
          className={`mx-auto ${containerClass} px-6 py-4 flex items-center justify-between gap-4`}
        >
          <span className="text-[0.875rem] font-medium leading-[1.25]">
            {brand_profile.studioName || studio.name}
          </span>
          <span className="text-[0.75rem] font-medium leading-[1.35] opacity-65">Graphic Design Case Study</span>
        </div>
      </header>

      <main>
        {sections
          .filter((sec) => sec.is_visible !== false)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((section) => {
            const content = section.section_content || {};

            if (section.section_type === 'design_hero') {
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div
                    className={`mx-auto ${containerClass} px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center`}
                  >
                    <div className="lg:col-span-6 space-y-5">
                      <div className="text-[0.75rem] font-medium leading-[1.35] opacity-65">
                        {String(content.kicker || 'Graphic Design Portfolio')}
                      </div>
                      <h1
                        style={themeFx.headingStyle}
                        className="text-balance text-[1.875rem] sm:text-[2.25rem] font-semibold leading-[1.2] tracking-[-0.01em]"
                      >
                        {String(content.headline || payload.website_title)}
                      </h1>
                      <p className="text-[0.9375rem] font-normal leading-[1.6] opacity-80 max-w-xl">
                        {String(content.lead || payload.website_description)}
                      </p>
                    </div>
                    <div className="lg:col-span-6">
                      {heroImageUrl ? (
                        <div className="rounded-2xl overflow-hidden border border-current/15 bg-black/[0.03] dark:bg-white/[0.04]">
                          <SafeMediaImage
                            src={heroImageUrl}
                            alt={String(content.headline || payload.website_title)}
                            fitMode="adaptive"
                            maxNaturalHeightClass="max-h-[560px]"
                          />
                        </div>
                      ) : (
                        <div
                          style={themeFx.surfaceStyle}
                          className="rounded-2xl border border-dashed border-current/20 min-h-[260px] p-8 flex flex-col items-center justify-center text-center space-y-2"
                        >
                          <Layers className="w-6 h-6 opacity-60" />
                          <div className="text-[0.9375rem] font-semibold">Key Visual Frame</div>
                          <p className="text-[0.8125rem] opacity-70 max-w-xs">
                            Attach your campaign poster or hero artwork in Media Library.
                          </p>
                        </div>
                      )}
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
                    <div className="lg:col-span-4 space-y-2">
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Creative Overview')}
                      </h2>
                      {Boolean(content.formatTags) && (
                        <div className="text-[0.75rem] font-medium leading-[1.35] opacity-65">
                          {String(content.formatTags)}
                        </div>
                      )}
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

            if (section.section_type === 'design_gallery') {
              const categories = Array.isArray(content.categories)
                ? (content.categories as string[])
                : ['All Works', 'Flyers & Posters', 'Social Media', 'Mockups'];

              const filtered = galleryRecords.filter((g) =>
                activeCategory === 'All Works' ? true : g.category === activeCategory
              );
              const colsClass = getGridColsClass(layout_settings.columns);
              const aspectClass = getAspectRatioClass(layout_settings.imageAspectRatio);

              const stackItems: ShowcaseDeckItem[] = filtered.map((item) => ({
                id: item.id,
                url: item.url,
                title: item.title,
                caption: item.caption,
                category: item.category,
              }));

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                      <div className="space-y-3">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Design Gallery')}
                        </h2>
                        <div className="flex flex-wrap gap-4 border-b border-current/10 pb-2">
                          {categories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                setActiveCategory(cat);
                                setStackIdx(0);
                              }}
                              className={`text-[0.875rem] font-medium leading-[1.25] pb-1 border-b-2 transition-colors ${
                                activeCategory === cat
                                  ? 'border-current opacity-100'
                                  : 'border-transparent opacity-55 hover:opacity-90'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 self-start">
                        <button
                          type="button"
                          onClick={() => setGalleryView('stack')}
                          className={`px-3 py-1 rounded text-[0.8125rem] font-medium whitespace-nowrap ${
                            galleryView === 'stack' ? 'bg-[#24262B] text-[#F6F3ED]' : 'opacity-70'
                          }`}
                        >
                          Perspective Stack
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
                    </div>

                    {filtered.length === 0 ? (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/15 p-10 text-center text-[0.9375rem] opacity-75"
                      >
                        {galleryRecords.length === 0
                          ? 'No design deliverables attached yet. Upload posters, social creatives, or mockups in Media Library.'
                          : 'No deliverables match this category.'}
                      </div>
                    ) : galleryView === 'stack' && stackItems.length > 0 ? (
                      <VerticalPerspectiveStack
                        items={stackItems}
                        activeIndex={stackIdx}
                        onChangeIndex={setStackIdx}
                        onOpenItem={(item) => {
                          const globalIdx = galleryRecords.findIndex((g) => g.id === item.id);
                          setLightboxIdx(globalIdx >= 0 ? globalIdx : 0);
                        }}
                      />
                    ) : (
                      <div className={`grid ${colsClass} gap-6 items-start`}>
                        {filtered.map((item) => {
                          const globalIdx = galleryRecords.findIndex((g) => g.id === item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setLightboxIdx(globalIdx >= 0 ? globalIdx : 0)}
                              style={themeFx.surfaceStyle}
                              className="rounded-xl border border-current/10 overflow-hidden text-left group flex flex-col w-full"
                            >
                              <div className="relative w-full overflow-hidden">
                                <SafeMediaImage
                                  src={item.url}
                                  alt={item.title}
                                  aspectClass={aspectClass}
                                  fitMode={aspectClass ? 'cover' : 'adaptive'}
                                  maxNaturalHeightClass="max-h-[460px]"
                                  className={
                                    aspectClass
                                      ? 'w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500'
                                      : 'w-full h-auto max-h-[460px] object-contain block mx-auto group-hover:scale-[1.02] transition-transform duration-500'
                                  }
                                />
                                <span className="absolute top-3 right-3 p-1.5 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <div className="p-4 space-y-1 border-t border-current/10 w-full">
                                <div className="text-[1rem] font-semibold leading-[1.35] truncate">{item.title}</div>
                                <div className="text-[0.75rem] font-medium leading-[1.35] opacity-60">{item.category}</div>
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

            if (section.section_type === 'mockup_showcase') {
              const displayMocks =
                mockupMedia.length > 0
                  ? mockupMedia.map((m, i) => ({
                      id: m.id,
                      url: m.file!.preview_url!,
                      title: m.caption || m.file?.display_name || `Mockup ${i + 1}`,
                    }))
                  : [
                      {
                        id: 'mockup-showcase-1',
                        url: '/src/assets/images/poster_campaign_showcase_1796375888583.jpg',
                        title: 'Architectural Gallery Wall Staging',
                      },
                      {
                        id: 'mockup-showcase-2',
                        url: '/src/assets/images/poster_social_flatlay_1796375888858.jpg',
                        title: 'Print Flyers & Social Device Suite',
                      },
                    ];

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="max-w-2xl space-y-1">
                      <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                        {String(content.heading || 'Real-World Mockups')}
                      </h2>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">{String(content.body || '')}</p>
                    </div>
                    {displayMocks.length === 0 ? (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/15 p-6 text-[0.8125rem] opacity-75"
                      >
                        Attach mockup assets with the Mockup role in Media Library to showcase print and environmental applications here.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                        {displayMocks.map((mock) => {
                          const mockAspect = getAspectRatioClass(layout_settings.imageAspectRatio);
                          return (
                            <div
                              key={mock.id}
                              style={themeFx.surfaceStyle}
                              className="rounded-2xl border border-current/10 overflow-hidden"
                            >
                              <SafeMediaImage
                                src={mock.url}
                                alt={mock.title}
                                aspectClass={mockAspect}
                                fitMode={mockAspect ? 'cover' : 'adaptive'}
                                maxNaturalHeightClass="max-h-[520px]"
                              />
                              <div className="p-4 text-[1rem] font-semibold leading-[1.35] border-t border-current/10">
                                {mock.title}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'before_after') {
              const beforeUrl = beforeItem?.file?.preview_url || '';
              const afterUrl = afterItem?.file?.preview_url || '';
              const hasComparisonMedia = Boolean(beforeUrl && afterUrl);

              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                          {String(content.heading || 'Before & After Comparison')}
                        </h2>
                        <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">
                          {String(
                            content.summary ||
                              'Adjust the slider to compare early layout drafts against final artwork.'
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-[0.75rem] font-medium leading-[1.35] opacity-75">
                        <span>{String(content.beforeLabel || 'Concept')}</span>
                        <MoveHorizontal className="w-3.5 h-3.5" />
                        <span>{String(content.afterLabel || 'Final')}</span>
                      </div>
                    </div>

                    {hasComparisonMedia ? (
                      <>
                        <div className="relative rounded-2xl overflow-hidden border border-current/15 select-none bg-[#16181C]">
                          <img
                            src={afterUrl}
                            alt={String(content.afterLabel || 'Final design')}
                            referrerPolicy="no-referrer"
                            className="block w-full h-auto max-h-[660px] object-contain mx-auto"
                          />

                          <div
                            className="absolute inset-0 overflow-hidden border-r-2 border-[#315BDB]"
                            style={{ clipPath: `inset(0 ${100 - sliderPercent}% 0 0)` }}
                          >
                            <img
                              src={beforeUrl}
                              alt={String(content.beforeLabel || 'Before design')}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>

                          <div
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#315BDB] text-white flex items-center justify-center shadow-lg pointer-events-none"
                            style={{ left: `${sliderPercent}%` }}
                          >
                            <MoveHorizontal className="w-4 h-4" />
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[0.75rem] font-medium leading-[1.35] opacity-65">Split Ratio</span>
                          <input
                            type="range"
                            min={5}
                            max={95}
                            value={sliderPercent}
                            onChange={(e) => setSliderPercent(Number(e.target.value))}
                            aria-label="Before and after comparison split slider"
                            className="flex-1 accent-[#315BDB]"
                          />
                          <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums opacity-75">
                            {sliderPercent}%
                          </span>
                        </div>
                      </>
                    ) : (
                      <div
                        style={themeFx.surfaceStyle}
                        className="rounded-xl border border-current/15 p-6 text-[0.8125rem] opacity-75"
                      >
                        Assign <code className="font-mono">before_image</code> and{' '}
                        <code className="font-mono">after_image</code> media roles in Media Library to activate the interactive comparison slider.
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            if (section.section_type === 'design_explanations') {
              const notes = Array.isArray(content.notes)
                ? (content.notes as Array<{ title?: string; detail?: string }>)
                : [];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-6`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3] flex items-center gap-2">
                      <Layers className="w-5 h-5" />
                      <span>{String(content.heading || 'Design Rationale')}</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {notes.map((n, idx) => (
                        <div
                          key={idx}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-6 space-y-2"
                        >
                          <div className="text-[1rem] font-semibold leading-[1.35]">{n.title || `Note ${idx + 1}`}</div>
                          <p className="text-[0.8125rem] font-normal leading-[1.5] opacity-75">{n.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.section_type === 'deliverables_list') {
              const items = Array.isArray(content.items) ? (content.items as string[]) : [];
              return (
                <section key={section.id} className={`border-b border-current/10 ${padClass}`}>
                  <div className={`mx-auto ${containerClass} px-6 space-y-5`}>
                    <h2 style={themeFx.headingStyle} className="text-[1.3125rem] font-semibold leading-[1.3]">
                      {String(content.heading || 'Included Deliverables')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {items.map((item, idx) => (
                        <div
                          key={idx}
                          style={themeFx.surfaceStyle}
                          className="rounded-xl border border-current/10 p-4 flex items-start gap-2.5 text-[0.8125rem] font-normal leading-[1.5]"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#657F70]" />
                          <span>{item}</span>
                        </div>
                      ))}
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
                        {String(content.heading || 'Studio Attribution')}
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
                          <span>Contact Designer</span>
                        </a>
                      )}
                      {contactHref && (
                        <a
                          href={contactHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2]"
                        >
                          <span>Portfolio</span>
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
