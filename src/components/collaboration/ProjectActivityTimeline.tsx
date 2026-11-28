import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  MessageSquare,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { CollaborationActivityRecord } from '../../types/collaboration';
import { fetchProjectActivityTimeline } from '../../lib/collaborationApi';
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
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-base font-bold">Chronological Project Timeline</h3>
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                      : 'border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] text-[#4F544F] dark:text-[#DCDDDA] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadTimeline(true)}
            aria-label="Refresh project timeline"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
          Loading project timeline...
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center space-y-2">
          <p className="font-display text-sm font-bold">No activity events match this filter</p>
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
            Messages, file feedback, annotations, revisions, and approval decisions appear here in real time.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] divide-y divide-[#DCDDDA] dark:divide-white/10">
          {events.map((event) => {
            const Icon = getActivityIcon(event.action_type);
            const categoryLabel = getActivityCategoryLabel(event.action_type);
            return (
              <div
                key={event.id}
                className="p-4 sm:px-6 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                      <span className="font-mono font-semibold text-[#171918] dark:text-[#B7D96C]">
                        {categoryLabel}
                      </span>
                      <span>&middot;</span>
                      <span className="font-medium text-[#4F544F] dark:text-[#DCDDDA]">
                        {event.actor_name}
                      </span>
                      {!event.is_client_visible && actorRole !== 'client' && (
                        <>
                          <span>&middot;</span>
                          <span className="font-mono text-[10px]">Workspace Internal</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-[#171918] dark:text-[#F7F7F4] leading-snug">
                      {event.summary}
                    </p>
                  </div>
                </div>

                <time
                  dateTime={event.created_at}
                  title={new Date(event.created_at).toLocaleString()}
                  className="text-[11px] font-mono tabular-nums text-[#6C706C] dark:text-[#9CA19C] shrink-0 whitespace-nowrap"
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
