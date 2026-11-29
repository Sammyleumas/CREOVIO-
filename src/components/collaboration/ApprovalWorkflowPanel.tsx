import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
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
import { Button, NotificationBanner } from '../ui';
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
          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <h4 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
              <FileCheck2 className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Submit Exact Deliverable Version for Client Approval</span>
            </h4>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Approvals bind permanently to the exact file version submitted. Uploading a newer version later requires a fresh approval submission.
            </p>
          </div>

          {deliverables.length === 0 ? (
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Upload deliverables to your project vault before requesting formal approval.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <select
                  value={submitFileId}
                  onChange={(e) => setSubmitFileId(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] font-normal leading-[1.5] tabular-nums focus:outline-none focus:border-[#315BDB]"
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
                  className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
                />
              </div>
              <div className="md:col-span-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={busy || !submitFileId}
                  icon={<Send className="w-3.5 h-3.5" />}
                  className="w-full"
                >
                  Submit
                </Button>
              </div>
            </div>
          )}
        </form>
      )}

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* Awaiting Client Review */}
      <div className="space-y-3">
        <h4 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2 tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
          <Clock className="w-4 h-4 text-[#D77B60]" />
          <span>Awaiting Client Sign-Off ({awaitingList.length})</span>
        </h4>

        {loading ? (
          <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
            Loading approvals...
          </div>
        ) : awaitingList.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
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
                  className="rounded-2xl border border-[#315BDB]/45 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[0.75rem] font-medium leading-[1.35]">
                        <span className="font-semibold text-[#315BDB] dark:text-[#B8CBFF] tabular-nums">
                          Version {req.version_number}
                        </span>
                        <span className="text-[#5B5F68] dark:text-[#9397A1]">&middot;</span>
                        <span className="text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                          Submitted by {req.submitted_by_name} {formatRelativeTime(req.submitted_at)}
                        </span>
                      </div>
                      <h5 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                        {req.file_name}
                      </h5>
                      {req.submission_comment && (
                        <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                          &ldquo;{req.submission_comment}&rdquo;
                        </p>
                      )}
                      {newerVersionUploaded && (
                        <p className="text-[0.75rem] font-medium leading-[1.35] text-[#9A4229] dark:text-[#F5B5A2] tabular-nums">
                          Note: Version {latestMatch.version_number} has since been uploaded. Approving here applies strictly to Version {req.version_number}.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {actorRole === 'client' && (
                        <>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setActiveDecisionId(req.id);
                              setDecisionChoice('approved');
                              setDecisionComment('');
                            }}
                            icon={<ShieldCheck className="w-3.5 h-3.5" />}
                            className="tabular-nums"
                          >
                            Approve v{req.version_number}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setActiveDecisionId(req.id);
                              setDecisionChoice('changes_requested');
                              setDecisionComment('');
                            }}
                            icon={<XCircle className="w-3.5 h-3.5" />}
                          >
                            Request Changes
                          </Button>
                        </>
                      )}

                      {canManage && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleWithdraw(req.id)}
                        >
                          Withdraw
                        </Button>
                      )}
                    </div>
                  </div>

                  {isDeciding && actorRole === 'client' && (
                    <form
                      onSubmit={(e) => void handleClientDecision(e, req.id)}
                      className="rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3"
                    >
                      <div className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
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
                        className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
                      />
                      <div className="flex items-center gap-2">
                        <Button type="submit" variant="primary" size="sm" disabled={busy}>
                          {busy ? 'Recording...' : 'Confirm Decision'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setActiveDecisionId(null)}
                        >
                          Cancel
                        </Button>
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
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5DF] dark:border-white/10">
          <h4 className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
            Deliverable Approval History ({decidedList.length} finalized &middot; {history.length} audit events)
          </h4>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
            No approval decisions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
            {history.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[0.8125rem] leading-[1.5]"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-semibold ${
                        item.new_status === 'approved'
                          ? 'text-[#345040] dark:text-[#CBE0D3]'
                          : item.new_status === 'changes_requested'
                            ? 'text-[#9A4229] dark:text-[#F5B5A2]'
                            : 'text-[#24262B] dark:text-[#F6F3ED]'
                      }`}
                    >
                      {APPROVAL_LABELS[item.new_status as DeliverableApprovalStatus] ??
                        item.new_status.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[#5B5F68] dark:text-[#9397A1]">&middot;</span>
                    <span className="font-medium text-[#24262B] dark:text-[#F6F3ED]">
                      {item.file_name}
                    </span>
                    <span className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                      (v{item.version_number})
                    </span>
                  </div>
                  <div className="text-[#5B5F68] dark:text-[#C5C8CE]">
                    {item.actor_name}
                    {item.comment ? ` — "${item.comment}"` : ''}
                  </div>
                </div>
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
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
