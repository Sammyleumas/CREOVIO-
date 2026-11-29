import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Paperclip,
  Plus,
  RotateCcw,
  Settings2,
  Upload,
} from 'lucide-react';
import type {
  CollaborationDeliverableOption,
  CollaborationParticipant,
  Phase6RevisionRecord,
  Phase6RevisionStatus,
  RevisionPriority,
} from '../../types/collaboration';
import {
  createRevisionRequest,
  fetchProjectRevisions,
  getCollaborationAttachmentUrl,
  transitionRevisionStatus,
  updateRevisionPolicySettings,
  uploadCollaborationAttachment,
  type RevisionPolicySummary,
} from '../../lib/collaborationApi';
import { Button, NotificationBanner, StatusIndicator } from '../ui';
import { formatDateShort, formatRelativeTime } from '../workspace/helpers';

interface RevisionManagementPanelProps {
  projectId: string;
  accessToken: string;
  actorRole: 'creator' | 'team_member' | 'client';
  canManage: boolean;
  deliverables: CollaborationDeliverableOption[];
  participants: CollaborationParticipant[];
  realtimeSignal: number;
  onDataChanged?: () => void;
}

const PRIORITY_LABELS: Record<RevisionPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

const STATUS_LABELS: Record<Phase6RevisionStatus, string> = {
  requested: 'Requested',
  acknowledged: 'Acknowledged',
  in_progress: 'In Progress',
  submitted_for_review: 'Submitted for Review',
  changes_requested: 'Changes Requested',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function RevisionManagementPanel({
  projectId,
  accessToken,
  actorRole,
  canManage,
  deliverables,
  participants,
  realtimeSignal,
  onDataChanged,
}: RevisionManagementPanelProps) {
  const [revisions, setRevisions] = useState<Phase6RevisionRecord[]>([]);
  const [policy, setPolicy] = useState<RevisionPolicySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Create revision request form
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<RevisionPriority>('normal');
  const [relatedFileId, setRelatedFileId] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<{
    id: string;
    original_filename: string;
  } | null>(null);
  const [uploadingAtt, setUploadingAtt] = useState(false);

  // Creator revision policy editor
  const [policyOpen, setPolicyOpen] = useState(false);
  const [limitInput, setLimitInput] = useState(3);
  const [extraRoundsInput, setExtraRoundsInput] = useState(0);
  const [requireAckInput, setRequireAckInput] = useState(true);
  const [allowAdditionalInput, setAllowAdditionalInput] = useState(true);

  // Expanded history + status update form per card
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [activeTransitionId, setActiveTransitionId] = useState<string | null>(null);
  const [transitionStatus, setTransitionStatus] = useState<Phase6RevisionStatus>('acknowledged');
  const [transitionExplanation, setTransitionExplanation] = useState('');
  const [transitionAssignee, setTransitionAssignee] = useState('');
  const [transitionFileId, setTransitionFileId] = useState('');

  const loadRevisions = useCallback(async () => {
    const res = await fetchProjectRevisions(accessToken, projectId);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load revision requests.');
      return;
    }
    setRevisions(res.data.revisions);
    setPolicy(res.data.policy);
    setLimitInput(res.data.policy.baseRevisionLimit);
    setExtraRoundsInput(res.data.policy.additionalRevisionRoundsGranted);
    setRequireAckInput(res.data.policy.requireRevisionAcknowledgment);
    setAllowAdditionalInput(res.data.policy.allowAdditionalRevisions);
  }, [accessToken, projectId]);

  useEffect(() => {
    setLoading(true);
    void loadRevisions();
  }, [loadRevisions]);

  useEffect(() => {
    if (realtimeSignal > 0) {
      void loadRevisions();
    }
  }, [realtimeSignal, loadRevisions]);

  const handleAttachmentUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAtt(true);
    setErrorMsg(null);
    try {
      const res = await uploadCollaborationAttachment(accessToken, projectId, file, 'revision');
      if (res.error || !res.file) {
        setErrorMsg(res.error || 'Could not upload reference file.');
        return;
      }
      setAttachmentFile({ id: res.file.id, original_filename: res.file.original_filename });
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleCreateRevision = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await createRevisionRequest(accessToken, projectId, {
        title: title.trim(),
        description: description.trim(),
        priority,
        relatedFileId: relatedFileId || null,
        attachmentFileId: attachmentFile?.id || null,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setTitle('');
      setDescription('');
      setPriority('normal');
      setRelatedFileId('');
      setAttachmentFile(null);
      setCreateOpen(false);
      setInfoMsg('Revision request submitted.');
      await loadRevisions();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await updateRevisionPolicySettings(accessToken, projectId, {
        revisionLimit: limitInput,
        additionalRevisionRoundsGranted: extraRoundsInput,
        requireRevisionAcknowledgment: requireAckInput,
        allowAdditionalRevisions: allowAdditionalInput,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setPolicyOpen(false);
      setInfoMsg('Revision allowance settings saved.');
      await loadRevisions();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleTransitionSubmit = async (e: FormEvent, revisionId: string) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await transitionRevisionStatus(accessToken, projectId, revisionId, {
        status: transitionStatus,
        explanation: transitionExplanation.trim() || undefined,
        assignedTo: transitionAssignee || undefined,
        relatedFileId: transitionFileId || undefined,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setActiveTransitionId(null);
      setTransitionExplanation('');
      setInfoMsg(`Revision updated to "${STATUS_LABELS[transitionStatus]}".`);
      await loadRevisions();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAttachment = async (fileId: string, filename: string) => {
    const res = await getCollaborationAttachmentUrl(accessToken, projectId, fileId, 'download');
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not download revision attachment.');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = res.data.url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const teamParticipants = participants.filter((p) => p.role !== 'client');
  const limitReached =
    actorRole === 'client' && policy ? policy.revisionsRemaining <= 0 : false;

  return (
    <div className="space-y-6">
      {/* Allowance & Controls Header */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            <RotateCcw className="w-3.5 h-3.5 text-[#315BDB] dark:text-[#7D9CF4]" />
            <span>Project Revision Allowance</span>
          </div>
          {policy ? (
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
                {policy.revisionsUsed} of {policy.totalRevisionLimit} rounds used
              </span>
              <span className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] tabular-nums">
                &middot; {policy.revisionsRemaining} remaining
              </span>
              {policy.requireRevisionAcknowledgment && (
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  &middot; Creator acknowledgment required
                </span>
              )}
            </div>
          ) : (
            <div className="text-[0.9375rem] font-normal leading-[1.5]">
              Loading revision allowance...
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canManage && (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setPolicyOpen((p) => !p)}
              icon={<Settings2 className="w-3.5 h-3.5" />}
            >
              Revision Policy
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={limitReached}
            onClick={() => setCreateOpen((p) => !p)}
            icon={<Plus className="w-3.5 h-3.5" />}
          >
            {limitReached ? 'Revision Limit Reached' : 'Request Revision'}
          </Button>
        </div>
      </div>

      {limitReached && policy && (
        <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/18 p-4 text-[0.8125rem] leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5] tabular-nums">
          All {policy.totalRevisionLimit} included revision rounds have been used on this project.{' '}
          {policy.allowAdditionalRevisions
            ? 'Send a message to the studio creator if you need additional revision rounds granted.'
            : 'Additional revision requests are disabled for this project.'}
        </div>
      )}

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* Creator Policy Settings Form */}
      {policyOpen && canManage && (
        <form
          onSubmit={handleSavePolicy}
          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4"
        >
          <h4 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            Configure Project Revision Allowance
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="rev-base-limit"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Included Revision Rounds
              </label>
              <input
                id="rev-base-limit"
                type="number"
                min={0}
                max={100}
                value={limitInput}
                onChange={(e) => setLimitInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rev-extra-granted"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Additional Rounds Granted
              </label>
              <input
                id="rev-extra-granted"
                type="number"
                min={0}
                max={50}
                value={extraRoundsInput}
                onChange={(e) => setExtraRoundsInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED]">
              <input
                type="checkbox"
                checked={requireAckInput}
                onChange={(e) => setRequireAckInput(e.target.checked)}
                className="accent-[#315BDB]"
              />
              <span>Require creator acknowledgment before submitting revisions</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED]">
              <input
                type="checkbox"
                checked={allowAdditionalInput}
                onChange={(e) => setAllowAdditionalInput(e.target.checked)}
                className="accent-[#315BDB]"
              />
              <span>Allow granting additional revision rounds later</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" size="md" disabled={busy}>
              Save Policy
            </Button>
            <Button type="button" variant="outline" size="md" onClick={() => setPolicyOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* New Revision Request Form */}
      {createOpen && !limitReached && (
        <form
          onSubmit={handleCreateRevision}
          className="rounded-2xl border border-[#315BDB]/50 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 sm:p-6 space-y-4"
        >
          <h4 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            Submit New Revision Request
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="rev-title"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Revision Title
              </label>
              <input
                id="rev-title"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Warm up skin tones on hero look & tighten 0:18 cut"
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rev-file"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Related Deliverable (Optional)
              </label>
              <select
                id="rev-file"
                value={relatedFileId}
                onChange={(e) => setRelatedFileId(e.target.value)}
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
              >
                <option value="">General project revision</option>
                {deliverables.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.display_name} (v{d.version_number})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rev-priority"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Priority
              </label>
              <select
                id="rev-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as RevisionPriority)}
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="rev-desc"
                className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]"
              >
                Detailed Revision Instructions
              </label>
              <textarea
                id="rev-desc"
                rows={3}
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Specify exact changes, references, or feedback items..."
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] cursor-pointer hover:border-[#315BDB] studio-transition">
                {uploadingAtt ? (
                  <Upload className="w-3.5 h-3.5 text-[#315BDB] dark:text-[#7D9CF4]" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
                <span>
                  {uploadingAtt
                    ? 'Uploading attachment...'
                    : attachmentFile
                      ? `Attached: ${attachmentFile.original_filename}`
                      : 'Attach Reference File (Optional)'}
                </span>
                <input
                  type="file"
                  onChange={handleAttachmentUpload}
                  disabled={uploadingAtt}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Button type="submit" variant="primary" size="md" disabled={busy || uploadingAtt}>
              {busy ? 'Submitting...' : 'Submit Revision Request'}
            </Button>
            <Button type="button" variant="outline" size="md" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* Revisions List */}
      {loading ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          Loading revision requests...
        </div>
      ) : revisions.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center space-y-2">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            No revision requests yet
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] max-w-md mx-auto">
            Formal revision rounds track scope usage, assignment, updated deliverables, and immutable status explanations.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {revisions.map((rev) => {
            const historyExpanded = Boolean(expandedHistoryIds[rev.id]);
            const status = rev.revision_status;
            const isEditingStatus = activeTransitionId === rev.id;
            const statusTone =
              status === 'completed'
                ? 'sage'
                : status === 'changes_requested' || status === 'requested'
                  ? 'clay'
                  : status === 'cancelled'
                    ? 'neutral'
                    : 'cobalt';

            return (
              <div
                key={rev.id}
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5 text-[0.75rem] font-medium leading-[1.35]">
                      <span className="font-semibold text-[#315BDB] dark:text-[#B8CBFF] tabular-nums">
                        Round #{rev.round_number}
                      </span>
                      <StatusIndicator label={STATUS_LABELS[status]} tone={statusTone} />
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">&middot;</span>
                      <span className="text-[#24262B] dark:text-[#F6F3ED]">
                        Priority: {PRIORITY_LABELS[rev.priority]}
                      </span>
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">&middot;</span>
                      <span className="text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        Requested by {rev.requested_by_name} ({formatRelativeTime(rev.created_at)})
                      </span>
                    </div>

                    <h4 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                      {rev.title}
                    </h4>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] whitespace-pre-line">
                      {rev.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] pt-1">
                      {rev.related_file_name && (
                        <span>
                          Deliverable:{' '}
                          <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED] tabular-nums">
                            {rev.related_file_name}
                            {rev.related_version_number ? ` (v${rev.related_version_number})` : ''}
                          </strong>
                        </span>
                      )}
                      {rev.assigned_to_name && (
                        <span>
                          Assigned to:{' '}
                          <strong className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                            {rev.assigned_to_name}
                          </strong>
                        </span>
                      )}
                      {rev.attachment_file_id && rev.attachment_filename && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadAttachment(
                              rev.attachment_file_id!,
                              rev.attachment_filename!
                            )
                          }
                          className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{rev.attachment_filename}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Role-specific Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canManage && status !== 'completed' && status !== 'cancelled' && (
                      <Button
                        type="button"
                        variant={isEditingStatus ? 'outline' : 'primary'}
                        size="sm"
                        onClick={() => {
                          setActiveTransitionId(isEditingStatus ? null : rev.id);
                          setTransitionStatus(
                            status === 'requested'
                              ? 'acknowledged'
                              : status === 'acknowledged'
                                ? 'in_progress'
                                : 'submitted_for_review'
                          );
                          setTransitionAssignee(rev.assigned_to || '');
                          setTransitionFileId(rev.related_file_id || '');
                        }}
                      >
                        {isEditingStatus ? 'Close Update' : 'Update Progress'}
                      </Button>
                    )}

                    {actorRole === 'client' && status === 'submitted_for_review' && (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setActiveTransitionId(rev.id);
                            setTransitionStatus('completed');
                            setTransitionExplanation('Approved revised deliverable.');
                          }}
                        >
                          Accept &amp; Complete
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setActiveTransitionId(rev.id);
                            setTransitionStatus('changes_requested');
                            setTransitionExplanation('');
                          }}
                        >
                          Request Follow-up Changes
                        </Button>
                      </>
                    )}

                    {actorRole === 'client' && status === 'requested' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await transitionRevisionStatus(accessToken, projectId, rev.id, {
                              status: 'cancelled',
                              explanation: 'Cancelled by client before acknowledgment.',
                            });
                            await loadRevisions();
                            onDataChanged?.();
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="text-red-700 dark:text-red-300"
                      >
                        Cancel Request
                      </Button>
                    )}
                  </div>
                </div>

                {/* Inline Transition Form */}
                {isEditingStatus && (
                  <form
                    onSubmit={(e) => void handleTransitionSubmit(e, rev.id)}
                    className="rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                          Next Status
                        </label>
                        <select
                          value={transitionStatus}
                          onChange={(e) =>
                            setTransitionStatus(e.target.value as Phase6RevisionStatus)
                          }
                          className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                        >
                          {canManage ? (
                            <>
                              <option value="acknowledged">Acknowledged</option>
                              <option value="in_progress">In Progress</option>
                              <option value="submitted_for_review">Submitted for Review</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </>
                          ) : (
                            <>
                              <option value="completed">Completed (Accept Revision)</option>
                              <option value="changes_requested">Changes Requested</option>
                            </>
                          )}
                        </select>
                      </div>

                      {canManage && (
                        <>
                          <div className="space-y-1">
                            <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                              Assign Team Member
                            </label>
                            <select
                              value={transitionAssignee}
                              onChange={(e) => setTransitionAssignee(e.target.value)}
                              className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                            >
                              <option value="">Unassigned</option>
                              {teamParticipants.map((m) => (
                                <option key={m.userId} value={m.userId}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                              Link Revised Deliverable
                            </label>
                            <select
                              value={transitionFileId}
                              onChange={(e) => setTransitionFileId(e.target.value)}
                              className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                            >
                              <option value="">Keep current deliverable</option>
                              {deliverables.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.display_name} (v{d.version_number})
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
                        Status Note / Explanation
                      </label>
                      <input
                        type="text"
                        required
                        value={transitionExplanation}
                        onChange={(e) => setTransitionExplanation(e.target.value)}
                        placeholder="Explain what was updated or why status changed..."
                        className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={busy || !transitionExplanation.trim()}
                      >
                        Save Transition
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTransitionId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {/* Revision History Accordion */}
                <div className="pt-2 border-t border-[#E7E5DF]/80 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHistoryIds((prev) => ({
                        ...prev,
                        [rev.id]: !prev[rev.id],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-[#F6F3ED] tabular-nums"
                  >
                    {historyExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>Status History ({rev.history?.length ?? 0})</span>
                  </button>

                  {historyExpanded && (
                    <div className="mt-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/60 dark:bg-[#16181C]/60 p-3.5 space-y-2.5">
                      {(rev.history ?? []).map((h) => (
                        <div key={h.id} className="text-[0.8125rem] leading-[1.5] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold capitalize text-[#24262B] dark:text-[#F6F3ED]">
                              {h.previous_status
                                ? `${h.previous_status.replace(/_/g, ' ')} -> `
                                : ''}
                              {h.new_status.replace(/_/g, ' ')}
                            </span>
                            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              {formatDateShort(h.created_at)}
                            </span>
                          </div>
                          <div className="text-[#5B5F68] dark:text-[#C5C8CE]">
                            {h.changed_by_name}
                            {h.explanation ? `: ${h.explanation}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
