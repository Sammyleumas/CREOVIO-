import type { CreativeFileCategory } from './database';

import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from './clientPortal';

export type WebsiteTemplateType =
  | 'photography'
  | 'videography'
  | 'graphic_design'
  | 'brand_identity'
  | 'web_design_dev';

export type WebsiteStatus =
  | 'not_created'
  | 'draft'
  | 'ready_to_publish'
  | 'published'
  | 'unpublished';

export type WebsiteMediaRole =
  | 'hero'
  | 'gallery'
  | 'video'
  | 'poster'
  | 'bts'
  | 'mockup'
  | 'before_image'
  | 'after_image'
  | 'logo_primary'
  | 'logo_secondary'
  | 'brand_mark'
  | 'brand_pattern'
  | 'brand_guideline'
  | 'screenshot'
  | 'handover_doc'
  | 'social_og';

export type WebsiteTypographyPreset =
  | 'editorial'
  | 'architectural'
  | 'modern_sans'
  | 'luxury_serif';

export interface WebsiteThemeSettings {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  accentColor: string;
  headingFont: WebsiteTypographyPreset;
  bodyFont: WebsiteTypographyPreset;
  buttonStyle: 'solid' | 'outline' | 'minimal';
}

export interface WebsiteLayoutSettings {
  contentWidth: 'narrow' | 'standard' | 'wide';
  sectionSpacing: 'compact' | 'balanced' | 'airy';
  alignment: 'left' | 'center';
  galleryLayout: 'masonry' | 'grid';
  columns: 2 | 3 | 4;
  imageAspectRatio: 'auto' | '16:9' | '4:3' | '1:1' | '3:4';
  heroHeight: 'compact' | 'tall' | 'fullscreen';
  backgroundStyle: 'clean' | 'subtle_grid' | 'editorial_contrast';
}

export interface WebsiteSeoSettings {
  pageTitle: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  socialImageMediaId: string | null;
  socialImageUrl: string | null;
  canonicalUrl: string;
}

export interface WebsiteBrandProfile {
  creatorName: string;
  studioName: string;
  creatorBio: string;
  contactEmail: string;
  contactWebsite: string;
  location: string;
  projectDate: string;
}

export interface BrandColorSwatch {
  id: string;
  name: string;
  hex: string;
  role: 'primary' | 'secondary' | 'accent' | 'neutral';
  usageNote?: string;
}

export interface WebsiteSectionRecord {
  id: string;
  website_id?: string;
  section_type: string;
  section_title: string;
  section_content: Record<string, unknown>;
  display_settings: {
    columns?: 2 | 3 | 4;
    galleryLayout?: 'masonry' | 'grid';
    alignment?: 'left' | 'center';
    backgroundTone?: 'inherit' | 'contrast' | 'muted';
    paddingY?: 'compact' | 'balanced' | 'airy';
    [key: string]: unknown;
  };
  is_visible: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface WebsiteMediaRecord {
  id: string;
  website_id: string;
  section_id: string | null;
  file_id: string;
  media_role: WebsiteMediaRole;
  caption: string | null;
  display_settings: Record<string, unknown>;
  sort_order: number;
  is_public_approved: boolean;
  created_at: string;
  // Hydrated metadata from project_files + signed short-lived preview URL
  file?: {
    id: string;
    original_filename: string;
    display_name: string;
    file_extension: string;
    mime_type: string;
    file_size_bytes: number;
    file_category: CreativeFileCategory;
    storage_status: string;
    preview_url: string | null;
    poster_url?: string | null;
    is_browser_playable_video?: boolean;
    has_preview_derivative?: boolean;
  };
}

export interface WebsitePublicationLogRecord {
  id: string;
  website_id: string;
  published_by: string | null;
  publication_status: 'published' | 'republished' | 'unpublished';
  publication_version: number;
  notes: string | null;
  published_at: string;
  created_at: string;
}

export interface ProjectWebsiteRecord {
  id: string;
  project_id: string;
  workspace_id: string;
  template_type: WebsiteTemplateType;
  slug: string;
  website_title: string;
  website_description: string;
  website_status: Exclude<WebsiteStatus, 'not_created'>;
  theme_settings: WebsiteThemeSettings;
  layout_settings: WebsiteLayoutSettings;
  seo_settings: WebsiteSeoSettings;
  brand_profile: WebsiteBrandProfile;
  published_snapshot?: Record<string, unknown> | null;
  publication_version: number;
  published_at: string | null;
  last_published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectWebsiteBundle {
  status: WebsiteStatus;
  website: ProjectWebsiteRecord | null;
  sections: WebsiteSectionRecord[];
  media: WebsiteMediaRecord[];
  publicationLogs: WebsitePublicationLogRecord[];
}

export interface PublicWebsitePayload {
  slug: string;
  template_type: WebsiteTemplateType;
  website_title: string;
  website_description: string;
  theme_settings: WebsiteThemeSettings;
  layout_settings: WebsiteLayoutSettings;
  seo_settings: WebsiteSeoSettings;
  brand_profile: WebsiteBrandProfile;
  published_at: string | null;
  publication_version: number;
  studio: {
    name: string;
    logo_url: string | null;
    contact_email: string | null;
    website_url: string | null;
  };
  project: {
    id?: string;
    status?: string | null;
    title: string;
    description: string;
    client_name: string | null;
    cover_image_url: string | null;
  };
  sections: WebsiteSectionRecord[];
  media: WebsiteMediaRecord[];
  deliverables?: ClientDeliverableItem[];
  deliverySummary?: ClientProjectDeliverySummary;
}
