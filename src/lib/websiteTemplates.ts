import type {
  BrandColorSwatch,
  ProjectWebsiteRecord,
  WebsiteBrandProfile,
  WebsiteLayoutSettings,
  WebsiteSectionRecord,
  WebsiteSeoSettings,
  WebsiteTemplateType,
  WebsiteThemeSettings,
} from '../types/websiteBuilder';
import type { TemplateCategory } from '../types/database';

export interface TemplateBlueprint {
  type: WebsiteTemplateType;
  name: string;
  tagline: string;
  description: string;
  suitableCategory: string;
  previewImageUrl: string;
  highlights: string[];
  defaultTheme: WebsiteThemeSettings;
  defaultLayout: WebsiteLayoutSettings;
  availableSectionTypes: Array<{
    sectionType: string;
    label: string;
    description: string;
    defaultContent: Record<string, unknown>;
  }>;
  createDefaultSections: (projectTitle: string, projectDescription: string) => WebsiteSectionRecord[];
}

function makeSectionId(prefix: string, index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sec-${prefix}-${index}-${Date.now().toString(36)}`;
}

export const TEMPLATE_THEME_PRESETS: Record<WebsiteTemplateType, WebsiteThemeSettings> = {
  photography: {
    primaryColor: '#171918',
    secondaryColor: '#4F544F',
    backgroundColor: '#F7F7F4',
    surfaceColor: '#FFFFFF',
    textColor: '#171918',
    accentColor: '#B7D96C',
    headingFont: 'luxury_serif',
    bodyFont: 'modern_sans',
    buttonStyle: 'solid',
  },
  videography: {
    primaryColor: '#F7F7F4',
    secondaryColor: '#9CA19C',
    backgroundColor: '#111312',
    surfaceColor: '#1B1E1C',
    textColor: '#F7F7F4',
    accentColor: '#B7D96C',
    headingFont: 'architectural',
    bodyFont: 'modern_sans',
    buttonStyle: 'solid',
  },
  graphic_design: {
    primaryColor: '#171918',
    secondaryColor: '#52525B',
    backgroundColor: '#F7F7F4',
    surfaceColor: '#FFFFFF',
    textColor: '#171918',
    accentColor: '#B7D96C',
    headingFont: 'architectural',
    bodyFont: 'modern_sans',
    buttonStyle: 'outline',
  },
  brand_identity: {
    primaryColor: '#171918',
    secondaryColor: '#6C706C',
    backgroundColor: '#F4F3EF',
    surfaceColor: '#FFFFFF',
    textColor: '#171918',
    accentColor: '#B7D96C',
    headingFont: 'luxury_serif',
    bodyFont: 'editorial',
    buttonStyle: 'minimal',
  },
  web_design_dev: {
    primaryColor: '#171918',
    secondaryColor: '#4F544F',
    backgroundColor: '#F7F7F4',
    surfaceColor: '#FFFFFF',
    textColor: '#171918',
    accentColor: '#B7D96C',
    headingFont: 'architectural',
    bodyFont: 'modern_sans',
    buttonStyle: 'solid',
  },
};

export const TEMPLATE_BLUEPRINTS: Record<WebsiteTemplateType, TemplateBlueprint> = {
  photography: {
    type: 'photography',
    name: 'Photography Presentation',
    tagline: 'Editorial image-first gallery with fullscreen lightbox & shot curation',
    description:
      'Designed for architectural, portrait, editorial, and commercial photography projects with full-bleed cover plates, masonry/grid switching, collection grouping, EXIF context, and favorites curation.',
    suitableCategory: 'Photography',
    previewImageUrl: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
    highlights: [
      'Full-bleed photographic hero & location metadata',
      'Masonry & uniform grid gallery with collection filters',
      'Fullscreen keyboard-navigable lightbox & favorites tray',
      'Separated optimized web previews preserving RAW/TIFF originals',
    ],
    defaultTheme: TEMPLATE_THEME_PRESETS.photography,
    defaultLayout: {
      contentWidth: 'wide',
      sectionSpacing: 'airy',
      alignment: 'left',
      galleryLayout: 'masonry',
      columns: 3,
      imageAspectRatio: 'auto',
      heroHeight: 'tall',
      backgroundStyle: 'clean',
    },
    availableSectionTypes: [
      {
        sectionType: 'photo_hero',
        label: 'Cover Hero',
        description: 'Full-width editorial cover photograph with title and shoot metadata.',
        defaultContent: {
          kicker: 'Photography Monograph',
          headline: '',
          lead: '',
          location: 'Lagos & London',
          shootDate: 'Autumn 2026',
        },
      },
      {
        sectionType: 'photographer_intro',
        label: 'Photographer Note',
        description: 'Editorial introduction from the photographer and creative intent.',
        defaultContent: {
          heading: 'Editorial Direction',
          body: 'Photographed on medium-format digital with natural directional light to preserve tonal nuance across highlights and architectural shadows.',
          cameraNotes: 'Medium Format 50MP · 35mm & 80mm Primes',
        },
      },
      {
        sectionType: 'photo_collection',
        label: 'Photography Gallery',
        description: 'Masonry or grid gallery with collection groups, captions, favorites, and fullscreen viewer.',
        defaultContent: {
          heading: 'Selected Plates & Collections',
          subheading: 'Browse contact plates by series or open any frame in fullscreen.',
          collections: ['All Plates', 'Editorial Selects', 'Detail Studies'],
          allowFavorites: true,
        },
      },
      {
        sectionType: 'project_info',
        label: 'Project Specifications',
        description: 'Location, date, deliverables breakdown, and usage context.',
        defaultContent: {
          heading: 'Commission Details',
          location: 'Studio & On-Location',
          dateLabel: 'November 2026',
          deliverableSummary: 'Color-calibrated editorial web selects paired with archival lossless masters.',
        },
      },
      {
        sectionType: 'closing_brand',
        label: 'Closing & Studio Credits',
        description: 'Final reflection and studio contact details.',
        defaultContent: {
          heading: 'Thank you for reviewing this collection',
          body: 'Reach out directly for print licensing, additional selects, or bespoke commissions.',
        },
      },
    ],
    createDefaultSections: (projectTitle, projectDescription) => [
      {
        id: makeSectionId('photo', 1),
        section_type: 'photo_hero',
        section_title: 'Cover Photograph Hero',
        section_content: {
          kicker: 'Photography Presentation',
          headline: projectTitle,
          lead: projectDescription || 'Curated photographic series presented in calibrated web fidelity.',
          location: 'On Location',
          shootDate: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        },
        display_settings: { paddingY: 'airy' },
        is_visible: true,
        sort_order: 0,
      },
      {
        id: makeSectionId('photo', 2),
        section_type: 'photographer_intro',
        section_title: 'Photographer Introduction',
        section_content: {
          heading: 'About This Series',
          body:
            projectDescription ||
            'An intimate exploration of light, form, and quiet architectural rhythm curated for client presentation.',
          cameraNotes: 'Calibrated sRGB Web Previews · Lossless Originals Archived Separately',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 1,
      },
      {
        id: makeSectionId('photo', 3),
        section_type: 'photo_collection',
        section_title: 'Masonry Photography Gallery',
        section_content: {
          heading: 'Curated Image Collection',
          subheading: 'Select frames to shortlist favorites or launch fullscreen inspection.',
          collections: ['All Plates', 'Hero Plates', 'Editorial'],
          allowFavorites: true,
        },
        display_settings: { galleryLayout: 'masonry', columns: 3 },
        is_visible: true,
        sort_order: 2,
      },
      {
        id: makeSectionId('photo', 4),
        section_type: 'project_info',
        section_title: 'Location, Date & Specs',
        section_content: {
          heading: 'Project Information',
          location: 'Studio Session',
          dateLabel: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
          deliverableSummary: 'High-dynamic-range web plates and master studio deliverables.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 3,
      },
      {
        id: makeSectionId('photo', 5),
        section_type: 'closing_brand',
        section_title: 'Closing & Creator Branding',
        section_content: {
          heading: 'End of Presentation',
          body: 'Presented by the studio. Contact us for licensing inquiries or private archive access.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 4,
      },
    ],
  },

  videography: {
    type: 'videography',
    name: 'Videography Presentation',
    tagline: 'Cinematic screening room with reel collections & production credits',
    description:
      'Built for commercial films, music videos, and documentary edits featuring a responsive cinema player, reel thumbnails, graceful format fallbacks for non-web codecs, production notes, and BTS gallery.',
    suitableCategory: 'Videography',
    previewImageUrl: '/src/assets/images/showcase_videography_cinema_1795779083400.jpg',
    highlights: [
      'Cinematic widescreen hero & screening player',
      'Multi-reel video collection with poster thumbnails',
      'Non-destructive playback guard for ProRes / RAW cinema files',
      'Director credits, technical specs & behind-the-scenes strip',
    ],
    defaultTheme: TEMPLATE_THEME_PRESETS.videography,
    defaultLayout: {
      contentWidth: 'wide',
      sectionSpacing: 'airy',
      alignment: 'left',
      galleryLayout: 'grid',
      columns: 3,
      imageAspectRatio: '16:9',
      heroHeight: 'tall',
      backgroundStyle: 'editorial_contrast',
    },
    availableSectionTypes: [
      {
        sectionType: 'video_hero',
        label: 'Cinema Hero',
        description: 'Widescreen title frame with poster visual and production logline.',
        defaultContent: {
          kicker: 'Screening Room',
          headline: '',
          lead: '',
          runtime: '03:24',
          aspectSpec: '2.39:1 Anamorphic · Rec.709',
        },
      },
      {
        sectionType: 'main_video_player',
        label: 'Main Screening Player',
        description: 'Responsive HTML5 player for supported formats with poster frame & master fallback.',
        defaultContent: {
          heading: 'Primary Feature Cut',
          description: 'Master color pass prepared for browser review without altering the original cinema file.',
        },
      },
      {
        sectionType: 'video_collection',
        label: 'Video Collection',
        description: 'Multi-cut playlist with poster thumbnails and individual descriptions.',
        defaultContent: {
          heading: 'Cuts & Deliverables',
          subheading: 'Switch between theatrical cutdowns, social ratios, and director edits.',
        },
      },
      {
        sectionType: 'production_info',
        label: 'Production Credits',
        description: 'Director, cinematography, color grade, sound mix, and technical specs.',
        defaultContent: {
          heading: 'Production Information',
          director: 'Lead Creative Director',
          cinematography: 'Cinema Camera 4K RAW',
          colorist: 'DaVinci Wide Gamut',
          audioMix: '48kHz / 24-bit Stereo & Stems',
        },
      },
      {
        sectionType: 'bts_gallery',
        label: 'Behind-the-Scenes Gallery',
        description: 'On-set stills, lighting diagrams, and production photography.',
        defaultContent: {
          heading: 'Behind the Scenes',
          subheading: 'On-set frames captured during principal photography.',
        },
      },
      {
        sectionType: 'closing_brand',
        label: 'Closing & Studio Info',
        description: 'Studio contact and distribution sign-off.',
        defaultContent: {
          heading: 'Production Studio Sign-Off',
          body: 'Cinema master files remain archived bit-identical in private studio storage.',
        },
      },
    ],
    createDefaultSections: (projectTitle, projectDescription) => [
      {
        id: makeSectionId('video', 1),
        section_type: 'video_hero',
        section_title: 'Cinema Hero',
        section_content: {
          kicker: 'Film Screening Room',
          headline: projectTitle,
          lead: projectDescription || 'Graded screening presentation crafted for client review.',
          runtime: 'Master Cut',
          aspectSpec: '4K UHD · Graded Master',
        },
        display_settings: { paddingY: 'airy' },
        is_visible: true,
        sort_order: 0,
      },
      {
        id: makeSectionId('video', 2),
        section_type: 'main_video_player',
        section_title: 'Main Video Player',
        section_content: {
          heading: 'Featured Screening',
          description: 'Play supported web cuts directly or inspect master reel specifications below.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 1,
      },
      {
        id: makeSectionId('video', 3),
        section_type: 'video_collection',
        section_title: 'Video Collection',
        section_content: {
          heading: 'Reel Collection & Cutdowns',
          subheading: 'Select any reel card to load it in the screening player.',
        },
        display_settings: { columns: 3 },
        is_visible: true,
        sort_order: 2,
      },
      {
        id: makeSectionId('video', 4),
        section_type: 'production_info',
        section_title: 'Production Credits & Technical Specs',
        section_content: {
          heading: 'Production Information',
          director: 'Studio Direction',
          cinematography: '4K Digital Cinema',
          colorist: 'Rec.709 Master Grade',
          audioMix: 'Broadcast Loudness (-14 LUFS)',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 3,
      },
      {
        id: makeSectionId('video', 5),
        section_type: 'bts_gallery',
        section_title: 'Behind-the-Scenes Stills',
        section_content: {
          heading: 'Behind the Scenes',
          subheading: 'Production stills and frame grabs from set.',
        },
        display_settings: { columns: 3 },
        is_visible: true,
        sort_order: 4,
      },
      {
        id: makeSectionId('video', 6),
        section_type: 'closing_brand',
        section_title: 'Creator Info & Closing',
        section_content: {
          heading: 'Produced by Studio',
          body: 'Thank you for screening. Contact the producer for broadcast stems or archival masters.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 5,
      },
    ],
  },

  graphic_design: {
    type: 'graphic_design',
    name: 'Graphic Design Presentation',
    tagline: 'Structured design showcase for print, posters, social & mockups',
    description:
      'Tailored for print layouts, exhibition posters, social media campaigns, and advertising deliverables with category galleries, mockup staging, before-and-after comparisons, and design rationale.',
    suitableCategory: 'Graphic Design',
    previewImageUrl: '/src/assets/images/showcase_graphic_poster_1795779084859.jpg',
    highlights: [
      'Editorial campaign hero & project brief overview',
      'Categorized gallery (Posters, Social Media, Banners & Mockups)',
      'Interactive Before & After visual comparison slider',
      'Print/digital deliverable specifications & creator attribution',
    ],
    defaultTheme: TEMPLATE_THEME_PRESETS.graphic_design,
    defaultLayout: {
      contentWidth: 'wide',
      sectionSpacing: 'balanced',
      alignment: 'left',
      galleryLayout: 'grid',
      columns: 3,
      imageAspectRatio: '4:3',
      heroHeight: 'compact',
      backgroundStyle: 'clean',
    },
    availableSectionTypes: [
      {
        sectionType: 'design_hero',
        label: 'Campaign Hero',
        description: 'Strong typographic opener paired with primary key visual.',
        defaultContent: { kicker: 'Graphic Design Portfolio', headline: '', lead: '' },
      },
      {
        sectionType: 'project_overview',
        label: 'Project Overview',
        description: 'Brief context, audience target, and art direction summary.',
        defaultContent: {
          heading: 'Design Brief & Direction',
          body: 'Structured visual hierarchy balancing print legibility with social-first adaptability.',
          formatTags: 'Posters · Flyers · Social Kits · Print Ads',
        },
      },
      {
        sectionType: 'design_gallery',
        label: 'Design & Flyer Gallery',
        description: 'Categorized grid/masonry showcase for posters, flyers, and social creatives.',
        defaultContent: {
          heading: 'Visual Deliverables Showcase',
          categories: ['All Works', 'Flyers & Posters', 'Social Media', 'Campaign Banners'],
        },
      },
      {
        sectionType: 'mockup_showcase',
        label: 'Mockup Presentation',
        description: 'Large environmental mockup previews showing designs in context.',
        defaultContent: {
          heading: 'Real-World Mockups',
          body: 'Large-format environmental framing illustrating physical scale and contrast.',
        },
      },
      {
        sectionType: 'before_after',
        label: 'Before & After Comparison',
        description: 'Interactive split slider comparing original concept vs refined final artwork.',
        defaultContent: {
          heading: 'Iteration Comparison',
          beforeLabel: 'Initial Draft Concept',
          afterLabel: 'Final Print-Ready Artwork',
          summary: 'Drag the comparison handle to inspect typographic alignment and color balance improvements.',
        },
      },
      {
        sectionType: 'design_explanations',
        label: 'Design Rationale',
        description: 'Structured explanations of grid geometry, color contrast, and hierarchy.',
        defaultContent: {
          heading: 'Design Decisions',
          notes: [
            { title: 'Grid Architecture', detail: '12-column Swiss baseline grid enforcing optical rhythm across A1 posters and 4:5 social tiles.' },
            { title: 'Color & Ink Calibration', detail: 'Calibrated sRGB proofs matched to matte uncoated stock tolerances.' },
          ],
        },
      },
      {
        sectionType: 'deliverables_list',
        label: 'Deliverables Summary',
        description: 'Structured inventory of print, vector, and social export formats.',
        defaultContent: {
          heading: 'Handover Package',
          items: [
            'Print-ready CMYK PDFs with 3mm bleed & crop marks',
            'Social carousel kits (1080×1350 & 1080×1920 PNG)',
            'Layered master source packages archived securely',
          ],
        },
      },
      {
        sectionType: 'closing_brand',
        label: 'Creator Branding',
        description: 'Studio sign-off and direct inquiry links.',
        defaultContent: {
          heading: 'Crafted by Studio',
          body: 'Available for seasonal campaign retainers and editorial art direction.',
        },
      },
    ],
    createDefaultSections: (projectTitle, projectDescription) => [
      {
        id: makeSectionId('gd', 1),
        section_type: 'design_hero',
        section_title: 'Editorial Design Hero',
        section_content: {
          kicker: 'Graphic Design Case Study',
          headline: projectTitle,
          lead: projectDescription || 'Print collateral, campaign posters, and digital artwork suite.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 0,
      },
      {
        id: makeSectionId('gd', 2),
        section_type: 'project_overview',
        section_title: 'Project Overview',
        section_content: {
          heading: 'Creative Overview',
          body:
            projectDescription ||
            'A cohesive graphic system spanning large-format posters, social campaign templates, and print advertisements.',
          formatTags: 'Flyers & Posters · Social Media Kits · Campaign Mockups',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 1,
      },
      {
        id: makeSectionId('gd', 3),
        section_type: 'design_gallery',
        section_title: 'Posters, Flyers & Social Gallery',
        section_content: {
          heading: 'Design Gallery',
          categories: ['All Works', 'Flyers & Posters', 'Social Media', 'Mockups'],
        },
        display_settings: { galleryLayout: 'grid', columns: 3 },
        is_visible: true,
        sort_order: 2,
      },
      {
        id: makeSectionId('gd', 4),
        section_type: 'before_after',
        section_title: 'Before & After Comparison',
        section_content: {
          heading: 'Refinement & Before-After',
          beforeLabel: 'Concept Sketch',
          afterLabel: 'Final Artwork',
          summary: 'Compare visual hierarchy refinements between initial layout and final deliverable.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 3,
      },
      {
        id: makeSectionId('gd', 5),
        section_type: 'design_explanations',
        section_title: 'Design Rationale & Deliverables',
        section_content: {
          heading: 'Design Explanations',
          notes: [
            { title: 'Typographic Hierarchy', detail: 'High-contrast headlines paired with disciplined caption grids.' },
            { title: 'Multi-Format Scaling', detail: 'Proportionally adapted across print sheets and mobile social placements.' },
          ],
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 4,
      },
      {
        id: makeSectionId('gd', 6),
        section_type: 'deliverables_list',
        section_title: 'Deliverables Breakdown',
        section_content: {
          heading: 'Included Deliverables',
          items: [
            'Print Posters & Flyers (300 DPI CMYK PDF)',
            'Social Media Templates & Export Assets',
            'Environmental & Packaging Mockup Views',
          ],
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 5,
      },
      {
        id: makeSectionId('gd', 7),
        section_type: 'closing_brand',
        section_title: 'Creator Branding',
        section_content: {
          heading: 'Studio Attribution',
          body: 'Original layered masters remain safely stored for press output.',
        },
        display_settings: { paddingY: 'compact' },
        is_visible: true,
        sort_order: 6,
      },
    ],
  },

  brand_identity: {
    type: 'brand_identity',
    name: 'Brand Identity Presentation',
    tagline: 'Luxury brand guideline experience with logos, color specs & stationery',
    description:
      'Minimalist luxury brand book presenting the brand story, primary/secondary logos, construction clear-space specs, live HEX/RGB color palette swatches, typography system, stationery & merch mockups, and brand book PDF.',
    suitableCategory: 'Brand Identity',
    previewImageUrl: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
    highlights: [
      'Brand story & optional interactive 3D emblem showcase',
      'Primary, secondary & submark showcase + clear-space rules',
      'Custom Brand Color Palette with HEX, RGB & usage roles',
      'Typography specimens, stationery/merch mockups & brand PDF',
    ],
    defaultTheme: TEMPLATE_THEME_PRESETS.brand_identity,
    defaultLayout: {
      contentWidth: 'standard',
      sectionSpacing: 'airy',
      alignment: 'left',
      galleryLayout: 'grid',
      columns: 3,
      imageAspectRatio: '4:3',
      heroHeight: 'tall',
      backgroundStyle: 'clean',
    },
    availableSectionTypes: [
      {
        sectionType: 'brand_hero',
        label: 'Brand Hero',
        description: 'Architectural brand reveal with optional 3D emblem accent.',
        defaultContent: {
          kicker: 'Brand Identity System',
          headline: '',
          lead: '',
          enableOptional3dEmblem: true,
        },
      },
      {
        sectionType: 'brand_story',
        label: 'Brand Intro & Story',
        description: 'Positioning narrative, values, and strategic thesis.',
        defaultContent: {
          heading: 'Brand Narrative & Strategy',
          introduction: 'A timeless visual language built for recognition at every scale.',
          story:
            'Anchored by geometric discipline and tactile materiality, the identity balances restraint with unmistakable presence across digital and physical touchpoints.',
        },
      },
      {
        sectionType: 'logo_showcase',
        label: 'Logo Architecture',
        description: 'Primary lockup, secondary variations, and standalone brand marks.',
        defaultContent: {
          heading: 'Logo Suite & Variations',
          primaryCaption: 'Primary Horizontal Lockup — Dark & Light Surfaces',
          secondaryCaption: 'Stacked Wordmark & Responsive Header Lockup',
          markCaption: 'Monogram Symbol — Favicon, Seal & Emboss Applications',
        },
      },
      {
        sectionType: 'logo_construction',
        label: 'Clear Space & Minimum Size',
        description: 'Construction grid proportions, clear-space rules, and minimum digital/print sizing.',
        defaultContent: {
          heading: 'Construction, Clear Space & Scale',
          clearSpaceRule: 'Maintain minimum 1x cap-height perimeter around all sides of the logomark.',
          minDigitalPx: '96 px minimum width (digital)',
          minPrintMm: '24 mm minimum width (print)',
        },
      },
      {
        sectionType: 'color_palette',
        label: 'Brand Color Palette',
        description: 'Interactive HEX + RGB swatches with Primary/Secondary designations.',
        defaultContent: {
          heading: 'Brand Color System',
          subheading: 'Click any HEX swatch to copy exact specification codes.',
          swatches: [
            { id: 'c1', name: 'Obsidian Ink', hex: '#171918', role: 'primary', usageNote: 'Primary headlines & dark surfaces' },
            { id: 'c2', name: 'Warm Ivory', hex: '#F7F7F4', role: 'primary', usageNote: 'Editorial paper & canvas background' },
            { id: 'c3', name: 'Studio Lime', hex: '#B7D96C', role: 'accent', usageNote: 'Selective brand highlight & CTA' },
            { id: 'c4', name: 'Limestone Gray', hex: '#DCDDDA', role: 'secondary', usageNote: 'Hairline dividers & muted borders' },
          ] satisfies BrandColorSwatch[],
        },
      },
      {
        sectionType: 'typography_system',
        label: 'Typography System',
        description: 'Display & body typeface hierarchy specimens and tracking specs.',
        defaultContent: {
          heading: 'Typography System',
          displayFontName: 'Manrope / Cormorant Display',
          displayFontRole: 'Headlines, brand statements & editorial openers',
          bodyFontName: 'Plus Jakarta Sans',
          bodyFontRole: 'Body copy, guidelines prose & UI captions',
          specimenQuote: 'Precision architecture in every proportion and pause.',
        },
      },
      {
        sectionType: 'brand_applications',
        label: 'Patterns, Stationery & Merch',
        description: 'Patterns, stationery mockups, merchandise mockups, and brand applications.',
        defaultContent: {
          heading: 'Physical Touchpoints & Applications',
          patternsNote: 'Subtle geometric grid pattern derived from the primary emblem proportions.',
          stationeryNote: '350gsm uncoated cotton cards with blind deboss and charcoal edge tint.',
          merchandiseNote: 'Heavyweight canvas totes, packaging sleeves, and apparel tags.',
        },
      },
      {
        sectionType: 'brand_guidelines_doc',
        label: 'Brand Guidelines Document',
        description: 'Official brand book PDF and vector logo suite overview.',
        defaultContent: {
          heading: 'Brand Guidelines & Master Assets',
          summary: 'Complete brand guidelines PDF paired with SVG, PNG, and vector masters.',
        },
      },
      {
        sectionType: 'closing_brand',
        label: 'Final Brand Presentation',
        description: 'Closing sign-off and creator contact details.',
        defaultContent: {
          heading: 'Identity System Complete',
          body: 'Crafted for long-term brand consistency across print, packaging, and web.',
        },
      },
    ],
    createDefaultSections: (projectTitle, projectDescription) => [
      {
        id: makeSectionId('brand', 1),
        section_type: 'brand_hero',
        section_title: 'Brand Hero',
        section_content: {
          kicker: 'Brand Identity Presentation',
          headline: projectTitle,
          lead: projectDescription || 'Complete visual identity, logo guidelines, and brand world.',
          enableOptional3dEmblem: true,
        },
        display_settings: { paddingY: 'airy' },
        is_visible: true,
        sort_order: 0,
      },
      {
        id: makeSectionId('brand', 2),
        section_type: 'brand_story',
        section_title: 'Brand Introduction & Story',
        section_content: {
          heading: 'Brand Introduction & Story',
          introduction: projectDescription || 'Distinctive presence shaped through typography and restraint.',
          story:
            'Built to endure beyond seasonal trends, uniting clean structural marks with tactile packaging and unmistakable digital poise.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 1,
      },
      {
        id: makeSectionId('brand', 3),
        section_type: 'logo_showcase',
        section_title: 'Primary, Secondary & Brand Marks',
        section_content: {
          heading: 'Logo System',
          primaryCaption: 'Primary Signature Wordmark',
          secondaryCaption: 'Stacked & Monochrome Variations',
          markCaption: 'Standalone Monogram Seal',
        },
        display_settings: { columns: 3 },
        is_visible: true,
        sort_order: 2,
      },
      {
        id: makeSectionId('brand', 4),
        section_type: 'logo_construction',
        section_title: 'Clear Space & Minimum Sizing',
        section_content: {
          heading: 'Logo Construction & Clear Space',
          clearSpaceRule: 'Preserve 1x emblem height of unobstructed breathing room on all four sides.',
          minDigitalPx: '96 px digital minimum',
          minPrintMm: '24 mm print minimum',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 3,
      },
      {
        id: makeSectionId('brand', 5),
        section_type: 'color_palette',
        section_title: 'Brand Color Palette',
        section_content: {
          heading: 'Color Architecture',
          subheading: 'Primary and secondary color swatches with exact HEX & RGB specs.',
          swatches: [
            { id: 'c1', name: 'Obsidian', hex: '#171918', role: 'primary', usageNote: 'Core brand anchor' },
            { id: 'c2', name: 'Soft Ivory', hex: '#F7F7F4', role: 'primary', usageNote: 'Primary paper & canvas' },
            { id: 'c3', name: 'Muted Lime', hex: '#B7D96C', role: 'accent', usageNote: 'Interactive highlight' },
            { id: 'c4', name: 'Mist Gray', hex: '#DCDDDA', role: 'secondary', usageNote: 'Structural borders' },
          ],
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 4,
      },
      {
        id: makeSectionId('brand', 6),
        section_type: 'typography_system',
        section_title: 'Typography System',
        section_content: {
          heading: 'Brand Typography',
          displayFontName: 'Manrope Display',
          displayFontRole: 'Editorial headlines & brand statements',
          bodyFontName: 'Plus Jakarta Sans',
          bodyFontRole: 'Guidelines prose & digital UI',
          specimenQuote: 'Clarity, proportion, and quiet confidence across every medium.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 5,
      },
      {
        id: makeSectionId('brand', 7),
        section_type: 'brand_applications',
        section_title: 'Patterns, Stationery & Merchandise',
        section_content: {
          heading: 'Brand Applications & Mockups',
          patternsNote: 'Architectural grid motif used across tissue paper, sleeves, and digital backdrops.',
          stationeryNote: 'Embossed letterheads, visiting cards, and presentation folders.',
          merchandiseNote: 'Heavy cotton totes, packaging tubes, and woven apparel labels.',
        },
        display_settings: { columns: 2 },
        is_visible: true,
        sort_order: 6,
      },
      {
        id: makeSectionId('brand', 8),
        section_type: 'brand_guidelines_doc',
        section_title: 'Brand Guideline Document & Assets',
        section_content: {
          heading: 'Brand Guidelines Book & Vector Suite',
          summary: 'Inspect linked SVG, PNG, PDF guideline books, and mockup deliverables.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 7,
      },
      {
        id: makeSectionId('brand', 9),
        section_type: 'closing_brand',
        section_title: 'Final Brand Presentation',
        section_content: {
          heading: 'Presented with Craft',
          body: 'Thank you for reviewing the brand identity system.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 8,
      },
    ],
  },

  web_design_dev: {
    type: 'web_design_dev',
    name: 'Web Design & Development Presentation',
    tagline: 'Digital product showcase with device frames, sandboxed preview & tech specs',
    description:
      'Engineered for UI/UX systems and web builds featuring interactive Desktop/Tablet/Mobile device mockups, sandboxed external live preview, design tokens, technical stack summary, and handover documentation.',
    suitableCategory: 'Web Design & Development',
    previewImageUrl: '/src/assets/images/showcase_web_product_1795864090951.jpg',
    highlights: [
      'Interactive Desktop, Tablet & Mobile device frame stage',
      'Secure sandboxed live staging website preview + external link',
      'Design system tokens, typography & color documentation',
      'Technical stack overview, feature highlights & handover docs',
    ],
    defaultTheme: TEMPLATE_THEME_PRESETS.web_design_dev,
    defaultLayout: {
      contentWidth: 'wide',
      sectionSpacing: 'balanced',
      alignment: 'left',
      galleryLayout: 'grid',
      columns: 3,
      imageAspectRatio: '16:9',
      heroHeight: 'compact',
      backgroundStyle: 'clean',
    },
    availableSectionTypes: [
      {
        sectionType: 'web_hero',
        label: 'Digital Product Hero',
        description: 'Product launch opener with staging URL CTA and platform tags.',
        defaultContent: {
          kicker: 'Web Design & Engineering',
          headline: '',
          lead: '',
          liveWebsiteUrl: '',
          releaseTag: 'Production Release v1.0',
        },
      },
      {
        sectionType: 'project_overview',
        label: 'Project Overview',
        description: 'Product goals, user journeys, and conversion objectives.',
        defaultContent: {
          heading: 'Product Architecture Overview',
          body: 'Responsive web platform engineered for speed, accessibility, and cohesive design tokens.',
        },
      },
      {
        sectionType: 'live_website_preview',
        label: 'Live Website Preview',
        description: 'Sandboxed HTTPS preview frame and safe external launch link.',
        defaultContent: {
          heading: 'Interactive Staging Preview',
          liveWebsiteUrl: '',
          previewCaption: 'Isolated sandbox preview (strictly HTTPS external URLs only; uploaded code is never executed inline).',
        },
      },
      {
        sectionType: 'device_mockups',
        label: 'Desktop, Tablet & Mobile Mockups',
        description: 'Interactive responsive device showcase displaying project screenshots inside realistic bezels.',
        defaultContent: {
          heading: 'Responsive Breakpoint Frames',
          subheading: 'Inspect desktop (1440px), tablet (768px), and mobile (390px) layouts side-by-side.',
        },
      },
      {
        sectionType: 'screenshots_gallery',
        label: 'UI Screenshots Gallery',
        description: 'High-resolution interface captures with fullscreen lightbox.',
        defaultContent: {
          heading: 'Interface Views & Flows',
          subheading: 'Key application screens across onboarding, core workflows, and empty states.',
        },
      },
      {
        sectionType: 'design_system_tokens',
        label: 'Design System & Tokens',
        description: 'Color tokens, typography hierarchy, and spacing scale.',
        defaultContent: {
          heading: 'Design System Specifications',
          displayFont: 'Manrope SemiBold',
          bodyFont: 'Plus Jakarta Sans',
          tokens: [
            { id: 't1', name: 'Background Canvas', hex: '#F7F7F4', role: 'primary' },
            { id: 't2', name: 'Primary Ink', hex: '#171918', role: 'primary' },
            { id: 't3', name: 'Interactive Accent', hex: '#B7D96C', role: 'accent' },
            { id: 't4', name: 'Border Hairline', hex: '#DCDDDA', role: 'secondary' },
          ],
        },
      },
      {
        sectionType: 'technical_features',
        label: 'Technical Stack & Features',
        description: 'Architecture stack, performance notes, and delivered capabilities.',
        defaultContent: {
          heading: 'Technical Implementation & Features',
          stack: ['TypeScript', 'React / Vite', 'Tailwind CSS', 'PostgreSQL & Auth'],
          features: [
            'Responsive breakpoint layout across desktop, tablet & mobile',
            'Semantic WCAG AA contrast and accessible keyboard navigation',
            'Production build optimization & clean modular component tree',
          ],
        },
      },
      {
        sectionType: 'handover_docs',
        label: 'Documentation & Handover Files',
        description: 'Organized deployment guides, Figma PDFs, and technical documentation.',
        defaultContent: {
          heading: 'Handover & Documentation',
          body: 'Includes architecture notes, environment setup checklists, and linked documentation files.',
        },
      },
      {
        sectionType: 'closing_brand',
        label: 'Creator Information',
        description: 'Studio engineering credit and support contact.',
        defaultContent: {
          heading: 'Built & Handed Over',
          body: 'Available for post-launch iteration, performance audits, and feature expansion.',
        },
      },
    ],
    createDefaultSections: (projectTitle, projectDescription) => [
      {
        id: makeSectionId('web', 1),
        section_type: 'web_hero',
        section_title: 'Website Product Hero',
        section_content: {
          kicker: 'Web Design & Development',
          headline: projectTitle,
          lead: projectDescription || 'Responsive web application, design system tokens, and technical handover.',
          liveWebsiteUrl: '',
          releaseTag: 'Client Handover Build',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 0,
      },
      {
        id: makeSectionId('web', 2),
        section_type: 'project_overview',
        section_title: 'Project Overview',
        section_content: {
          heading: 'Overview & Objectives',
          body:
            projectDescription ||
            'Designed and engineered from first principles for clarity, mobile ergonomics, and rapid page loads.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 1,
      },
      {
        id: makeSectionId('web', 3),
        section_type: 'device_mockups',
        section_title: 'Desktop, Tablet & Mobile Mockups',
        section_content: {
          heading: 'Responsive Device Showcase',
          subheading: 'Switch between Desktop, Tablet, and Mobile frames to inspect multi-device fidelity.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 2,
      },
      {
        id: makeSectionId('web', 4),
        section_type: 'live_website_preview',
        section_title: 'Live Website Preview & Link',
        section_content: {
          heading: 'Live Staging Preview',
          liveWebsiteUrl: '',
          previewCaption: 'Configure an HTTPS staging URL in the Content Editor to enable the sandboxed preview frame.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 3,
      },
      {
        id: makeSectionId('web', 5),
        section_type: 'screenshots_gallery',
        section_title: 'UI Screenshots Gallery',
        section_content: {
          heading: 'Screenshots Gallery',
          subheading: 'High-resolution views of key product workflows.',
        },
        display_settings: { columns: 3 },
        is_visible: true,
        sort_order: 4,
      },
      {
        id: makeSectionId('web', 6),
        section_type: 'design_system_tokens',
        section_title: 'Design System, Typography & Colors',
        section_content: {
          heading: 'Design System & Tokens',
          displayFont: 'Manrope',
          bodyFont: 'Plus Jakarta Sans',
          tokens: [
            { id: 't1', name: 'Canvas', hex: '#F7F7F4', role: 'primary' },
            { id: 't2', name: 'Obsidian', hex: '#171918', role: 'primary' },
            { id: 't3', name: 'Lime Accent', hex: '#B7D96C', role: 'accent' },
            { id: 't4', name: 'Mist Border', hex: '#DCDDDA', role: 'secondary' },
          ],
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 5,
      },
      {
        id: makeSectionId('web', 7),
        section_type: 'technical_features',
        section_title: 'Technical Info & Features Overview',
        section_content: {
          heading: 'Technical Stack & Key Features',
          stack: ['TypeScript', 'React', 'Tailwind CSS', 'PostgreSQL'],
          features: [
            'Responsive desktop, tablet, and mobile layouts',
            'Accessible typography scale and keyboard support',
            'Clean component architecture ready for handoff',
          ],
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 6,
      },
      {
        id: makeSectionId('web', 8),
        section_type: 'handover_docs',
        section_title: 'Documentation & Handover Files',
        section_content: {
          heading: 'Documentation & Handover',
          body: 'Review specification documents and architectural handover assets linked to this build.',
        },
        display_settings: { paddingY: 'balanced' },
        is_visible: true,
        sort_order: 7,
      },
      {
        id: makeSectionId('web', 9),
        section_type: 'closing_brand',
        section_title: 'Creator Information',
        section_content: {
          heading: 'Engineering & Design Studio',
          body: 'Thank you for reviewing this digital product handover.',
        },
        display_settings: { paddingY: 'compact' },
        is_visible: true,
        sort_order: 8,
      },
    ],
  },
};

export const ALL_TEMPLATE_BLUEPRINTS: TemplateBlueprint[] = [
  TEMPLATE_BLUEPRINTS.photography,
  TEMPLATE_BLUEPRINTS.videography,
  TEMPLATE_BLUEPRINTS.graphic_design,
  TEMPLATE_BLUEPRINTS.brand_identity,
  TEMPLATE_BLUEPRINTS.web_design_dev,
];

export function resolveTemplateTypeFromCategory(category?: TemplateCategory | null): WebsiteTemplateType {
  switch (category) {
    case 'videography':
      return 'videography';
    case 'graphic_design':
      return 'graphic_design';
    case 'brand_identity':
      return 'brand_identity';
    case 'web_design_dev':
      return 'web_design_dev';
    default:
      return 'photography';
  }
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return '23, 25, 24';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

export function getFontFamilyCss(preset: WebsiteThemeSettings['headingFont']): string {
  switch (preset) {
    case 'luxury_serif':
      return '"Playfair Display", Georgia, serif';
    case 'editorial':
      return '"Manrope", "Plus Jakarta Sans", sans-serif';
    case 'architectural':
      return '"Manrope", system-ui, sans-serif';
    default:
      return '"Plus Jakarta Sans", system-ui, sans-serif';
  }
}

/**
 * Safely maps compatible user-authored content (headlines, descriptions, closing notes,
 * color swatches, staging links) when switching templates without destroying project files
 * or custom copy.
 */
export function mapSectionsOnTemplateSwitch(
  currentSections: WebsiteSectionRecord[],
  targetTemplate: WebsiteTemplateType,
  projectTitle: string,
  projectDescription: string
): WebsiteSectionRecord[] {
  const blueprint = TEMPLATE_BLUEPRINTS[targetTemplate];
  const nextDefaults = blueprint.createDefaultSections(projectTitle, projectDescription);

  const existingHero = currentSections.find((s) => s.section_type.endsWith('_hero'));
  const existingIntro = currentSections.find((s) =>
    ['photographer_intro', 'project_overview', 'brand_story', 'production_info'].includes(s.section_type)
  );
  const existingClosing = currentSections.find((s) => s.section_type === 'closing_brand');
  const existingColors = currentSections.find((s) =>
    ['color_palette', 'design_system_tokens'].includes(s.section_type)
  );

  return nextDefaults.map((sec) => {
    if (sec.section_type.endsWith('_hero') && existingHero) {
      return {
        ...sec,
        section_content: {
          ...sec.section_content,
          headline:
            (existingHero.section_content.headline as string) ||
            (sec.section_content.headline as string) ||
            projectTitle,
          lead:
            (existingHero.section_content.lead as string) ||
            (sec.section_content.lead as string) ||
            projectDescription,
        },
      };
    }
    if (
      ['photographer_intro', 'project_overview', 'brand_story'].includes(sec.section_type) &&
      existingIntro
    ) {
      const migratedBody =
        (existingIntro.section_content.body as string) ||
        (existingIntro.section_content.story as string) ||
        (existingIntro.section_content.introduction as string) ||
        '';
      if (migratedBody) {
        return {
          ...sec,
          section_content: {
            ...sec.section_content,
            body: migratedBody,
            story: migratedBody,
          },
        };
      }
    }
    if (sec.section_type === 'closing_brand' && existingClosing) {
      return {
        ...sec,
        section_content: {
          ...sec.section_content,
          ...existingClosing.section_content,
        },
      };
    }
    if (sec.section_type === 'color_palette' && existingColors?.section_content?.tokens) {
      return {
        ...sec,
        section_content: {
          ...sec.section_content,
          swatches: existingColors.section_content.tokens,
        },
      };
    }
    return sec;
  });
}

export function buildDefaultWebsiteMeta(params: {
  projectTitle: string;
  projectDescription: string;
  studioName?: string | null;
  contactEmail?: string | null;
  websiteUrl?: string | null;
  templateType: WebsiteTemplateType;
}): {
  theme: WebsiteThemeSettings;
  layout: WebsiteLayoutSettings;
  seo: WebsiteSeoSettings;
  brandProfile: WebsiteBrandProfile;
} {
  const blueprint = TEMPLATE_BLUEPRINTS[params.templateType];
  return {
    theme: { ...blueprint.defaultTheme },
    layout: { ...blueprint.defaultLayout },
    seo: {
      pageTitle: `${params.projectTitle} — ${params.studioName || 'CREOVIO Studio'}`,
      metaDescription:
        params.projectDescription.slice(0, 155) ||
        `Client presentation for ${params.projectTitle}.`,
      ogTitle: params.projectTitle,
      ogDescription:
        params.projectDescription.slice(0, 155) ||
        `Explore ${params.projectTitle} presented by ${params.studioName || 'CREOVIO'}.`,
      socialImageMediaId: null,
      socialImageUrl: null,
      canonicalUrl: '',
    },
    brandProfile: {
      creatorName: params.studioName || 'Creative Studio',
      studioName: params.studioName || 'CREOVIO Studio',
      creatorBio: 'Independent creative studio delivering original visual work.',
      contactEmail: params.contactEmail || '',
      contactWebsite: params.websiteUrl || '',
      location: 'Studio',
      projectDate: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    },
  };
}

export function createClientSlugCandidate(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'project-site'}-${suffix}`;
}

export function validateSlugClient(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 80) {
    return 'Slug must be between 3 and 80 characters.';
  }
  if (!/^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/.test(clean)) {
    return 'Slug can only contain lowercase letters, numbers, and hyphens (cannot start/end with hyphen).';
  }
  const reserved = new Set(['auth', 'onboarding', 'workspace', 'guest', 'api', 'admin', 'login', 'signup']);
  if (reserved.has(clean)) {
    return `"${clean}" is a reserved application path.`;
  }
  return null;
}

export type DefaultWebsiteConfig = Pick<
  ProjectWebsiteRecord,
  'theme_settings' | 'layout_settings' | 'seo_settings' | 'brand_profile'
>;
