import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';

export type RealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline';

export type CollaborationRealtimeTable =
  | 'project_messages'
  | 'message_read_receipts'
  | 'file_comments'
  | 'image_annotations'
  | 'video_comments'
  | 'revision_requests'
  | 'approval_requests';

interface UseProjectCollaborationRealtimeOptions {
  projectId: string | null;
  enabled?: boolean;
  onTableChange: (table: CollaborationRealtimeTable, eventType: string, row: Record<string, unknown>) => void;
  onResync?: () => void;
}

export function useProjectCollaborationRealtime({
  projectId,
  enabled = true,
  onTableChange,
  onResync,
}: UseProjectCollaborationRealtimeOptions) {
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>('connecting');
  const onChangeRef = useRef(onTableChange);
  const onResyncRef = useRef(onResync);
  const hasConnectedOnceRef = useRef(false);

  onChangeRef.current = onTableChange;
  onResyncRef.current = onResync;

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!enabled || !projectId || !supabase) {
      setConnectionState('offline');
      return;
    }

    hasConnectedOnceRef.current = false;
    setConnectionState('connecting');

    const channelName = `project-collab-${projectId}`;
    const channel: RealtimeChannel = supabase.channel(channelName);

    const tables: CollaborationRealtimeTable[] = [
      'project_messages',
      'message_read_receipts',
      'file_comments',
      'image_annotations',
      'video_comments',
      'revision_requests',
      'approval_requests',
    ];

    for (const table of tables) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `project_id=eq.${projectId}`,
        },
        (payload) => {
          const row = ((payload.new && Object.keys(payload.new).length > 0
            ? payload.new
            : payload.old) ?? {}) as Record<string, unknown>;
          onChangeRef.current(table, payload.eventType, row);
        }
      );
    }

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setConnectionState('connected');
        if (hasConnectedOnceRef.current) {
          onResyncRef.current?.();
        }
        hasConnectedOnceRef.current = true;
      } else if (status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
        setConnectionState('reconnecting');
      } else if (status === 'CLOSED') {
        setConnectionState('offline');
      }
    });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [projectId, enabled]);

  return { connectionState };
}
