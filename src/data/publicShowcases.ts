import type { DownloadPolicyMode, ProjectStatus, TemplateCategory } from '../types/database';
import type {
  ClientDeliverableItem,
  ClientProjectDeliverySummary,
} from '../types/clientPortal';

export interface PublicDeliverableFile {
  id: string;
  original_filename: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  current_version: number;
  collection_name: string;
  caption: string;
  preview_url: string;
  download_enabled: boolean;
}

export interface PublicFeedbackNote {
  id: string;
  file_id: string | null;
  author_name: string;
  body: string;
  video_timestamp_seconds: number | null;
  status: 'open' | 'resolved';
  created_at: string;
  annotation?: {
    x_percent: number;
    y_percent: number;
    marker_number: number;
  };
}

export interface PublicProjectPayload {
  slug: string;
  requiresPasscode?: boolean;
  allowGuestComments?: boolean;
  studio: {
    name: string;
    professionLabel: string;
    contactEmail: string;
    primaryColor: string;
    accentColor: string;
  };
  project: {
    id: string;
    title: string;
    description: string;
    template_category: TemplateCategory;
    status: ProjectStatus;
    cover_image_url: string;
    revision_limit: number;
    revisions_used: number;
    client_name: string;
  };
  downloadPolicy: {
    policy_mode: DownloadPolicyMode;
    allow_all_downloads: boolean;
    allow_zip_download: boolean;
    require_client_approval: boolean;
    require_verified_payment: boolean;
    is_approved: boolean;
    is_paid: boolean;
  };
  files: PublicDeliverableFile[];
  deliverables?: ClientDeliverableItem[];
  deliverySummary?: ClientProjectDeliverySummary;
  feedback: PublicFeedbackNote[];
}
