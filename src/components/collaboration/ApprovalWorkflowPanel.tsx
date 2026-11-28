import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  ApprovalHistoryRecord,
  ApprovalRequestRecord,
  CollaborationDeliverableOption,
  DeliverableApprovalStatus,
} from '../../types/collaboration';
import {
  decideDeliverableApproval,
  fetchProjectApprovals,
  submitDeliverableForApproval,
  withdrawDeliverableApproval,
} from '../../lib/collaborationApi';
import { formatFileSize, formatRelativeTime } from '../workspace/helpers';

interface ApprovalWorkflowPanelProps {
  projectId: string;
  accessToken: string;
  actorRole: 'creator' | 'team_member' | 'client';
  canManage: boolean;
  deliverables: CollaborationDeliverableOption[];
  realtimeSignal: number;
  onDataChanged?: () => void;
}

const APPROVAL_LABELS: Record<DeliverableApprovalStatus, string> = {
  not_submitted: 'Not Submitted',
  awaiting_client_review: 'Awaiting Client Review',
  approved: 'Approved',
  changes_requested: 'Changes Requested',
  withdrawn: 'Withdrawn',
};

export function ApprovalWorkflowPanel({
  projectId,
  accessToken,
  actorRole,
  canManage,
  deliverables,
  realtimeSignal,
  onDataChanged,
}: ApprovalWorkflowPanelProps) {
  const [approvals, setApprovals] = useState<ApprovalRequestRecord[]>([]);
  const [history, setHistory] = useState<Array<ApprovalHistoryRecord & { file_name?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Creator submission form
  const [submitFileId, setSubmitFileId] = useState(deliverables[0]?.id || '');
  const [submissionComment, setSubmissionComment] = useState('');

  // Client decision form
  const [activeDecisionId, setActiveDecisionId] = useState<string | null>(null);
  const [decisionChoice, setDecisionChoice] = useState<'approved' | 'changes_requested'>(
    'approved'
  );
  const [decisionComment, setDecisionComment] = useState('');

  useEffect(() => {
    if (!submitFileId && deliverables.length > 0) {
      setSubmitFileId(deliverables[0].id);
    }
  }, [deliverables, submitFileId]);

  const loadApprovals = useCallback(async () => {
    const res = await fetchProjectApprovals(accessToken, projectId);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load approval submissions.');
      return;
    }
    setApprovals(res.data.approvals);
    setHistory(res.data.history);
  }, [accessToken, projectId]);

  useEffect(() => {
    setLoading(true);
    void loadApprovals();
  }, [loadApprovals]);

  useEffect(() => {
    if (realtimeSignal > 0) {
      void loadApprovals();
    }
  }, [realtimeSignal, loadApprovals]);

  const handleSubmitForApproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || !submitFileId || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await submitDeliverableForApproval(accessToken, projectId, {
        fileId: submitFileId,
        submissionComment: submissionComment.trim() || undefined,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setSubmissionComment('');
      setInfoMsg('Deliverable version submitted to client for formal approval.');
      await loadApprovals();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleClientDecision = async (e: FormEvent, approvalId: string) => {
    e.preventDefault();
    if (actorRole !== 'client' || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await decideDeliverableApproval(accessToken, projectId, approvalId, {
        decision: decisionChoice,
        decisionComment: decisionComment.trim() || undefined,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setActiveDecisionId(null);
      setDecisionComment('');
      setInfoMsg(
        decisionChoice === 'approved'
          ? 'Deliverable version formally approved.'
          : 'Change request recorded for this deliverable version.'
      );
      await loadApprovals();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (approvalId: string) => {
    if (!canManage || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await withdrawDeliverableApproval(accessToken, projectId, approvalId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      await loadApprovals();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const awaitingList = approvals.filter((a) => a.approval_status === 'awaiting_client_review');
  const decidedList = approvals.filter((a) => a.approval_status !== 'awaiting_client_review');

  return (
    <div className="space-y-6">
      {/* Creator Submission Card */}
      {canManage && (
        <form
          onSubmit={handleSubmitForApproval}
          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <h4 className="font-display text-base font-bold flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
              <span>Submit Exact Deliverable Version for Client Approval</span>
            </h4>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              Approvals bind permanently to the exact file version submitted. Uploading a newer version later requires a fresh approval submission.
            </p>
          </div>

          {deliverables.length === 0 ? (
            <p className="text-xs text-[#6C706C]">
              Upload deliverables to your project vault before requesting formal approval.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
              <div className="md:col-span-5">
                <select
                  value={submitFileId}
                  onChange={(e) => setSubmitFileId(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5 font-semibold"
                >
                  {deliverables.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.display_name} &mdash; Version {d.version_number} (
                      {formatFileSize(d.file_size_bytes)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={submissionComment}
                  onChange={(e) => setSubmissionComment(e.target.value)}
                  placeholder="Optional submission note for client..."
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2.5"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !submitFileId}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2.5 font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit</span>
                </button>
              </div>
            </div>
          )}
        </form>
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

      {/* Awaiting Client Review */}
      <div className="space-y-3">
        <h4 className="font-display text-sm font-bold flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-500" />
          <span>Awaiting Client Sign-Off ({awaitingList.length})</span>
        </h4>

        {loading ? (
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 text-center text-xs text-[#6C706C]">
            Loading approvals...
          </div>
        ) : awaitingList.length === 0 ? (
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
            No deliverable versions are currently awaiting client review.
          </div>
        ) : (
          <div className="space-y-3">
            {awaitingList.map((req) => {
              const latestMatch = deliverables.find(
                (d) =>
                  d.id === req.file_id ||
                  (req.root_file_id && d.root_file_id === req.root_file_id)
              );
              const newerVersionUploaded =
                latestMatch && latestMatch.version_number > req.version_number;
              const isDeciding = activeDecisionId === req.id;

              return (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#B7D96C] bg-white dark:bg-[#1E211F] p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#567617] dark:text-[#B7D96C]">
                          Version {req.version_number}
                        </span>
                        <span>&middot;</span>
                        <span className="text-[#6C706C] dark:text-[#9CA19C]">
                          Submitted by {req.submitted_by_name} {formatRelativeTime(req.submitted_at)}
                        </span>
                      </div>
                      <h5 className="font-display text-base font-bold">{req.file_name}</h5>
                      {req.submission_comment && (
                        <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8]">
                          &ldquo;{req.submission_comment}&rdquo;
                        </p>
                      )}
                      {newerVersionUploaded && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Note: Version {latestMatch.version_number} has since been uploaded. Approving here applies strictly to Version {req.version_number}.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                      {actorRole === 'client' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDecisionId(req.id);
                              setDecisionChoice('approved');
                              setDecisionComment('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 font-semibold text-[#171918] hover:bg-[#A6CA5A]"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Approve v{req.version_number}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDecisionId(req.id);
                              setDecisionChoice('changes_requested');
                              setDecisionComment('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3.5 py-2 font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Request Changes</span>
                          </button>
                        </>
                      )}

                      {canManage && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleWithdraw(req.id)}
                          className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 font-medium hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  </div>

                  {isDeciding && actorRole === 'client' && (
                    <form
                      onSubmit={(e) => void handleClientDecision(e, req.id)}
                      className="rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 space-y-3 text-xs"
                    >
                      <div className="font-semibold">
                        {decisionChoice === 'approved'
                          ? `Confirm Formal Approval for ${req.file_name} (Version ${req.version_number})`
                          : `Request Changes on ${req.file_name} (Version ${req.version_number})`}
                      </div>
                      <textarea
                        rows={2}
                        required={decisionChoice === 'changes_requested'}
                        value={decisionComment}
                        onChange={(e) => setDecisionComment(e.target.value)}
                        placeholder={
                          decisionChoice === 'approved'
                            ? 'Optional sign-off note for the studio...'
                            : 'Explain specifically what must be updated before approval...'
                        }
                        className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] p-2.5"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-[#B7D96C] px-4 py-2 font-semibold text-[#171918]"
                        >
                          {busy ? 'Recording...' : 'Confirm Decision'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveDecisionId(null)}
                          className="px-3 py-2"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Immutable Approval Audit History */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCDDDA] dark:border-white/10">
          <h4 className="font-display text-sm font-bold">
            Deliverable Approval History ({decidedList.length} finalized &middot; {history.length} audit events)
          </h4>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
            No approval decisions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#DCDDDA] dark:divide-white/10">
            {history.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-semibold ${
                        item.new_status === 'approved'
                          ? 'text-emerald-700 dark:text-[#B7D96C]'
                          : item.new_status === 'changes_requested'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[#171918] dark:text-[#F7F7F4]'
                      }`}
                    >
                      {APPROVAL_LABELS[item.new_status as DeliverableApprovalStatus] ??
                        item.new_status.replace(/_/g, ' ')}
                    </span>
                    <span>&middot;</span>
                    <span className="font-medium">{item.file_name}</span>
                    <span className="font-mono text-[#6C706C] tabular-nums">
                      (v{item.version_number})
                    </span>
                  </div>
                  <div className="text-[#4F544F] dark:text-[#B8BCB8]">
                    {item.actor_name}
                    {item.comment ? ` — "${item.comment}"` : ''}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#6C706C] dark:text-[#9CA19C] tabular-nums shrink-0">
                  {formatRelativeTime(item.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
