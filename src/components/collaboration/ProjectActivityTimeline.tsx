import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FileText,
  History,
  MessageSquare,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { CollaborationActivityRecord } from '../../types/collaboration';
import { fetchProjectActivityTimeline } from '../../lib/collaborationApi';
import { Button, NotificationBanner } from '../ui';
import { formatRelativeTime } from '../workspace/helpers';

export type ActivityCategoryFilter =
  | 'all'
  | 'messages'
  | 'feedback'
  | 'revisions'
  | 'approvals'
  | 'files';

interface ProjectActivityTimelineProps {
  projectId: string;
  accessToken: string;
  actorRole: 'creator' | 'team_member' | 'client';
  realtimeSignal: number;
}

const CATEGORIES: Array<{ id: ActivityCategoryFilter; label: string }> = [
  { id: 'all', label: 'All Activity' },
  { id: 'messages', label: 'Messages' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'revisions', label: 'Revisions' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'files', label: 'Files & Versions' },
];

function getActivityIcon(actionType: string) {
  if (actionType.includes('message')) return MessageSquare;
  if (actionType.includes('revision')) return RotateCcw;
  if (actionType.includes('approv') || actionType.includes('changes_requested')) {
    return CheckCircle2;
  }
  if (actionType.includes('version')) return History;
  if (
    actionType.includes('comment') ||
    actionType.includes('annotation') ||
    actionType.includes('video')
  ) {
    return Activity;
  }
  return FileText;
}

function getActivityCategoryLabel(actionType: string): string {
  if (actionType.includes('message')) return 'Message';
  if (actionType.includes('revision')) return 'Revision';
  if (actionType.includes('approv') || actionType.includes('changes_requested')) return 'Approval';
  if (
    actionType.includes('comment') ||
    actionType.includes('annotation') ||
    actionType.includes('video')
  ) {
    return 'Feedback';
  }
  if (actionType.includes('version')) return 'Version';
  return 'File';
}

export function ProjectActivityTimeline({
  projectId,
  accessToken,
  actorRole,
  realtimeSignal,
}: ProjectActivityTimelineProps) {
  const [category, setCategory] = useState<ActivityCategoryFilter>('all');
  const [events, setEvents] = useState<CollaborationActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTimeline = useCallback(
    async (silent = false) => {
      if (!accessToken || !projectId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchProjectActivityTimeline(accessToken, projectId, category);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setEvents(res.data?.activity ?? []);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [accessToken, projectId, category]
  );

  useEffect(() => {
    void loadTimeline(false);
  }, [loadTimeline]);

  useEffect(() => {
    if (realtimeSignal > 0) {
      void loadTimeline(true);
    }
  }, [realtimeSignal, loadTimeline]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            Chronological Project Timeline
          </h3>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
            {actorRole === 'client'
              ? 'Live feed of shared deliverables, messages, feedback threads, revisions, and approval milestones.'
              : 'Complete real-time audit trail of messages, file feedback, annotations, revisions, approvals, and version changes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`rounded-lg px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap studio-transition ${
                    active
                      ? 'bg-[#315BDB] text-white'
                      : 'border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-[#24262B]/5 dark:hover:bg-white/5'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void loadTimeline(true)}
            aria-label="Refresh project timeline"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center text-[0.8125rem] leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          Loading project timeline...
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-10 text-center space-y-2">
          <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            No activity events match this filter
          </p>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
            Messages, file feedback, annotations, revisions, and approval decisions appear here in real time.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] divide-y divide-[#E7E5DF] dark:divide-white/10">
          {events.map((event) => {
            const Icon = getActivityIcon(event.action_type);
            const categoryLabel = getActivityCategoryLabel(event.action_type);
            return (
              <div
                key={event.id}
                className="p-4 sm:px-6 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      <span className="font-semibold text-[#315BDB] dark:text-[#B8CBFF]">
                        {categoryLabel}
                      </span>
                      <span>&middot;</span>
                      <span className="font-medium text-[#24262B] dark:text-[#C5C8CE]">
                        {event.actor_name}
                      </span>
                      {!event.is_client_visible && actorRole !== 'client' && (
                        <>
                          <span>&middot;</span>
                          <span>Workspace Internal</span>
                        </>
                      )}
                    </div>
                    <p className="text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED]">
                      {event.summary}
                    </p>
                  </div>
                </div>

                <time
                  dateTime={event.created_at}
                  title={new Date(event.created_at).toLocaleString()}
                  className="text-[0.75rem] font-medium leading-[1.35] tabular-nums text-[#5B5F68] dark:text-[#9397A1] shrink-0 whitespace-nowrap"
                >
                  {formatRelativeTime(event.created_at)}
                </time>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
