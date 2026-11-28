import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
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
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#6C706C] dark:text-[#9CA19C]">
            <RotateCcw className="w-3.5 h-3.5 text-[#567617] dark:text-[#B7D96C]" />
            <span>Project Revision Allowance</span>
          </div>
          {policy ? (
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-lg font-bold tabular-nums">
                {policy.revisionsUsed} of {policy.totalRevisionLimit} rounds used
              </span>
              <span className="text-xs text-[#4F544F] dark:text-[#B8BCB8] font-mono tabular-nums">
                &middot; {policy.revisionsRemaining} remaining
              </span>
              {policy.requireRevisionAcknowledgment && (
                <span className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                  &middot; Creator acknowledgment required
                </span>
              )}
            </div>
          ) : (
            <div className="text-sm font-semibold">Loading revision allowance...</div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canManage && (
            <button
              type="button"
              onClick={() => setPolicyOpen((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Revision Policy</span>
            </button>
          )}
          <button
            type="button"
            disabled={limitReached}
            onClick={() => setCreateOpen((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{limitReached ? 'Revision Limit Reached' : 'Request Revision'}</span>
          </button>
        </div>
      </div>

      {limitReached && policy && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200">
          All {policy.totalRevisionLimit} included revision rounds have been used on this project.{' '}
          {policy.allowAdditionalRevisions
            ? 'Send a message to the studio creator if you need additional revision rounds granted.'
            : 'Additional revision requests are disabled for this project.'}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{infoMsg}</span>
        </div>
      )}

      {/* Creator Policy Settings Form */}
      {policyOpen && canManage && (
        <form
          onSubmit={handleSavePolicy}
          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 space-y-4 text-xs"
        >
          <h4 className="font-display text-sm font-bold">Configure Project Revision Allowance</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rev-base-limit" className="block font-medium">
                Included Revision Rounds
              </label>
              <input
                id="rev-base-limit"
                type="number"
                min={0}
                max={100}
                value={limitInput}
                onChange={(e) => setLimitInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rev-extra-granted" className="block font-medium">
                Additional Rounds Granted
              </label>
              <input
                id="rev-extra-granted"
                type="number"
                min={0}
                max={50}
                value={extraRoundsInput}
                onChange={(e) => setExtraRoundsInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 font-mono"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={requireAckInput}
                onChange={(e) => setRequireAckInput(e.target.checked)}
                className="accent-[#B7D96C]"
              />
              <span>Require creator acknowledgment before submitting revisions</span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowAdditionalInput}
                onChange={(e) => setAllowAdditionalInput(e.target.checked)}
                className="accent-[#B7D96C]"
              />
              <span>Allow granting additional revision rounds later</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#B7D96C] px-4 py-2 font-semibold text-[#171918]"
            >
              Save Policy
            </button>
            <button
              type="button"
              onClick={() => setPolicyOpen(false)}
              className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3.5 py-2"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* New Revision Request Form */}
      {createOpen && !limitReached && (
        <form
          onSubmit={handleCreateRevision}
          className="rounded-2xl border border-[#B7D96C] bg-white dark:bg-[#1E211F] p-5 sm:p-6 space-y-4 text-xs"
        >
          <h4 className="font-display text-base font-bold">Submit New Revision Request</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="rev-title" className="block font-medium">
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
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rev-file" className="block font-medium">
                Related Deliverable (Optional)
              </label>
              <select
                id="rev-file"
                value={relatedFileId}
                onChange={(e) => setRelatedFileId(e.target.value)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5"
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
              <label htmlFor="rev-priority" className="block font-medium">
                Priority
              </label>
              <select
                id="rev-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as RevisionPriority)}
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="rev-desc" className="block font-medium">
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
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 cursor-pointer hover:border-[#B7D96C]">
                {uploadingAtt ? (
                  <Upload className="w-3.5 h-3.5 animate-pulse text-[#B7D96C]" />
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
            <button
              type="submit"
              disabled={busy || uploadingAtt}
              className="rounded-lg bg-[#B7D96C] px-4 py-2.5 font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-40"
            >
              {busy ? 'Submitting...' : 'Submit Revision Request'}
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3.5 py-2.5"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Revisions List */}
      {loading ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center text-xs text-[#6C706C]">
          Loading revision requests...
        </div>
      ) : revisions.length === 0 ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center space-y-2">
          <p className="font-display text-sm font-bold">No revision requests yet</p>
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] max-w-md mx-auto">
            Formal revision rounds track scope usage, assignment, updated deliverables, and immutable status explanations.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {revisions.map((rev) => {
            const historyExpanded = Boolean(expandedHistoryIds[rev.id]);
            const status = rev.revision_status;
            const isEditingStatus = activeTransitionId === rev.id;

            return (
              <div
                key={rev.id}
                className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span className="font-mono font-bold text-[#567617] dark:text-[#B7D96C] tabular-nums">
                        Round #{rev.round_number}
                      </span>
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">&middot;</span>
                      <span className="font-semibold text-[#171918] dark:text-[#F7F7F4]">
                        {STATUS_LABELS[status]}
                      </span>
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">&middot;</span>
                      <span>Priority: {PRIORITY_LABELS[rev.priority]}</span>
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">&middot;</span>
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">
                        Requested by {rev.requested_by_name} ({formatRelativeTime(rev.created_at)})
                      </span>
                    </div>

                    <h4 className="font-display text-base font-bold">{rev.title}</h4>
                    <p className="text-xs sm:text-sm text-[#4F544F] dark:text-[#B8BCB8] whitespace-pre-line leading-relaxed">
                      {rev.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#6C706C] dark:text-[#9CA19C] pt-1">
                      {rev.related_file_name && (
                        <span>
                          Deliverable:{' '}
                          <strong className="text-[#171918] dark:text-[#F7F7F4]">
                            {rev.related_file_name}
                            {rev.related_version_number ? ` (v${rev.related_version_number})` : ''}
                          </strong>
                        </span>
                      )}
                      {rev.assigned_to_name && (
                        <span>
                          Assigned to:{' '}
                          <strong className="text-[#171918] dark:text-[#F7F7F4]">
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
                          className="inline-flex items-center gap-1 font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{rev.attachment_filename}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Role-specific Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                    {canManage && status !== 'completed' && status !== 'cancelled' && (
                      <button
                        type="button"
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
                        className="rounded-lg bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#171918] hover:bg-[#A6CA5A]"
                      >
                        {isEditingStatus ? 'Close Update' : 'Update Progress'}
                      </button>
                    )}

                    {actorRole === 'client' && status === 'submitted_for_review' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setActiveTransitionId(rev.id);
                            setTransitionStatus('completed');
                            setTransitionExplanation('Approved revised deliverable.');
                          }}
                          className="rounded-lg bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#171918]"
                        >
                          Accept &amp; Complete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setActiveTransitionId(rev.id);
                            setTransitionStatus('changes_requested');
                            setTransitionExplanation('');
                          }}
                          className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 font-semibold"
                        >
                          Request Follow-up Changes
                        </button>
                      </>
                    )}

                    {actorRole === 'client' && status === 'requested' && (
                      <button
                        type="button"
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
                        className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 font-medium text-red-700 dark:text-red-300"
                      >
                        Cancel Request
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Transition Form */}
                {isEditingStatus && (
                  <form
                    onSubmit={(e) => void handleTransitionSubmit(e, rev.id)}
                    className="rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="block font-medium">Next Status</label>
                        <select
                          value={transitionStatus}
                          onChange={(e) =>
                            setTransitionStatus(e.target.value as Phase6RevisionStatus)
                          }
                          className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-2.5 py-2 font-semibold"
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
                            <label className="block font-medium">Assign Team Member</label>
                            <select
                              value={transitionAssignee}
                              onChange={(e) => setTransitionAssignee(e.target.value)}
                              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-2.5 py-2"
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
                            <label className="block font-medium">Link Revised Deliverable</label>
                            <select
                              value={transitionFileId}
                              onChange={(e) => setTransitionFileId(e.target.value)}
                              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-2.5 py-2"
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
                      <label className="block font-medium">Status Note / Explanation</label>
                      <input
                        type="text"
                        required
                        value={transitionExplanation}
                        onChange={(e) => setTransitionExplanation(e.target.value)}
                        placeholder="Explain what was updated or why status changed..."
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3 py-2"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busy || !transitionExplanation.trim()}
                        className="rounded-lg bg-[#B7D96C] px-3.5 py-2 font-semibold text-[#171918] disabled:opacity-40"
                      >
                        Save Transition
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTransitionId(null)}
                        className="px-3 py-2 font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Revision History Accordion */}
                <div className="pt-2 border-t border-[#DCDDDA]/60 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHistoryIds((prev) => ({
                        ...prev,
                        [rev.id]: !prev[rev.id],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4F544F] dark:text-[#B8BCB8] hover:text-[#171918] dark:hover:text-white"
                  >
                    {historyExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>Status History ({rev.history?.length ?? 0})</span>
                  </button>

                  {historyExpanded && (
                    <div className="mt-3 space-y-2 pl-3 border-l-2 border-[#DCDDDA] dark:border-white/15">
                      {(rev.history ?? []).map((h) => (
                        <div key={h.id} className="text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold capitalize">
                              {h.previous_status
                                ? `${h.previous_status.replace(/_/g, ' ')} -> `
                                : ''}
                              {h.new_status.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono text-[11px] text-[#6C706C] tabular-nums">
                              {formatDateShort(h.created_at)}
                            </span>
                          </div>
                          <div className="text-[#4F544F] dark:text-[#B8BCB8]">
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
