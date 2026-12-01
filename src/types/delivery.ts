export type DownloadPermissionMode =
  | 'always_available'
  | 'disabled'
  | 'approval_required'
  | 'payment_required'
  | 'approval_and_payment_required';

export type PaymentEntitlementStatus =
  | 'required'
  | 'pending'
  | 'verified'
  | 'failed'
  | 'refunded'
  | 'revoked';

export type DownloadLockReasonCode =
  | 'available'
  | 'file_hidden'
  | 'project_downloads_disabled'
  | 'file_downloads_disabled'
  | 'approval_required'
  | 'payment_required'
  | 'approval_and_payment_required'
  | 'access_expired'
  | 'guest_expired'
  | 'project_unpublished'
  | 'storage_missing';

export interface ProjectDownloadSettingsRecord {
  project_id: string;
  workspace_id: string;
  downloads_enabled: boolean;
  default_permission_mode: DownloadPermissionMode;
  approval_required: boolean;
  payment_required: boolean;
  zip_download_enabled: boolean;
  default_expiration: string | null;
  delivery_instructions: string | null;
  payment_amount_kobo?: number;
  payment_currency?: string;
  payment_description?: string | null;
  updated_at?: string;
}

export interface FileDownloadSettingsRecord {
  file_id: string;
  project_id: string;
  workspace_id: string;
  override_project_default: boolean;
  downloads_enabled: boolean;
  permission_mode: DownloadPermissionMode;
  approval_required: boolean;
  payment_required: boolean;
  expires_at: string | null;
  updated_at?: string;
}

export interface EffectiveDownloadEvaluation {
  fileId: string;
  canDownload: boolean;
  reasonCode: DownloadLockReasonCode;
  reasonLabel: string;
  effectiveMode: DownloadPermissionMode;
  usesFileOverride: boolean;
  approvalRequired: boolean;
  approvalStatus: string | null;
  isApprovedForVersion: boolean;
  paymentRequired: boolean;
  paymentStatus: PaymentEntitlementStatus;
  isPaymentVerified: boolean;
  expiresAt: string | null;
  isExpired: boolean;
}

export interface DeliveryFileRuleItem {
  id: string;
  original_filename: string;
  display_name: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  version_number: number;
  sha256_checksum: string;
  checksum_verified: boolean;
  checksum_verified_at: string | null;
  created_at: string;
  visibility_status: 'preview_only' | 'downloadable' | 'hidden' | null;
  file_settings: FileDownloadSettingsRecord | null;
  evaluation: EffectiveDownloadEvaluation;
  allowed_downloads_count: number;
  denied_downloads_count: number;
}

export interface PaymentEntitlementRecord {
  id: string;
  project_id: string;
  file_id: string | null;
  client_user_id: string | null;
  guest_access_id?: string | null;
  payer_email?: string | null;
  amount_kobo?: number | null;
  currency?: string | null;
  entitlement_status: PaymentEntitlementStatus;
  provider: string;
  provider_reference: string | null;
  verified_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface DownloadRecordItem {
  id: string;
  project_id: string;
  file_id: string | null;
  file_version_id: string | null;
  version_number: number | null;
  requester_user_id: string | null;
  requester_guest_access_id: string | null;
  requester_label: string | null;
  download_method: 'individual' | 'zip';
  authorization_status: 'allowed' | 'denied';
  denial_reason: string | null;
  original_filename: string | null;
  file_size_bytes: number | null;
  created_at: string;
}

export interface CreatorDeliverySettingsBundle {
  project: {
    id: string;
    title: string;
    status: string;
    is_published: boolean;
  };
  canManage: boolean;
  projectSettings: ProjectDownloadSettingsRecord;
  entitlements: PaymentEntitlementRecord[];
  files: DeliveryFileRuleItem[];
}

export interface ClientDeliveryStatusPayload {
  zipDownloadEnabled: boolean;
  defaultExpiration: string | null;
  deliveryInstructions: string | null;
  paymentRequired?: boolean;
  paymentAmountKobo?: number;
  paymentCurrency?: string;
  paymentDescription?: string | null;
  paymentVerified?: boolean;
  evaluations: Record<string, EffectiveDownloadEvaluation>;
  downloadHistory: DownloadRecordItem[];
}

export const PERMISSION_MODE_OPTIONS: Array<{
  value: DownloadPermissionMode;
  label: string;
  description: string;
}> = [
  {
    value: 'always_available',
    label: 'Always Available',
    description: 'Authorized clients can download original files immediately.',
  },
  {
    value: 'disabled',
    label: 'Download Disabled',
    description: 'Originals remain locked; clients can still preview shared media.',
  },
  {
    value: 'approval_required',
    label: 'Approval Required',
    description: 'Downloads unlock only after the current file version is approved.',
  },
  {
    value: 'payment_required',
    label: 'Verified Payment Required',
    description: 'Downloads stay locked until backend payment entitlement is verified.',
  },
  {
    value: 'approval_and_payment_required',
    label: 'Approval and Payment Required',
    description: 'Requires both version approval and verified payment entitlement.',
  },
];
