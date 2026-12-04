import { Readable } from 'stream';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { ZipArchive } from 'archiver';
import type { Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createSignedDownloadUrl,
  headStorageObject,
  SUPABASE_STORAGE_BUCKET,
  verifyStorageObjectSha256,
} from './supabaseStorage.ts';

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

export type ApprovalStatusValue =
  | 'not_submitted'
  | 'awaiting_client_review'
  | 'approved'
  | 'changes_requested'
  | 'withdrawn'
  | null;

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
  payment_amount_kobo: number;
  payment_currency: string;
  payment_description: string | null;
  zip_download_enabled: boolean;
  default_expiration: string | null;
  delivery_instructions: string | null;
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

export interface PaymentEntitlementRecord {
  id: string;
  project_id: string;
  file_id: string | null;
  client_user_id: string | null;
  guest_access_id?: string | null;
  payer_email?: string | null;
  entitlement_status: PaymentEntitlementStatus;
  provider: string;
  provider_reference: string | null;
  amount_kobo?: number | null;
  currency?: string | null;
  verified_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface ApprovalStateSnapshot {
  approvalStatus: ApprovalStatusValue;
  fileVersionId: string | null;
  versionNumber: number;
  decidedAt: string | null;
}

export interface EffectiveDownloadEvaluation {
  fileId: string;
  canDownload: boolean;
  reasonCode: DownloadLockReasonCode;
  reasonLabel: string;
  effectiveMode: DownloadPermissionMode;
  usesFileOverride: boolean;
  approvalRequired: boolean;
  approvalStatus: ApprovalStatusValue;
  isApprovedForVersion: boolean;
  paymentRequired: boolean;
  paymentStatus: PaymentEntitlementStatus;
  isPaymentVerified: boolean;
  expiresAt: string | null;
  isExpired: boolean;
}

export const ALLOWED_PERMISSION_MODES = new Set<DownloadPermissionMode>([
  'always_available',
  'disabled',
  'approval_required',
  'payment_required',
  'approval_and_payment_required',
]);

export const MAX_ZIP_FILE_COUNT = 50;
export const MAX_ZIP_TOTAL_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB archive safety cap

export function deriveModeFlags(mode: DownloadPermissionMode): {
  downloadsEnabled: boolean;
  approvalRequired: boolean;
  paymentRequired: boolean;
} {
  switch (mode) {
    case 'always_available':
      return { downloadsEnabled: true, approvalRequired: false, paymentRequired: false };
    case 'disabled':
      return { downloadsEnabled: false, approvalRequired: false, paymentRequired: false };
    case 'approval_required':
      return { downloadsEnabled: true, approvalRequired: true, paymentRequired: false };
    case 'payment_required':
      return { downloadsEnabled: true, approvalRequired: false, paymentRequired: true };
    case 'approval_and_payment_required':
      return { downloadsEnabled: true, approvalRequired: true, paymentRequired: true };
  }
}

export function normalizeLegacyPolicyMode(legacyMode: unknown): DownloadPermissionMode {
  switch (String(legacyMode || '')) {
    case 'always_enabled':
    case 'always_available':
      return 'always_available';
    case 'disabled':
      return 'disabled';
    case 'after_payment':
    case 'payment_required':
      return 'payment_required';
    case 'after_approval_and_payment':
    case 'approval_and_payment_required':
      return 'approval_and_payment_required';
    default:
      return 'approval_required';
  }
}

export function toLegacyPolicyMode(mode: DownloadPermissionMode): string {
  switch (mode) {
    case 'always_available':
      return 'always_enabled';
    case 'disabled':
      return 'disabled';
    case 'payment_required':
      return 'after_payment';
    case 'approval_and_payment_required':
      return 'after_approval_and_payment';
    default:
      return 'after_approval';
  }
}

export function checkPaymentEntitlementStatus(
  entitlements: PaymentEntitlementRecord[],
  fileId: string,
  clientUserId: string | null,
  nowMs = Date.now(),
  guestAccessId: string | null | undefined = undefined
): { isVerified: boolean; status: PaymentEntitlementStatus } {
  const relevant = entitlements.filter((e) => {
    const matchesFile = e.file_id === null || e.file_id === fileId;
    const matchesActor =
      clientUserId !== null
        ? e.client_user_id === clientUserId || (e.client_user_id === null && !e.guest_access_id)
        : guestAccessId
          ? (e.client_user_id === null && (!e.guest_access_id || e.guest_access_id === guestAccessId))
          : e.client_user_id === null;
    return matchesFile && matchesActor;
  });

  if (relevant.length === 0) {
    return { isVerified: false, status: 'required' };
  }

  // Prefer file-specific entitlement before project-wide fallback, newest first
  const sorted = [...relevant].sort((a, b) => {
    const aSpec = a.file_id === fileId ? 1 : 0;
    const bSpec = b.file_id === fileId ? 1 : 0;
    if (aSpec !== bSpec) return bSpec - aSpec;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  for (const row of sorted) {
    if (row.revoked_at || row.entitlement_status === 'revoked') {
      return { isVerified: false, status: 'revoked' };
    }
    if (row.entitlement_status === 'refunded') {
      return { isVerified: false, status: 'refunded' };
    }
    if (row.entitlement_status === 'verified') {
      if (row.expires_at && new Date(row.expires_at).getTime() <= nowMs) {
        continue;
      }
      return { isVerified: true, status: 'verified' };
    }
  }

  return { isVerified: false, status: sorted[0].entitlement_status };
}

/**
 * Pure, deterministic Phase 7 permission resolver enforcing strict two-level precedence:
 * 1. File deleted / missing / hidden -> locked
 * 2. Project master downloads_enabled === false -> locked (unless overridden? Wait: project kill switch locks project; per-file override still respects project master switch OR let explicit check handle cleanly: if projectSettings.downloads_enabled === false -> blocks all downloads).
 * 3. If fileSettings.override_project_default is true -> use file-level mode/flags/expiration.
 *    Else inherit project-level mode/flags/expiration (respecting legacy Phase 5 preview_only if no file row exists).
 * 4. Expiration check (file/project + guest link).
 * 5. Exact version approval check against approval_requests.
 * 6. Backend payment_entitlements check.
 */
export function resolveEffectiveFileDownloadPolicy(input: {
  file: {
    id: string;
    version_number: number;
    storage_status?: string;
    storage_key?: string | null;
    deleted_at?: string | null;
  };
  visibilityStatus: 'preview_only' | 'downloadable' | 'hidden' | null;
  projectSettings: ProjectDownloadSettingsRecord;
  fileSettings: FileDownloadSettingsRecord | null;
  approval: ApprovalStateSnapshot | null;
  entitlements: PaymentEntitlementRecord[];
  clientUserId?: string | null;
  guestAccessId?: string | null;
  guestExpiresAt?: string | null;
  nowMs?: number;
}): EffectiveDownloadEvaluation {
  const nowMs = input.nowMs ?? Date.now();
  const fileId = input.file.id;
  const usesFileOverride = Boolean(input.fileSettings?.override_project_default);
  const approvalStatus: ApprovalStatusValue = input.approval?.approvalStatus ?? null;
  const isApprovedForVersion = approvalStatus === 'approved';
  const paymentCheck = checkPaymentEntitlementStatus(
    input.entitlements,
    fileId,
    input.clientUserId ?? null,
    nowMs,
    input.guestAccessId
  );

  // Determine raw effective mode & flags
  let effectiveMode: DownloadPermissionMode = input.projectSettings.default_permission_mode;
  let downloadsEnabled = input.projectSettings.downloads_enabled;
  let approvalRequired =
    input.projectSettings.approval_required ||
    effectiveMode === 'approval_required' ||
    effectiveMode === 'approval_and_payment_required';
  let paymentRequired =
    input.projectSettings.payment_required ||
    effectiveMode === 'payment_required' ||
    effectiveMode === 'approval_and_payment_required';
  let expiresAt: string | null = input.projectSettings.default_expiration;

  if (usesFileOverride && input.fileSettings) {
    effectiveMode = input.fileSettings.permission_mode;
    downloadsEnabled =
      input.projectSettings.downloads_enabled &&
      input.fileSettings.downloads_enabled &&
      effectiveMode !== 'disabled';
    approvalRequired =
      input.fileSettings.approval_required ||
      effectiveMode === 'approval_required' ||
      effectiveMode === 'approval_and_payment_required';
    paymentRequired =
      input.fileSettings.payment_required ||
      effectiveMode === 'payment_required' ||
      effectiveMode === 'approval_and_payment_required';
    expiresAt = input.fileSettings.expires_at ?? input.projectSettings.default_expiration;
  } else if (input.fileSettings && input.fileSettings.downloads_enabled === false) {
    effectiveMode = 'disabled';
    downloadsEnabled = false;
  } else if (!input.fileSettings && input.visibilityStatus === 'preview_only') {
    // Respect legacy Phase 5 preview_only rows that have not been transitioned via Phase 7 settings
    effectiveMode = 'disabled';
    downloadsEnabled = false;
  }

  // Select earliest active expiration across policy and guest link
  const candidateExpirations = [expiresAt, input.guestExpiresAt ?? null]
    .filter((v): v is string => Boolean(v))
    .map((v) => ({ iso: v, ms: new Date(v).getTime() }))
    .filter((v) => Number.isFinite(v.ms))
    .sort((a, b) => a.ms - b.ms);
  const nearestExp = candidateExpirations[0] ?? null;
  const effectiveExpiresAt = nearestExp ? nearestExp.iso : null;
  const isExpired = Boolean(nearestExp && nearestExp.ms <= nowMs);

  const buildResult = (
    canDownload: boolean,
    reasonCode: DownloadLockReasonCode,
    reasonLabel: string
  ): EffectiveDownloadEvaluation => ({
    fileId,
    canDownload,
    reasonCode,
    reasonLabel,
    effectiveMode,
    usesFileOverride,
    approvalRequired,
    approvalStatus,
    isApprovedForVersion,
    paymentRequired,
    paymentStatus: paymentCheck.status,
    isPaymentVerified: paymentCheck.isVerified,
    expiresAt: effectiveExpiresAt,
    isExpired,
  });

  if (
    input.file.deleted_at ||
    (input.file.storage_status && input.file.storage_status !== 'stored') ||
    !input.file.storage_key
  ) {
    return buildResult(false, 'storage_missing', 'Original file is not ready in storage');
  }

  if (input.visibilityStatus === null || input.visibilityStatus === 'hidden') {
    return buildResult(false, 'file_hidden', 'File is hidden from client access');
  }

  if (!input.projectSettings.downloads_enabled || input.projectSettings.default_permission_mode === 'disabled') {
    if (!usesFileOverride || !input.projectSettings.downloads_enabled) {
      return buildResult(false, 'project_downloads_disabled', 'Download disabled by creator');
    }
  }

  if (!downloadsEnabled || effectiveMode === 'disabled') {
    return buildResult(false, 'file_downloads_disabled', 'Download disabled by creator');
  }

  if (input.guestExpiresAt && new Date(input.guestExpiresAt).getTime() <= nowMs) {
    return buildResult(false, 'guest_expired', 'Access expired');
  }

  if (isExpired) {
    return buildResult(false, 'access_expired', 'Access expired');
  }

  const missingApproval = approvalRequired && !isApprovedForVersion;
  const missingPayment = paymentRequired && !paymentCheck.isVerified;

  if (missingApproval && missingPayment) {
    return buildResult(false, 'approval_and_payment_required', 'Approval & payment required');
  }
  if (missingApproval) {
    return buildResult(
      false,
      'approval_required',
      approvalStatus === 'changes_requested'
        ? 'Changes requested — awaiting re-approval'
        : 'Awaiting client approval'
    );
  }
  if (missingPayment) {
    return buildResult(
      false,
      'payment_required',
      paymentCheck.status === 'pending'
        ? 'Payment verification pending'
        : paymentCheck.status === 'refunded' || paymentCheck.status === 'revoked'
          ? 'Payment entitlement no longer active'
          : 'Payment verification required'
    );
  }

  return buildResult(true, 'available', 'Available for download');
}

export async function loadOrInitializeProjectDownloadSettings(
  client: SupabaseClient,
  projectId: string,
  workspaceId: string
): Promise<ProjectDownloadSettingsRecord> {
  const { data: existing } = await client
    .from('project_download_settings')
    .select('*')
    .eq('project_id', projectId)
    .maybeSingle();

  if (existing) {
    return {
      project_id: String(existing.project_id),
      workspace_id: String(existing.workspace_id),
      downloads_enabled: Boolean(existing.downloads_enabled),
      default_permission_mode: normalizeLegacyPolicyMode(existing.default_permission_mode),
      approval_required: Boolean(existing.approval_required),
      payment_required: Boolean(existing.payment_required),
      payment_amount_kobo: Math.max(0, Number(existing.payment_amount_kobo ?? 0)),
      payment_currency: String(existing.payment_currency || 'NGN').toUpperCase(),
      payment_description: (existing.payment_description as string | null) ?? null,
      zip_download_enabled: Boolean(existing.zip_download_enabled),
      default_expiration: (existing.default_expiration as string | null) ?? null,
      delivery_instructions: (existing.delivery_instructions as string | null) ?? null,
      updated_at: existing.updated_at as string | undefined,
    };
  }

  // Fallback to legacy download_policies row if present
  const { data: legacy } = await client
    .from('download_policies')
    .select('*')
    .eq('project_id', projectId)
    .maybeSingle();

  const defaultMode = legacy
    ? normalizeLegacyPolicyMode(legacy.policy_mode)
    : 'approval_required';
  const flags = deriveModeFlags(defaultMode);

  const fallbackRecord: ProjectDownloadSettingsRecord = {
    project_id: projectId,
    workspace_id: workspaceId,
    downloads_enabled: legacy ? Boolean(legacy.allow_all_downloads) && defaultMode !== 'disabled' : true,
    default_permission_mode: defaultMode,
    approval_required: legacy ? Boolean(legacy.require_client_approval) : flags.approvalRequired,
    payment_required: legacy ? Boolean(legacy.require_verified_payment) : flags.paymentRequired,
    payment_amount_kobo: 0,
    payment_currency: 'NGN',
    payment_description: null,
    zip_download_enabled: legacy ? Boolean(legacy.allow_zip_download) : true,
    default_expiration: (legacy?.link_expires_at as string | null) ?? null,
    delivery_instructions: null,
  };

  // Best-effort seed so subsequent queries have a persistent row
  const { error: seedErr } = await client
    .from('project_download_settings')
    .upsert(fallbackRecord, { onConflict: 'project_id' });

  if (
    seedErr &&
    (seedErr.code === 'PGRST204' ||
      seedErr.code === '42703' ||
      String(seedErr.message || '').toLowerCase().includes('schema cache') ||
      String(seedErr.message || '').toLowerCase().includes('payment_amount_kobo'))
  ) {
    const {
      payment_amount_kobo: _pak,
      payment_currency: _pc,
      payment_description: _pd,
      ...legacySafeRecord
    } = fallbackRecord;
    await client
      .from('project_download_settings')
      .upsert(legacySafeRecord, { onConflict: 'project_id' })
      .then(() => undefined, () => undefined);
  }

  return fallbackRecord;
}

export async function loadProjectDownloadContext(
  client: SupabaseClient,
  projectId: string,
  workspaceId: string,
  fileIds: string[]
): Promise<{
  projectSettings: ProjectDownloadSettingsRecord;
  fileSettingsMap: Map<string, FileDownloadSettingsRecord>;
  visibilityMap: Map<string, 'preview_only' | 'downloadable' | 'hidden'>;
  approvalMap: Map<string, ApprovalStateSnapshot>;
  entitlements: PaymentEntitlementRecord[];
  latestFileVersionsMap: Map<string, string>;
}> {
  const safeFileIds = fileIds.length > 0 ? fileIds : ['00000000-0000-0000-0000-000000000000'];

  const [projectSettings, fileSettingsRes, visRes, approvalRes, entRes, versionRes] =
    await Promise.all([
      loadOrInitializeProjectDownloadSettings(client, projectId, workspaceId),
      client
        .from('file_download_settings')
        .select('*')
        .eq('project_id', projectId)
        .in('file_id', safeFileIds),
      client
        .from('project_client_visible_files')
        .select('file_id, visibility_status')
        .eq('project_id', projectId)
        .in('file_id', safeFileIds),
      client
        .from('approval_requests')
        .select('file_id, file_version_id, version_number, approval_status, decided_at, submitted_at')
        .eq('project_id', projectId)
        .in('file_id', safeFileIds)
        .order('submitted_at', { ascending: false }),
      client
        .from('payment_entitlements')
        .select('*')
        .eq('project_id', projectId),
      client
        .from('file_versions')
        .select('id, file_id, version_number')
        .eq('project_id', projectId)
        .in('file_id', safeFileIds),
    ]);

  const fileSettingsMap = new Map<string, FileDownloadSettingsRecord>();
  for (const row of fileSettingsRes.data ?? []) {
    fileSettingsMap.set(String(row.file_id), {
      file_id: String(row.file_id),
      project_id: String(row.project_id),
      workspace_id: String(row.workspace_id),
      override_project_default: Boolean(row.override_project_default),
      downloads_enabled: Boolean(row.downloads_enabled),
      permission_mode: normalizeLegacyPolicyMode(row.permission_mode),
      approval_required: Boolean(row.approval_required),
      payment_required: Boolean(row.payment_required),
      expires_at: (row.expires_at as string | null) ?? null,
      updated_at: row.updated_at as string | undefined,
    });
  }

  const visibilityMap = new Map<string, 'preview_only' | 'downloadable' | 'hidden'>();
  for (const row of visRes.data ?? []) {
    const v = String(row.visibility_status);
    if (v === 'preview_only' || v === 'downloadable' || v === 'hidden') {
      visibilityMap.set(String(row.file_id), v);
    }
  }

  // Keyed by `${file_id}:${version_number}` for strict version binding
  const approvalMap = new Map<string, ApprovalStateSnapshot>();
  for (const row of approvalRes.data ?? []) {
    const key = `${String(row.file_id)}:${Number(row.version_number ?? 1)}`;
    const existing = approvalMap.get(key);
    // Keep approved if already approved, otherwise newest submission
    if (!existing || (existing.approvalStatus !== 'approved' && row.approval_status === 'approved')) {
      approvalMap.set(key, {
        approvalStatus: row.approval_status as ApprovalStatusValue,
        fileVersionId: (row.file_version_id as string | null) ?? null,
        versionNumber: Number(row.version_number ?? 1),
        decidedAt: (row.decided_at as string | null) ?? null,
      });
    }
  }

  const entitlements: PaymentEntitlementRecord[] = (entRes.data ?? []).map((row) => ({
    id: String(row.id),
    project_id: String(row.project_id),
    file_id: (row.file_id as string | null) ?? null,
    client_user_id: (row.client_user_id as string | null) ?? null,
    guest_access_id: (row.guest_access_id as string | null) ?? null,
    payer_email: (row.payer_email as string | null) ?? null,
    entitlement_status: String(row.entitlement_status) as PaymentEntitlementStatus,
    provider: String(row.provider || 'paystack_pending'),
    provider_reference: (row.provider_reference as string | null) ?? null,
    amount_kobo: typeof row.amount_kobo === 'number' ? row.amount_kobo : null,
    currency: (row.currency as string | null) ?? null,
    verified_at: (row.verified_at as string | null) ?? null,
    expires_at: (row.expires_at as string | null) ?? null,
    revoked_at: (row.revoked_at as string | null) ?? null,
    created_at: String(row.created_at),
  }));

  const latestFileVersionsMap = new Map<string, string>();
  for (const row of versionRes.data ?? []) {
    latestFileVersionsMap.set(`${String(row.file_id)}:${Number(row.version_number ?? 1)}`, String(row.id));
  }

  return {
    projectSettings,
    fileSettingsMap,
    visibilityMap,
    approvalMap,
    entitlements,
    latestFileVersionsMap,
  };
}

export async function recordDownloadAttempt(
  client: SupabaseClient,
  params: {
    projectId: string;
    workspaceId: string;
    fileId: string | null;
    fileVersionId?: string | null;
    versionNumber?: number | null;
    requesterUserId?: string | null;
    requesterGuestAccessId?: string | null;
    requesterLabel?: string | null;
    downloadMethod: 'individual' | 'zip';
    authorizationStatus: 'allowed' | 'denied';
    denialReason?: string | null;
    originalFilename?: string | null;
    fileSizeBytes?: number | null;
    ipHash?: string | null;
    userAgentSummary?: string | null;
  }
): Promise<void> {
  try {
    await client.from('download_records').insert({
      project_id: params.projectId,
      workspace_id: params.workspaceId,
      file_id: params.fileId,
      file_version_id: params.fileVersionId ?? null,
      version_number: params.versionNumber ?? null,
      requester_user_id: params.requesterUserId ?? null,
      requester_guest_access_id: params.requesterGuestAccessId ?? null,
      requester_label: params.requesterLabel ?? null,
      download_method: params.downloadMethod,
      authorization_status: params.authorizationStatus,
      denial_reason: params.denialReason ?? null,
      original_filename: params.originalFilename ?? null,
      file_size_bytes: params.fileSizeBytes ?? null,
      ip_hash: params.ipHash ?? null,
      user_agent_summary: params.userAgentSummary ?? null,
    });
  } catch {
    // Non-fatal fallback if table migration 0007 has not been run yet
  }

  if (params.authorizationStatus === 'allowed' && params.fileId) {
    try {
      await client.from('file_download_logs').insert({
        file_id: params.fileId,
        project_id: params.projectId,
        workspace_id: params.workspaceId,
        user_id: params.requesterUserId ?? null,
        download_type: params.downloadMethod === 'zip' ? 'zip_original' : 'original',
        ip_hash: params.ipHash ?? null,
        user_agent_summary: params.userAgentSummary ?? null,
      });
    } catch {
      // Non-fatal
    }
  }
}

export async function authorizeAndSignSingleDownload(
  client: SupabaseClient,
  params: {
    projectId: string;
    workspaceId: string;
    file: Record<string, unknown>;
    clientUserId?: string | null;
    guestAccessId?: string | null;
    guestExpiresAt?: string | null;
    fallbackVisibility?: 'preview_only' | 'downloadable' | null;
    requesterLabel: string;
    ipHash: string;
    userAgentSummary: string;
  }
): Promise<
  | {
      allowed: true;
      url: string;
      expiresAt: string;
      originalFilename: string;
      fileSizeBytes: number;
      sha256Checksum: string;
      versionNumber: number;
    }
  | {
      allowed: false;
      httpStatus: number;
      error: string;
      evaluation?: EffectiveDownloadEvaluation;
    }
> {
  const fileId = String(params.file.id);
  const versionNumber = Number(params.file.version_number ?? 1);

  const ctx = await loadProjectDownloadContext(client, params.projectId, params.workspaceId, [fileId]);
  const approval = ctx.approvalMap.get(`${fileId}:${versionNumber}`) ?? null;
  const fileVersionId =
    approval?.fileVersionId ?? ctx.latestFileVersionsMap.get(`${fileId}:${versionNumber}`) ?? null;

  const evaluation = resolveEffectiveFileDownloadPolicy({
    file: {
      id: fileId,
      version_number: versionNumber,
      storage_status: String(params.file.storage_status || ''),
      storage_key: (params.file.storage_key as string | null) ?? null,
      deleted_at: (params.file.deleted_at as string | null) ?? null,
    },
    visibilityStatus: ctx.visibilityMap.get(fileId) ?? params.fallbackVisibility ?? null,
    projectSettings: ctx.projectSettings,
    fileSettings: ctx.fileSettingsMap.get(fileId) ?? null,
    approval,
    entitlements: ctx.entitlements,
    clientUserId: params.clientUserId ?? null,
    guestAccessId: params.guestAccessId ?? null,
    guestExpiresAt: params.guestExpiresAt ?? null,
  });

  if (!evaluation.canDownload) {
    const httpStatus =
      evaluation.reasonCode === 'access_expired' || evaluation.reasonCode === 'guest_expired'
        ? 410
        : evaluation.reasonCode === 'file_hidden' || evaluation.reasonCode === 'storage_missing'
          ? 404
          : 403;

    await recordDownloadAttempt(client, {
      projectId: params.projectId,
      workspaceId: params.workspaceId,
      fileId,
      fileVersionId,
      versionNumber,
      requesterUserId: params.clientUserId ?? null,
      requesterGuestAccessId: params.guestAccessId ?? null,
      requesterLabel: params.requesterLabel,
      downloadMethod: 'individual',
      authorizationStatus: 'denied',
      denialReason: evaluation.reasonLabel,
      originalFilename: String(params.file.original_filename || ''),
      fileSizeBytes: Number(params.file.file_size_bytes ?? 0),
      ipHash: params.ipHash,
      userAgentSummary: params.userAgentSummary,
    });

    return {
      allowed: false,
      httpStatus,
      error: evaluation.reasonLabel,
      evaluation,
    };
  }

  const storageKey = String(params.file.storage_key);
  const originalFilename = String(params.file.original_filename || 'deliverable');
  const expectedBytes = Number(params.file.file_size_bytes ?? 0);

  const head = await headStorageObject(client, storageKey);
  if (!head.exists) {
    await recordDownloadAttempt(client, {
      projectId: params.projectId,
      workspaceId: params.workspaceId,
      fileId,
      fileVersionId,
      versionNumber,
      requesterUserId: params.clientUserId ?? null,
      requesterGuestAccessId: params.guestAccessId ?? null,
      requesterLabel: params.requesterLabel,
      downloadMethod: 'individual',
      authorizationStatus: 'denied',
      denialReason: 'Original file missing in private storage bucket',
      originalFilename,
      fileSizeBytes: expectedBytes,
      ipHash: params.ipHash,
      userAgentSummary: params.userAgentSummary,
    });
    return {
      allowed: false,
      httpStatus: 404,
      error: 'Original file binary missing in private storage bucket.',
    };
  }

  if (head.contentLength > 0 && expectedBytes > 0 && head.contentLength !== expectedBytes) {
    await recordDownloadAttempt(client, {
      projectId: params.projectId,
      workspaceId: params.workspaceId,
      fileId,
      fileVersionId,
      versionNumber,
      requesterUserId: params.clientUserId ?? null,
      requesterGuestAccessId: params.guestAccessId ?? null,
      requesterLabel: params.requesterLabel,
      downloadMethod: 'individual',
      authorizationStatus: 'denied',
      denialReason: 'Original file byte size integrity mismatch',
      originalFilename,
      fileSizeBytes: expectedBytes,
      ipHash: params.ipHash,
      userAgentSummary: params.userAgentSummary,
    });
    return {
      allowed: false,
      httpStatus: 500,
      error: 'Original file integrity mismatch detected. Download blocked for protection.',
    };
  }

  const signed = await createSignedDownloadUrl(client, {
    storagePath: storageKey,
    originalFilename,
    forceAttachment: true,
    expiresInSeconds: 180,
  });

  await recordDownloadAttempt(client, {
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    fileId,
    fileVersionId,
    versionNumber,
    requesterUserId: params.clientUserId ?? null,
    requesterGuestAccessId: params.guestAccessId ?? null,
    requesterLabel: params.requesterLabel,
    downloadMethod: 'individual',
    authorizationStatus: 'allowed',
    originalFilename,
    fileSizeBytes: expectedBytes,
    ipHash: params.ipHash,
    userAgentSummary: params.userAgentSummary,
  });

  return {
    allowed: true,
    url: signed.url,
    expiresAt: signed.expiresAt,
    originalFilename,
    fileSizeBytes: expectedBytes,
    sha256Checksum: String(params.file.sha256_checksum || ''),
    versionNumber,
  };
}

/**
 * Strict filename sanitization for ZIP entries:
 * eliminates path traversal (`..`, `/`, `\`), control bytes, and leading dots.
 */
export function sanitizeZipEntryFilename(rawName: string): string {
  const leaf = String(rawName || 'deliverable')
    .split(/[\\/]/)
    .pop() || 'deliverable';

  const cleaned = leaf
    .replace(/\.\.+/g, '.')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();

  return (cleaned || 'deliverable').slice(0, 160);
}

/**
 * Guarantees unique archive paths while preserving original extensions.
 */
export function buildUniqueZipEntryNames(rawNames: string[]): string[] {
  const usedLower = new Set<string>();
  return rawNames.map((raw) => {
    const safe = sanitizeZipEntryFilename(raw);
    const dotIdx = safe.lastIndexOf('.');
    const hasExt = dotIdx > 0 && dotIdx < safe.length - 1;
    const base = hasExt ? safe.slice(0, dotIdx) : safe;
    const ext = hasExt ? safe.slice(dotIdx) : '';

    let candidate = safe;
    let suffix = 2;
    while (usedLower.has(candidate.toLowerCase())) {
      candidate = `${base} (${suffix})${ext}`;
      suffix += 1;
    }
    usedLower.add(candidate.toLowerCase());
    return candidate;
  });
}

export async function verifyDeliverableBinaryIntegrity(
  client: SupabaseClient,
  fileId: string,
  storageKey: string,
  expectedSha256: string,
  expectedBytes: number
): Promise<{
  verified: boolean;
  expectedSha256: string;
  actualSha256: string;
  expectedBytes: number;
  actualBytes: number;
  verifiedAt: string;
}> {
  const verified = await verifyStorageObjectSha256(client, storageKey);
  const matches =
    verified.sha256.toLowerCase() === expectedSha256.toLowerCase() &&
    verified.byteLength === expectedBytes;
  const verifiedAt = new Date().toISOString();

  await client
    .from('project_files')
    .update({
      checksum_verified: matches,
      checksum_verified_at: verifiedAt,
    })
    .eq('id', fileId);

  return {
    verified: matches,
    expectedSha256,
    actualSha256: verified.sha256,
    expectedBytes,
    actualBytes: verified.byteLength,
    verifiedAt,
  };
}

export async function streamAuthorizedZipArchive(
  client: SupabaseClient,
  res: Response,
  params: {
    archiveBaseName: string;
    entries: Array<{
      fileId: string;
      versionNumber: number;
      fileVersionId: string | null;
      storageKey: string;
      originalFilename: string;
      fileSizeBytes: number;
    }>;
  }
): Promise<void> {
  const safeBase = sanitizeZipEntryFilename(params.archiveBaseName).replace(/\.[^.]+$/, '') || 'creovio-deliverables';
  const entryNames = buildUniqueZipEntryNames(params.entries.map((e) => e.originalFilename));

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.zip"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({
    store: true, // Zero-loss uncompressed passthrough — fastest and preserves binary flow
  });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    res.on('close', () => finish());
    res.on('error', (err: Error) => finish(err));
    archive.on('error', (err: Error) => finish(err));
    archive.on('end', () => finish());

    archive.pipe(res);

    void (async () => {
      try {
        for (let i = 0; i < params.entries.length; i += 1) {
          const item = params.entries[i];
          const entryName = entryNames[i];

          const { data: blob, error } = await client.storage
            .from(SUPABASE_STORAGE_BUCKET)
            .download(item.storageKey);

          if (error || !blob) {
            throw new Error(
              error?.message || `Failed to stream "${item.originalFilename}" from private storage.`
            );
          }

          if (typeof blob.stream === 'function') {
            const nodeReadable = Readable.fromWeb(blob.stream() as unknown as NodeWebReadableStream);
            archive.append(nodeReadable, { name: entryName });
          } else {
            const buf = Buffer.from(await blob.arrayBuffer());
            archive.append(buf, { name: entryName });
          }
        }

        await archive.finalize();
      } catch (err) {
        archive.abort();
        finish(err instanceof Error ? err : new Error('ZIP streaming failed.'));
      }
    })();
  });
}
