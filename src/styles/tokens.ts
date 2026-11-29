export const CREATIVE_STUDIO_COLORS = {
  studioCobalt: '#315BDB',
  studioCobaltHover: '#274BB8',
  warmCanvas: '#F6F3ED',
  studioInk: '#24262B',
  creativeClay: '#D77B60',
  softStone: '#E7E5DF',
  powderBlue: '#DCE5F8',
  studioSage: '#657F70',
  pureWhite: '#FFFFFF',
  darkNight: '#16181C',
  darkCharcoal: '#1E2025',
  darkSlate: '#2A2D34',
} as const;

export const CREATIVE_STUDIO_TYPOGRAPHY = {
  pageTitle: 'text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]',
  sectionHeading: 'text-[1.3125rem] font-semibold leading-[1.3]',
  cardHeading: 'text-[1rem] font-semibold leading-[1.35]',
  bodyText: 'text-[0.9375rem] font-normal leading-[1.6]',
  buttonText: 'text-[0.875rem] font-semibold leading-[1.2]',
  navigationText: 'text-[0.875rem] font-medium leading-[1.25]',
  supportingText: 'text-[0.8125rem] font-normal leading-[1.5]',
  metadataText: 'text-[0.75rem] font-medium leading-[1.35]',
  editorialHeadline: 'font-editorial font-normal tracking-[-0.01em]',
} as const;

export const CREATIVE_STUDIO_LAYOUT = {
  sidebarWidth: 'w-[248px]',
  topbarHeight: 'h-[68px]',
  contentMaxWidth: 'max-w-[1440px]',
  contentPadding: 'p-5 sm:p-8',
  cardRadius: 'rounded-2xl',
  cardRadiusCompact: 'rounded-xl',
  buttonRadius: 'rounded-[10px]',
} as const;

export const BRAND_PALETTE_PRESETS = [
  {
    name: 'CREOVIO Studio',
    primary: CREATIVE_STUDIO_COLORS.studioInk,
    accent: CREATIVE_STUDIO_COLORS.studioCobalt,
    background: CREATIVE_STUDIO_COLORS.warmCanvas,
  },
  {
    name: 'Cobalt & Canvas',
    primary: '#1E2433',
    accent: '#315BDB',
    background: '#F6F3ED',
  },
  {
    name: 'Terracotta Atelier',
    primary: '#24262B',
    accent: '#D77B60',
    background: '#F6F3ED',
  },
  {
    name: 'Sage Gallery',
    primary: '#24262B',
    accent: '#657F70',
    background: '#FFFFFF',
  },
] as const;

export type SemanticTone = 'neutral' | 'cobalt' | 'sage' | 'clay' | 'danger' | 'ink';

export const STATUS_TONE_CLASSES: Record<SemanticTone, string> = {
  neutral:
    'bg-[#E7E5DF]/75 text-[#24262B] border-[#E7E5DF] dark:bg-white/10 dark:text-[#F6F3ED] dark:border-white/10',
  cobalt:
    'bg-[#DCE5F8] text-[#1D3E9E] border-[#B8CAEE] dark:bg-[#315BDB]/25 dark:text-[#B8CBFF] dark:border-[#315BDB]/40',
  sage:
    'bg-[#657F70]/14 text-[#345040] border-[#657F70]/30 dark:bg-[#657F70]/25 dark:text-[#CBE0D3] dark:border-[#657F70]/40',
  clay:
    'bg-[#D77B60]/15 text-[#9A4229] border-[#D77B60]/35 dark:bg-[#D77B60]/20 dark:text-[#F5B5A2] dark:border-[#D77B60]/40',
  danger:
    'bg-red-100/80 text-red-900 border-red-200 dark:bg-red-950/50 dark:text-red-200 dark:border-red-900/50',
  ink:
    'bg-[#24262B] text-[#F6F3ED] border-[#24262B] dark:bg-[#F6F3ED] dark:text-[#24262B] dark:border-[#F6F3ED]',
};
