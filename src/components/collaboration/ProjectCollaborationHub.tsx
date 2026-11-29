import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Crosshair,
  GitCompare,
  MessageSquare,
  MessagesSquare,
  RotateCcw,
} from 'lucide-react';
import type {
  CollaborationDeliverableOption,
  ProjectCollaborationSummary,
} from '../../types/collaboration';
import {
  fetchCollaborationDeliverables,
  fetchCollaborationSummary,
} from '../../lib/collaborationApi';
import {
  useProjectCollaborationRealtime,
  type CollaborationRealtimeTable,
} from '../../hooks/useProjectCollaborationRealtime';
import { NotificationBanner, StatusIndicator } from '../ui';
import { ProjectMessagesPanel } from './ProjectMessagesPanel';
import { FileReviewStudioPanel } from './FileReviewStudioPanel';
import { RevisionManagementPanel } from './RevisionManagementPanel';
import { ApprovalWorkflowPanel } from './ApprovalWorkflowPanel';
import { ProjectActivityTimeline } from './ProjectActivityTimeline';

export type CollaborationHubTab =
  | 'messages'
  | 'feedback'
  | 'annotations'
  | 'revisions'
  | 'versions'
  | 'approvals'
  | 'activity';

interface ProjectCollaborationHubProps {
  projectId: string;
  projectTitle: string;
  accessToken: string;
  currentUserId: string;
  currentUserName: string;
  actorRole: 'creator' | 'team_member' | 'client';
  canManage: boolean;
  initialTab?: CollaborationHubTab;
  activeTabOverride?: CollaborationHubTab;
  hideSubTabs?: boolean;
  onTabChange?: (tab: CollaborationHubTab) => void;
  onProjectUpdated?: () => void;
}

export function ProjectCollaborationHub({
  projectId,
  projectTitle,
  accessToken,
  currentUserId,
  currentUserName,
  actorRole,
  canManage,
  initialTab = 'messages',
  activeTabOverride,
  hideSubTabs = false,
  onTabChange,
  onProjectUpdated,
}: ProjectCollaborationHubProps) {
  const [internalTab, setInternalTab] = useState<CollaborationHubTab>(initialTab);
  const activeTab = activeTabOverride ?? internalTab;

  const [summary, setSummary] = useState<ProjectCollaborationSummary | null>(null);
  const [deliverables, setDeliverables] = useState<CollaborationDeliverableOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Scoped realtime pulse signals so panels refresh cleanly when remote rows change
  const [messagesSignal, setMessagesSignal] = useState(0);
  const [feedbackSignal, setFeedbackSignal] = useState(0);
  const [revisionsSignal, setRevisionsSignal] = useState(0);
  const [approvalsSignal, setApprovalsSignal] = useState(0);
  const [activitySignal, setActivitySignal] = useState(0);

  const loadSummaryAndDeliverables = useCallback(async () => {
    if (!accessToken || !projectId) return;
    setErrorMsg(null);
    const [sumRes, delivRes] = await Promise.all([
      fetchCollaborationSummary(accessToken, projectId),
      fetchCollaborationDeliverables(accessToken, projectId),
    ]);
    setLoading(false);
    if (sumRes.error) {
      setErrorMsg(sumRes.error);
    } else if (sumRes.data?.summary) {
      setSummary(sumRes.data.summary);
    }
    if (delivRes.data?.deliverables) {
      setDeliverables(delivRes.data.deliverables);
    }
  }, [accessToken, projectId]);

  useEffect(() => {
    setLoading(true);
    void loadSummaryAndDeliverables();
  }, [loadSummaryAndDeliverables]);

  const handleRealtimeTableChange = useCallback(
    (table: CollaborationRealtimeTable) => {
      if (table === 'project_messages' || table === 'message_read_receipts') {
        setMessagesSignal((n) => n + 1);
      } else if (
        table === 'file_comments' ||
        table === 'image_annotations' ||
        table === 'video_comments'
      ) {
        setFeedbackSignal((n) => n + 1);
      } else if (table === 'revision_requests') {
        setRevisionsSignal((n) => n + 1);
        onProjectUpdated?.();
      } else if (table === 'approval_requests') {
        setApprovalsSignal((n) => n + 1);
        onProjectUpdated?.();
      }
      setActivitySignal((n) => n + 1);
      void loadSummaryAndDeliverables();
    },
    [loadSummaryAndDeliverables, onProjectUpdated]
  );

  const handleRealtimeResync = useCallback(() => {
    setMessagesSignal((n) => n + 1);
    setFeedbackSignal((n) => n + 1);
    setRevisionsSignal((n) => n + 1);
    setApprovalsSignal((n) => n + 1);
    setActivitySignal((n) => n + 1);
    void loadSummaryAndDeliverables();
  }, [loadSummaryAndDeliverables]);

  const { connectionState } = useProjectCollaborationRealtime({
    projectId,
    enabled: Boolean(accessToken && projectId),
    onTableChange: handleRealtimeTableChange,
    onResync: handleRealtimeResync,
  });

  const handleSelectTab = (next: CollaborationHubTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const creatorTabs: Array<{
    id: CollaborationHubTab;
    label: string;
    count?: number;
    icon: typeof MessageSquare;
  }> = [
    {
      id: 'messages',
      label: 'Messages',
      count: summary?.unreadMessages || undefined,
      icon: MessagesSquare,
    },
    {
      id: 'feedback',
      label: 'Feedback',
      count: (summary?.openComments ?? 0) + (summary?.openVideoComments ?? 0) || undefined,
      icon: MessageSquare,
    },
    {
      id: 'annotations',
      label: 'Annotations',
      count: summary?.unresolvedAnnotations || undefined,
      icon: Crosshair,
    },
    {
      id: 'revisions',
      label: 'Revision Requests',
      count: summary?.pendingRevisions || undefined,
      icon: RotateCcw,
    },
    {
      id: 'versions',
      label: 'File Versions',
      icon: GitCompare,
    },
    {
      id: 'approvals',
      label: 'Approvals',
      count: summary?.awaitingApprovals || undefined,
      icon: CheckCircle2,
    },
    {
      id: 'activity',
      label: 'Activity',
      icon: Activity,
    },
  ];

  const clientTabs: Array<{
    id: CollaborationHubTab;
    label: string;
    count?: number;
    icon: typeof MessageSquare;
  }> = [
    {
      id: 'messages',
      label: 'Project Messages',
      count: summary?.unreadMessages || undefined,
      icon: MessagesSquare,
    },
    {
      id: 'feedback',
      label: 'File Feedback',
      count:
        (summary?.openComments ?? 0) +
          (summary?.unresolvedAnnotations ?? 0) +
          (summary?.openVideoComments ?? 0) || undefined,
      icon: Crosshair,
    },
    {
      id: 'revisions',
      label: 'Revision Requests',
      count: summary?.pendingRevisions || undefined,
      icon: RotateCcw,
    },
    {
      id: 'approvals',
      label: 'Deliverable Approvals',
      count: summary?.awaitingApprovals || undefined,
      icon: CheckCircle2,
    },
    {
      id: 'activity',
      label: 'Project Activity',
      icon: Activity,
    },
  ];

  const visibleTabs = actorRole === 'client' ? clientTabs : creatorTabs;
  const openFeedbackTotal =
    (summary?.openComments ?? 0) +
    (summary?.unresolvedAnnotations ?? 0) +
    (summary?.openVideoComments ?? 0);

  return (
    <div className="space-y-6">
      {/* Compact Collaboration Telemetry Bar */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            Unread Messages
          </div>
          <div className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums mt-0.5 text-[#24262B] dark:text-[#F6F3ED]">
            {summary?.unreadMessages ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            Open Feedback
          </div>
          <div className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums mt-0.5 text-[#24262B] dark:text-[#F6F3ED]">
            {openFeedbackTotal}
          </div>
        </div>
        <div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            Revisions Remaining
          </div>
          <div className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums mt-0.5 text-[#24262B] dark:text-[#F6F3ED]">
            {summary ? `${summary.revisionsRemaining}` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            Awaiting Approval
          </div>
          <div className="text-[1.3125rem] font-semibold leading-[1.3] tabular-nums mt-0.5 text-[#24262B] dark:text-[#F6F3ED]">
            {summary?.awaitingApprovals ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
            Sync Channel
          </div>
          <div className="mt-1.5">
            <StatusIndicator
              label={
                connectionState === 'connected'
                  ? 'Live Sync'
                  : connectionState === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Standard Sync'
              }
              tone={
                connectionState === 'connected'
                  ? 'sage'
                  : connectionState === 'reconnecting'
                    ? 'clay'
                    : 'neutral'
              }
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {!hideSubTabs && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#E7E5DF] dark:border-white/10">
          {visibleTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[0.875rem] font-medium leading-[1.25] border-b-2 studio-transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#315BDB] dark:border-[#7D9CF4] text-[#315BDB] dark:text-[#B8CBFF] font-semibold'
                    : 'border-transparent text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-[#F6F3ED]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="text-[0.75rem] font-medium tabular-nums opacity-85">
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {loading && !summary ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          Connecting project collaboration workspace...
        </div>
      ) : (
        <>
          {activeTab === 'messages' && (
            <ProjectMessagesPanel
              projectId={projectId}
              projectTitle={projectTitle}
              accessToken={accessToken}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              currentUserRole={actorRole}
              participants={summary?.participants ?? []}
              connectionState={connectionState}
              realtimeSignal={messagesSignal}
              onMessagesChanged={() => {
                setActivitySignal((n) => n + 1);
                void loadSummaryAndDeliverables();
              }}
            />
          )}

          {(activeTab === 'feedback' ||
            activeTab === 'annotations' ||
            activeTab === 'versions') && (
            <FileReviewStudioPanel
              projectId={projectId}
              accessToken={accessToken}
              currentUserId={currentUserId}
              canManage={canManage}
              deliverables={deliverables}
              initialMode={
                activeTab === 'annotations'
                  ? 'annotations'
                  : activeTab === 'versions'
                    ? 'versions'
                    : 'comments'
              }
              realtimeSignal={feedbackSignal}
              onDataChanged={() => {
                setActivitySignal((n) => n + 1);
                void loadSummaryAndDeliverables();
              }}
            />
          )}

          {activeTab === 'revisions' && (
            <RevisionManagementPanel
              projectId={projectId}
              accessToken={accessToken}
              actorRole={actorRole}
              canManage={canManage}
              deliverables={deliverables}
              participants={summary?.participants ?? []}
              realtimeSignal={revisionsSignal}
              onDataChanged={() => {
                setActivitySignal((n) => n + 1);
                void loadSummaryAndDeliverables();
                onProjectUpdated?.();
              }}
            />
          )}

          {activeTab === 'approvals' && (
            <ApprovalWorkflowPanel
              projectId={projectId}
              accessToken={accessToken}
              actorRole={actorRole}
              canManage={canManage}
              deliverables={deliverables}
              realtimeSignal={approvalsSignal}
              onDataChanged={() => {
                setActivitySignal((n) => n + 1);
                void loadSummaryAndDeliverables();
                onProjectUpdated?.();
              }}
            />
          )}

          {activeTab === 'activity' && (
            <ProjectActivityTimeline
              projectId={projectId}
              accessToken={accessToken}
              actorRole={actorRole}
              realtimeSignal={activitySignal}
            />
          )}
        </>
      )}
    </div>
  );
}
