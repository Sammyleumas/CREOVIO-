import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  History,
  Lock,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  PERMISSION_MODE_OPTIONS,
  type CreatorDeliverySettingsBundle,
  type DeliveryFileRuleItem,
  type DownloadPermissionMode,
  type DownloadRecordItem,
} from '../../types/delivery';
import {
  fetchProjectDeliverySettings,
  fetchProjectDownloadHistory,
  renewProjectDownloadAccess,
  updateFileDeliverySettings,
  updateProjectDeliverySettings,
  verifyDeliverableIntegrity,
} from '../../lib/deliveryApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Button, NotificationBanner, StatusIndicator } from '../ui';
import { formatDateShort, formatRelativeTime } from '../workspace/helpers';

interface ProjectDeliverySettingsPanelProps {
  projectId: string;
  accessToken: string;
  onOpenSetupGuide?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ProjectDeliverySettingsPanel({
  projectId,
  accessToken,
}: ProjectDeliverySettingsPanelProps) {
  const [bundle, setBundle] = useState<CreatorDeliverySettingsBundle | null>(null);
  const [history, setHistory] = useState<DownloadRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Project-level form state
  const [downloadsEnabled, setDownloadsEnabled] = useState(true);
  const [defaultMode, setDefaultMode] = useState<DownloadPermissionMode>('approval_required');
  const [approvalRequired, setApprovalRequired] = useState(true);
  const [paymentRequired, setPaymentRequired] = useState(false);
  const [zipDownloadEnabled, setZipDownloadEnabled] = useState(true);
  const [defaultExpirationLocal, setDefaultExpirationLocal] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');

  // Confirmation modal for locking/disabling all project downloads
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);

  // File override editor state
  const [editingFile, setEditingFile] = useState<DeliveryFileRuleItem | null>(null);
  const [fileOverrideEnabled, setFileOverrideEnabled] = useState(false);
  const [fileDownloadsEnabled, setFileDownloadsEnabled] = useState(true);
  const [fileMode, setFileMode] = useState<DownloadPermissionMode>('always_available');
  const [fileApprovalReq, setFileApprovalReq] = useState(false);
  const [filePaymentReq, setFilePaymentReq] = useState(false);
  const [fileExpiresLocal, setFileExpiresLocal] = useState('');
  const [fileMakeVisible, setFileMakeVisible] = useState(true);

  // Integrity check status
  const [verifyingFileId, setVerifyingFileId] = useState<string | null>(null);

  // History filters
  const [filterFileId, setFilterFileId] = useState('');
  const [filterStatus, setFilterStatus] = useState<'allowed' | 'denied' | ''>('');
  const [filterMethod, setFilterMethod] = useState<'individual' | 'zip' | ''>('');

  const syncProjectForm = (data: CreatorDeliverySettingsBundle) => {
    const ps = data.projectSettings;
    setDownloadsEnabled(ps.downloads_enabled);
    setDefaultMode(ps.default_permission_mode);
    setApprovalRequired(ps.approval_required);
    setPaymentRequired(ps.payment_required);
    setZipDownloadEnabled(ps.zip_download_enabled);
    setDefaultExpirationLocal(toDatetimeLocalValue(ps.default_expiration));
    setDeliveryInstructions(ps.delivery_instructions || '');
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [settingsRes, historyRes] = await Promise.all([
      fetchProjectDeliverySettings(accessToken, projectId),
      fetchProjectDownloadHistory(accessToken, projectId, {
        fileId: filterFileId || undefined,
        status: filterStatus,
        method: filterMethod,
      }),
    ]);
    setLoading(false);

    if (settingsRes.error || !settingsRes.data) {
      setErrorMsg(settingsRes.error || 'Could not load delivery settings.');
      return;
    }
    setBundle(settingsRes.data);
    syncProjectForm(settingsRes.data);

    if (historyRes.data) {
      setHistory(historyRes.data.records);
    }
  }, [accessToken, projectId, filterFileId, filterStatus, filterMethod]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleModeChange = (nextMode: DownloadPermissionMode) => {
    setDefaultMode(nextMode);
    if (nextMode === 'disabled') {
      setDownloadsEnabled(false);
      setApprovalRequired(false);
      setPaymentRequired(false);
    } else if (nextMode === 'always_available') {
      setDownloadsEnabled(true);
      setApprovalRequired(false);
      setPaymentRequired(false);
    } else if (nextMode === 'approval_required') {
      setDownloadsEnabled(true);
      setApprovalRequired(true);
      setPaymentRequired(false);
    } else if (nextMode === 'payment_required') {
      setDownloadsEnabled(true);
      setApprovalRequired(false);
      setPaymentRequired(true);
    } else if (nextMode === 'approval_and_payment_required') {
      setDownloadsEnabled(true);
      setApprovalRequired(true);
      setPaymentRequired(true);
    }
  };

  const persistProjectSettings = async () => {
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const isoExp = defaultExpirationLocal ? new Date(defaultExpirationLocal).toISOString() : null;
      const res = await updateProjectDeliverySettings(accessToken, projectId, {
        downloadsEnabled,
        defaultPermissionMode: defaultMode,
        approvalRequired,
        paymentRequired,
        zipDownloadEnabled,
        defaultExpiration: isoExp,
        deliveryInstructions: deliveryInstructions.trim() || null,
        syncVisibleFiles: true,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Project download policy & delivery settings saved.');
      setConfirmLockOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleProjectFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!downloadsEnabled || defaultMode === 'disabled') {
      setConfirmLockOpen(true);
      return;
    }
    void persistProjectSettings();
  };

  const handleRenewProject = async (opts: { extendDays?: number; clearExpiration?: boolean }) => {
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await renewProjectDownloadAccess(accessToken, projectId, {
        extendDays: opts.extendDays,
        clearExpiration: opts.clearExpiration,
        reenableDownloads: true,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg(
        opts.clearExpiration
          ? 'Download expiration limit cleared.'
          : `Project download window extended by ${opts.extendDays ?? 14} days.`
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const openFileOverrideEditor = (item: DeliveryFileRuleItem) => {
    const fs = item.file_settings;
    setEditingFile(item);
    setFileOverrideEnabled(fs?.override_project_default ?? false);
    setFileDownloadsEnabled(fs ? fs.downloads_enabled : true);
    setFileMode(fs?.permission_mode ?? defaultMode);
    setFileApprovalReq(fs ? fs.approval_required : approvalRequired);
    setFilePaymentReq(fs ? fs.payment_required : paymentRequired);
    setFileExpiresLocal(toDatetimeLocalValue(fs?.expires_at ?? null));
    setFileMakeVisible(item.visibility_status !== 'hidden');
  };

  const handleFileModeChange = (next: DownloadPermissionMode) => {
    setFileMode(next);
    if (next === 'disabled') {
      setFileDownloadsEnabled(false);
      setFileApprovalReq(false);
      setFilePaymentReq(false);
    } else if (next === 'always_available') {
      setFileDownloadsEnabled(true);
      setFileApprovalReq(false);
      setFilePaymentReq(false);
    } else if (next === 'approval_required') {
      setFileDownloadsEnabled(true);
      setFileApprovalReq(true);
      setFilePaymentReq(false);
    } else if (next === 'payment_required') {
      setFileDownloadsEnabled(true);
      setFileApprovalReq(false);
      setFilePaymentReq(true);
    } else if (next === 'approval_and_payment_required') {
      setFileDownloadsEnabled(true);
      setFileApprovalReq(true);
      setFilePaymentReq(true);
    }
  };

  const handleSaveFileOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFile) return;
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const isoExp = fileExpiresLocal ? new Date(fileExpiresLocal).toISOString() : null;
      const res = await updateFileDeliverySettings(accessToken, projectId, editingFile.id, {
        overrideProjectDefault: fileOverrideEnabled,
        downloadsEnabled: fileDownloadsEnabled,
        permissionMode: fileMode,
        approvalRequired: fileApprovalReq,
        paymentRequired: filePaymentReq,
        expiresAt: isoExp,
        makeVisibleToClient: fileMakeVisible,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg(`Updated download rule for "${editingFile.original_filename}".`);
      setEditingFile(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyIntegrity = async (item: DeliveryFileRuleItem) => {
    setVerifyingFileId(item.id);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await verifyDeliverableIntegrity(accessToken, projectId, item.id);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not verify file integrity.');
        return;
      }
      if (res.data.verified) {
        setInfoMsg(
          `SHA-256 verified for "${item.original_filename}" (${res.data.actualBytes} bytes bit-identical).`
        );
      } else {
        setErrorMsg(
          `Integrity mismatch on "${item.original_filename}": expected ${res.data.expectedSha256.slice(0, 12)}, got ${res.data.actualSha256.slice(0, 12)}.`
        );
      }
      await loadAll();
    } finally {
      setVerifyingFileId(null);
    }
  };

  if (loading && !bundle) {
    return (
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center text-[0.9375rem] font-normal leading-[1.6] text-[#727680] dark:text-[#9397A1]">
        Loading download permissions &amp; delivery history...
      </div>
    );
  }

  const canManage = bundle?.canManage ?? false;
  const entitlementsCount = bundle?.entitlements.length ?? 0;
  const verifiedEntitlementsCount =
    bundle?.entitlements.filter((e) => e.entitlement_status === 'verified' && !e.revoked_at).length ?? 0;

  return (
    <div className="space-y-6">
      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* 1. Project-Wide Default Policy & ZIP Governance */}
      <form
        onSubmit={handleProjectFormSubmit}
        className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E5DF] dark:border-white/10 pb-4">
          <div className="space-y-1">
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Project Delivery &amp; Download Policy</span>
            </h2>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Control default original file permissions, approval/payment gates, expiration windows, and bulk ZIP streaming.
            </p>
          </div>
          {canManage && (
            <Button
              type="submit"
              disabled={saving}
              icon={<Save className="w-3.5 h-3.5" />}
              className="self-start"
            >
              {saving ? 'Saving...' : 'Save Policy'}
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Permission Modes */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                Default Download Permission Mode
              </span>
              <label className="inline-flex items-center gap-2 text-[0.8125rem] font-medium leading-[1.5] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={downloadsEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDownloadsEnabled(checked);
                    if (!checked) setDefaultMode('disabled');
                    else if (defaultMode === 'disabled') handleModeChange('approval_required');
                  }}
                  className="rounded border-[#E7E5DF] accent-[#315BDB]"
                />
                <span>Enable Project Downloads</span>
              </label>
            </div>

            <div className="space-y-2">
              {PERMISSION_MODE_OPTIONS.map((opt) => {
                const selected = defaultMode === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer studio-transition ${
                      selected
                        ? 'border-[#315BDB] bg-[#DCE5F8]/35 dark:border-[#315BDB] dark:bg-[#315BDB]/15'
                        : 'border-[#E7E5DF] dark:border-white/10 hover:bg-[#F6F3ED]/70 dark:hover:bg-[#16181C]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="project-default-mode"
                      value={opt.value}
                      disabled={!canManage}
                      checked={selected}
                      onChange={() => handleModeChange(opt.value)}
                      className="mt-1 accent-[#315BDB]"
                    />
                    <div className="min-w-0">
                      <div className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                        {opt.label}
                      </div>
                      <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                        {opt.description}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Toggles, Expiration & Paystack Entitlement Interface Status */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
              <div className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
                <Archive className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Bulk ZIP &amp; Condition Flags</span>
              </div>

              <label className="flex items-start gap-2.5 text-[0.8125rem] leading-[1.5] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManage || !downloadsEnabled}
                  checked={zipDownloadEnabled}
                  onChange={(e) => setZipDownloadEnabled(e.target.checked)}
                  className="mt-1 accent-[#315BDB]"
                />
                <span>
                  <span className="font-medium block text-[#24262B] dark:text-[#F6F3ED]">
                    Allow Streaming Bulk ZIP Downloads
                  </span>
                  <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                    Clients can download authorized selected files in a single ZIP archive; locked files are excluded.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-[0.8125rem] font-normal leading-[1.5] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManage || !downloadsEnabled}
                  checked={approvalRequired}
                  onChange={(e) => setApprovalRequired(e.target.checked)}
                  className="mt-1 accent-[#315BDB]"
                />
                <span>Require exact file-version client approval</span>
              </label>

              <label className="flex items-start gap-2.5 text-[0.8125rem] font-normal leading-[1.5] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManage || !downloadsEnabled}
                  checked={paymentRequired}
                  onChange={(e) => setPaymentRequired(e.target.checked)}
                  className="mt-1 accent-[#315BDB]"
                />
                <span>Require verified backend payment entitlement</span>
              </label>
            </div>

            {/* Expiration & Access Renewal */}
            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
              <div className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                <span>Download Expiration &amp; Access Renewal</span>
              </div>
              <input
                type="datetime-local"
                disabled={!canManage}
                value={defaultExpirationLocal}
                onChange={(e) => setDefaultExpirationLocal(e.target.value)}
                aria-label="Project default download expiration"
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums focus:border-[#315BDB] focus:outline-none"
              />
              {canManage && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRenewProject({ extendDays: 14 })}
                    className="inline-flex items-center gap-1 rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-1.5 text-[0.75rem] font-medium leading-[1.35] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] whitespace-nowrap studio-transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Renew +14 Days</span>
                  </button>
                  {defaultExpirationLocal && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRenewProject({ clearExpiration: true })}
                      className="rounded-[8px] border border-[#E7E5DF] dark:border-white/15 px-2.5 py-1.5 text-[0.75rem] font-medium leading-[1.35] hover:bg-black/5 dark:hover:bg-white/5 whitespace-nowrap studio-transition"
                    >
                      Clear Expiry
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Phase 10 Paystack Entitlement Interface Status */}
            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-1.5">
              <div className="text-[0.875rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <span>Payment Entitlement Engine</span>
                </span>
                <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                  {verifiedEntitlementsCount}/{entitlementsCount} Verified
                </span>
              </div>
              <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#9397A1] leading-[1.5]">
                Payment-locked deliverables strictly require a server-verified record in{' '}
                <code className="font-mono">payment_entitlements</code>. Automated Paystack verification connects in Phase 10.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="delivery-instructions-input" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Client Delivery Instructions (Displayed Above Client Deliverables)
          </label>
          <textarea
            id="delivery-instructions-input"
            rows={2}
            disabled={!canManage}
            value={deliveryInstructions}
            onChange={(e) => setDeliveryInstructions(e.target.value)}
            placeholder="e.g., Print-ready TIFF masters unlock automatically once V2 proofs are approved."
            className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.6] focus:border-[#315BDB] focus:outline-none studio-transition"
          />
        </div>
      </form>

      {/* 2. Per-File Overrides & Zero-Loss Integrity Table */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Individual File Download Permissions &amp; SHA-256 Verification</span>
            </h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Files inherit the project policy unless you enable a custom file-level override.
            </p>
          </div>
          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] tabular-nums">
            {bundle?.files.length ?? 0} Stored Deliverables
          </span>
        </div>

        {!bundle || bundle.files.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-8 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1]">
            Upload original deliverables in the Vault tab to configure individual download rules.
          </div>
        ) : (
          <div className="space-y-3">
            {bundle.files.map((item) => {
              const ev = item.evaluation;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[0.9375rem] font-semibold leading-[1.4] text-[#24262B] dark:text-[#F6F3ED] truncate">
                        {item.display_name}
                      </span>
                      <span className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#5B5F68] dark:text-[#C5C8CE]">
                        V{item.version_number}
                      </span>
                      {ev.usesFileOverride && (
                        <StatusIndicator label="Custom Override" tone="cobalt" />
                      )}
                      {item.visibility_status === 'hidden' || item.visibility_status === null ? (
                        <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                          Hidden from client portal
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                      <span>{item.original_filename}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{formatBytes(item.file_size_bytes)}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>
                        SHA-256: <code className="font-mono">{item.sha256_checksum.slice(0, 12)}&hellip;</code>{' '}
                        {item.checksum_verified ? '(Verified)' : ''}
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span>
                        Downloads: {item.allowed_downloads_count} ok / {item.denied_downloads_count} blocked
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          ev.canDownload
                            ? 'text-[#345040] dark:text-[#CBE0D3]'
                            : 'text-[#9A4229] dark:text-[#F5B5A2]'
                        }`}
                      >
                        {ev.canDownload ? (
                          <Download className="w-3.5 h-3.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>Client Status: {ev.reasonLabel}</span>
                      </span>
                      {ev.expiresAt && (
                        <span className="text-[#727680] dark:text-[#9397A1]">
                          &middot; Expires {formatDateShort(ev.expiresAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={verifyingFileId === item.id}
                      onClick={() => void handleVerifyIntegrity(item)}
                      icon={<ShieldCheck className="w-3.5 h-3.5" />}
                    >
                      {verifyingFileId === item.id ? 'Checking...' : 'Verify SHA-256'}
                    </Button>

                    {canManage && (
                      <Button
                        size="sm"
                        onClick={() => openFileOverrideEditor(item)}
                        icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                      >
                        Configure Rule
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* File Override Modal */}
      {editingFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Configure download rules for ${editingFile.original_filename}`}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveFileOverride}
            className="w-full max-w-lg rounded-2xl border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-6 space-y-5 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                File Download Permission Override
              </h3>
              <p className="text-[0.8125rem] font-normal leading-[1.5] tabular-nums text-[#727680] dark:text-[#9397A1] truncate">
                {editingFile.original_filename} (V{editingFile.version_number})
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#E7E5DF] dark:border-white/10 p-3.5 bg-[#F6F3ED] dark:bg-[#16181C] cursor-pointer">
              <input
                type="checkbox"
                checked={fileOverrideEnabled}
                onChange={(e) => setFileOverrideEnabled(e.target.checked)}
                className="mt-1 accent-[#315BDB]"
              />
              <span>
                <span className="text-[0.875rem] font-semibold leading-[1.35] block text-[#24262B] dark:text-[#F6F3ED]">
                  Override Project Default Policy
                </span>
                <span className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                  When unchecked, this deliverable automatically follows the project-wide default policy.
                </span>
              </span>
            </label>

            {fileOverrideEnabled && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="file-override-mode" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                    File Permission Mode
                  </label>
                  <select
                    id="file-override-mode"
                    value={fileMode}
                    onChange={(e) => handleFileModeChange(e.target.value as DownloadPermissionMode)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                  >
                    {PERMISSION_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="file-override-exp" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                    Individual File Expiration (Optional)
                  </label>
                  <input
                    id="file-override-exp"
                    type="datetime-local"
                    value={fileExpiresLocal}
                    onChange={(e) => setFileExpiresLocal(e.target.value)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums focus:border-[#315BDB] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {(editingFile.visibility_status === null || editingFile.visibility_status === 'hidden') && (
              <label className="flex items-start gap-2.5 text-[0.8125rem] font-normal leading-[1.5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={fileMakeVisible}
                  onChange={(e) => setFileMakeVisible(e.target.checked)}
                  className="mt-1 accent-[#315BDB]"
                />
                <span>Make this deliverable visible to authorized clients in the portal</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
              <Button variant="outline" onClick={() => setEditingFile(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save File Rule'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* 3. Comprehensive Audit Log: Allowed & Denied Downloads */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
              <History className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Download Audit History</span>
            </h3>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Immutable audit log tracking authorized and blocked original download attempts across clients and guests.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter audit log by file"
              value={filterFileId}
              onChange={(e) => setFilterFileId(e.target.value)}
              className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.875rem] font-medium leading-[1.25] focus:border-[#315BDB] focus:outline-none"
            >
              <option value="">All Files</option>
              {(bundle?.files ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.original_filename}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter audit log by outcome"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'allowed' | 'denied' | '')}
              className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.875rem] font-medium leading-[1.25] focus:border-[#315BDB] focus:outline-none"
            >
              <option value="">All Outcomes</option>
              <option value="allowed">Allowed</option>
              <option value="denied">Blocked / Denied</option>
            </select>

            <select
              aria-label="Filter audit log by delivery method"
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value as 'individual' | 'zip' | '')}
              className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.875rem] font-medium leading-[1.25] focus:border-[#315BDB] focus:outline-none"
            >
              <option value="">Individual &amp; ZIP</option>
              <option value="individual">Individual File</option>
              <option value="zip">Bulk ZIP</option>
            </select>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-6 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1]">
            No download attempts match the selected filters yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                  <th className="py-2 pr-4 font-semibold">Timestamp</th>
                  <th className="py-2 pr-4 font-semibold">Requester</th>
                  <th className="py-2 pr-4 font-semibold">Deliverable</th>
                  <th className="py-2 pr-4 font-semibold">Method</th>
                  <th className="py-2 pr-4 font-semibold">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DF]/70 dark:divide-white/5 text-[0.8125rem] font-normal leading-[1.5]">
                {history.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#727680] dark:text-[#9397A1]">
                      {formatRelativeTime(rec.created_at)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-[#24262B] dark:text-[#F6F3ED]">
                      {rec.requester_label || (rec.requester_guest_access_id ? 'Guest' : 'Client')}
                    </td>
                    <td className="py-2.5 pr-4 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                      {rec.original_filename || 'Bulk ZIP'}
                      {rec.version_number ? ` (V${rec.version_number})` : ''}
                    </td>
                    <td className="py-2.5 pr-4 text-[0.75rem] font-medium leading-[1.35]">
                      {rec.download_method === 'zip' ? 'ZIP' : 'Individual'}
                    </td>
                    <td className="py-2.5 pr-4 text-[0.75rem] font-medium leading-[1.35]">
                      {rec.authorization_status === 'allowed' ? (
                        <StatusIndicator
                          label="Authorized"
                          tone="sage"
                          icon={<CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        />
                      ) : (
                        <StatusIndicator
                          label={`Blocked: ${rec.denial_reason || 'Policy denied'}`}
                          tone="clay"
                          icon={<ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmLockOpen}
        title="Disable Project Downloads?"
        description="This immediately blocks original individual and ZIP downloads across all deliverables for clients and guests. Inline previews remain available according to file visibility."
        confirmLabel="Disable All Downloads"
        destructive
        busy={saving}
        onConfirm={() => void persistProjectSettings()}
        onCancel={() => setConfirmLockOpen(false)}
      />
    </div>
  );
}
