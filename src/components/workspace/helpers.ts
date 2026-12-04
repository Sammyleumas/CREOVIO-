import type {
  CreativeProfession,
  ProjectStatus,
  ProjectVisibility,
  TemplateCategory,
} from '../../types/database';
import {
  CREATIVE_PROFESSIONS,
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
} from '../../types/database';
import type { SemanticTone } from '../../styles/tokens';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export const formatFileSize = formatBytes;

export function formatDateShort(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeTime(value: string): string {
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function getStatusLabel(status: ProjectStatus): string {
  return PROJECT_STATUSES.find((s) => s.value === status)?.label ?? status.replace(/_/g, ' ');
}

export function getStatusTone(status: ProjectStatus): SemanticTone {
  switch (status) {
    case 'approved':
    case 'completed':
      return 'sage';
    case 'in_review':
    case 'in_progress':
    case 'revision_in_progress':
      return 'cobalt';
    case 'revision_requested':
      return 'clay';
    default:
      return 'neutral';
  }
}

export function getStatusDotColor(status: ProjectStatus): string {
  switch (status) {
    case 'approved':
    case 'completed':
      return 'bg-[#657F70]';
    case 'in_review':
    case 'in_progress':
    case 'revision_in_progress':
      return 'bg-[#315BDB]';
    case 'revision_requested':
      return 'bg-[#D77B60]';
    case 'archived':
      return 'bg-[#5B5F68]';
    default:
      return 'bg-[#9397A1]';
  }
}

export function computeProjectProgress(status: ProjectStatus): number {
  switch (status) {
    case 'draft':
      return 15;
    case 'in_progress':
      return 45;
    case 'in_review':
      return 75;
    case 'revision_requested':
      return 65;
    case 'revision_in_progress':
      return 80;
    case 'approved':
      return 95;
    case 'completed':
      return 100;
    case 'archived':
      return 100;
    default:
      return 25;
  }
}

export function getCategoryLabel(category: TemplateCategory): string {
  return PROJECT_CATEGORIES.find((c) => c.value === category)?.label ?? category.replace(/_/g, ' ');
}

export function getCategoryShortLabel(category: TemplateCategory): string {
  return (
    PROJECT_CATEGORIES.find((c) => c.value === category)?.shortLabel ??
    category.replace(/_/g, ' ')
  );
}

export function getProfessionLabel(profession: CreativeProfession | null | undefined): string {
  if (!profession) return 'Creative Studio';
  return CREATIVE_PROFESSIONS.find((p) => p.value === profession)?.label ?? 'Creative Studio';
}

export function getVisibilityLabel(visibility: ProjectVisibility): string {
  return PROJECT_VISIBILITIES.find((v) => v.value === visibility)?.label ?? visibility;
}

export const CURATED_COVER_PRESETS: Array<{ label: string; url: string; category: TemplateCategory }> = [
  {
    label: 'Architectural Monochrome',
    url: '/assets/aistudio/dde4e9511f05882db4262091159e0726_cedf755f.jpg',
    category: 'photography',
  },
  {
    label: 'Canyon Moonrise Plate',
    url: '/assets/aistudio/49940f1070f586f072dfe219aa6953f4_b368b529.jpg',
    category: 'photography',
  },
  {
    label: 'Cinema Screening',
    url: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
    category: 'videography',
  },
  {
    label: 'Cinema Rig Production',
    url: '/assets/aistudio/600b78a21af6a6cd06a86caf3fdc18e4_a5b1a98f.jpg',
    category: 'videography',
  },
  {
    label: 'Web Design Showcase',
    url: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
    category: 'web_design_dev',
  },
  {
    label: 'Web Engineering Build',
    url: '/assets/aistudio/57b8ee1a9a9adb3616fb56daf9eba43e_af91e3ab.jpg',
    category: 'web_design_dev',
  },
  {
    label: 'Exhibition Poster Wall',
    url: '/src/assets/images/poster_campaign_showcase_1796375888583.jpg',
    category: 'graphic_design',
  },
  {
    label: 'Poster & Social Kit',
    url: '/src/assets/images/poster_social_flatlay_1796375888858.jpg',
    category: 'graphic_design',
  },
  {
    label: 'Luxury Brand Stationery',
    url: '/src/assets/images/brand_identity_stationery_1796375889886.jpg',
    category: 'brand_identity',
  },
  {
    label: 'Packaging & Monogram Suite',
    url: '/src/assets/images/brand_packaging_luxury_1796375889606.jpg',
    category: 'brand_identity',
  },
];
