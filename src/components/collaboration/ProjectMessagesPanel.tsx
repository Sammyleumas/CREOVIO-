import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Send,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { CollaborationParticipant, ProjectMessageRecord } from '../../types/collaboration';
import type { RealtimeConnectionState } from '../../hooks/useProjectCollaborationRealtime';
import {
  fetchProjectMessages,
  getCollaborationAttachmentUrl,
  markProjectMessagesRead,
  sendProjectMessage,
  uploadCollaborationAttachment,
} from '../../lib/collaborationApi';
import { formatFileSize, formatRelativeTime } from '../workspace/helpers';

interface ProjectMessagesPanelProps {
  projectId: string;
  projectTitle: string;
  accessToken: string;
  currentUserId: string;
  currentUserName: string;
  currentUserRole: 'creator' | 'team_member' | 'client';
  participants: CollaborationParticipant[];
  connectionState: RealtimeConnectionState;
  realtimeSignal: number;
  onMessagesChanged?: () => void;
}

export function ProjectMessagesPanel({
  projectId,
  projectTitle,
  accessToken,
  currentUserId,
  currentUserName,
  currentUserRole,
  participants,
  connectionState,
  realtimeSignal,
  onMessagesChanged,
}: ProjectMessagesPanelProps) {
  const [messages, setMessages] = useState<ProjectMessageRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<{
    id: string;
    original_filename: string;
    mime_type: string;
    file_size_bytes: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrlModal, setPreviewUrlModal] = useState<{
    url: string;
    mimeType: string;
    filename: string;
  } | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const initialScrollDoneRef = useRef(false);

  const loadLatestMessages = useCallback(async () => {
    const res = await fetchProjectMessages(accessToken, projectId, { limit: 30 });
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load project messages.');
      return;
    }
    setMessages(res.data.messages);
    setHasMore(res.data.hasMore);
    setNextCursor(res.data.nextCursor);

    const unreadIds = res.data.messages
      .filter(
        (m) =>
          m.sender_id !== currentUserId &&
          !(m.read_by_user_ids ?? []).includes(currentUserId)
      )
      .map((m) => m.id);

    if (unreadIds.length > 0) {
      await markProjectMessagesRead(accessToken, projectId, unreadIds);
      onMessagesChanged?.();
    }
  }, [accessToken, projectId, currentUserId, onMessagesChanged]);

  useEffect(() => {
    initialScrollDoneRef.current = false;
    setLoading(true);
    void loadLatestMessages();
  }, [loadLatestMessages]);

  useEffect(() => {
    if (realtimeSignal > 0) {
      void loadLatestMessages();
    }
  }, [realtimeSignal, loadLatestMessages]);

  useEffect(() => {
    if (!loading && messages.length > 0) {
      feedEndRef.current?.scrollIntoView({
        behavior: initialScrollDoneRef.current ? 'smooth' : 'auto',
      });
      initialScrollDoneRef.current = true;
    }
  }, [messages.length, loading]);

  const handleLoadEarlier = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetchProjectMessages(accessToken, projectId, {
        before: nextCursor,
        limit: 30,
      });
      if (res.data) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const older = res.data!.messages.filter((m) => !existingIds.has(m.id));
          return [...older, ...prev];
        });
        setHasMore(res.data.hasMore);
        setNextCursor(res.data.nextCursor);
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleAttachmentSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploadingAttachment(true);
    try {
      const res = await uploadCollaborationAttachment(accessToken, projectId, file, 'message');
      if (res.error || !res.file) {
        setErrorMsg(res.error || 'Could not upload attachment.');
        return;
      }
      setPendingAttachment(res.file);
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const cleanText = draftText.trim();
    if ((!cleanText && !pendingAttachment) || sending) return;

    setErrorMsg(null);
    setSending(true);
    const nonce = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const optimisticId = `optimistic_${nonce}`;
    const optimisticMsg: ProjectMessageRecord = {
      id: optimisticId,
      project_id: projectId,
      workspace_id: '',
      sender_id: currentUserId,
      sender_name: currentUserName,
      sender_role: currentUserRole,
      message_content: cleanText,
      message_type: pendingAttachment
        ? pendingAttachment.mime_type.startsWith('image/')
          ? 'image'
          : pendingAttachment.mime_type === 'application/pdf'
            ? 'pdf'
            : 'file'
        : 'text',
      attachment_file_id: pendingAttachment?.id ?? null,
      attachment_filename: pendingAttachment?.original_filename ?? null,
      attachment_mime_type: pendingAttachment?.mime_type ?? null,
      attachment_size_bytes: pendingAttachment?.file_size_bytes ?? null,
      client_nonce: nonce,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      read_by_user_ids: [currentUserId],
      read_count: 0,
    };

    const attachedToSend = pendingAttachment;
    setMessages((prev) => [...prev, optimisticMsg]);
    setDraftText('');
    setPendingAttachment(null);

    try {
      const res = await sendProjectMessage(accessToken, projectId, {
        messageContent: cleanText,
        attachmentFileId: attachedToSend?.id ?? null,
        clientNonce: nonce,
      });

      if (res.error || !res.data) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setDraftText(cleanText);
        if (attachedToSend) setPendingAttachment(attachedToSend);
        setErrorMsg(res.error || 'Failed to send message.');
        return;
      }

      const realMsg = res.data.message;
      setMessages((prev) => {
        const withoutOptimistic = prev.filter((m) => m.id !== optimisticId && m.id !== realMsg.id);
        return [...withoutOptimistic, realMsg];
      });
      onMessagesChanged?.();
    } finally {
      setSending(false);
    }
  };

  const handleOpenAttachment = async (
    fileId: string,
    filename: string,
    mode: 'preview' | 'download'
  ) => {
    setErrorMsg(null);
    const res = await getCollaborationAttachmentUrl(accessToken, projectId, fileId, mode);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not access private attachment.');
      return;
    }
    if (mode === 'preview' && res.data.previewable) {
      setPreviewUrlModal({
        url: res.data.url,
        mimeType: res.data.mimeType,
        filename,
      });
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = res.data.url;
    anchor.download = res.data.originalFilename || filename;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#DCDDDA] dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <h3 className="font-display text-base font-bold truncate">
              {projectTitle} Thread
            </h3>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4F544F] dark:text-[#B8BCB8]">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionState === 'connected'
                    ? 'bg-emerald-500'
                    : connectionState === 'reconnecting'
                      ? 'bg-amber-500'
                      : 'bg-[#9CA19C]'
                }`}
              />
              <span>
                {connectionState === 'connected'
                  ? 'Live Sync'
                  : connectionState === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Standard Sync'}
              </span>
            </span>
          </div>
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1.5 flex-wrap">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>
              {participants.length > 0
                ? participants.map((p) => `${p.name} (${p.role.replace('_', ' ')})`).join(' · ')
                : 'Authorized project collaborators'}
            </span>
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="mx-5 mt-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Message Feed */}
      <div className="flex-1 min-h-[340px] max-h-[520px] overflow-y-auto px-5 py-4 space-y-4 bg-[#F7F7F4]/60 dark:bg-[#171918]/50">
        {hasMore && (
          <div className="text-center pb-2">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void handleLoadEarlier()}
              className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3.5 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
            >
              {loadingOlder ? 'Loading earlier messages...' : 'Load earlier messages'}
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-16 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
            Loading project conversation...
          </div>
        ) : messages.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <p className="font-display text-sm font-semibold">No project messages yet</p>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] max-w-sm mx-auto">
              Start the conversation with your {currentUserRole === 'client' ? 'creative studio' : 'client'} or attach reference files stored privately in your vault.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSystem =
              msg.sender_role === 'system' ||
              msg.message_type === 'system_notification' ||
              msg.message_type === 'revision_update' ||
              msg.message_type === 'approval_update';

            if (isSystem) {
              return (
                <div
                  key={msg.id}
                  className="py-2 px-4 rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white/80 dark:bg-[#1E211F]/80 text-xs text-[#4F544F] dark:text-[#DCDDDA] flex items-center justify-between gap-3"
                >
                  <span>{msg.message_content}</span>
                  <span className="font-mono text-[11px] text-[#6C706C] dark:text-[#9CA19C] shrink-0 tabular-nums">
                    {formatRelativeTime(msg.created_at)}
                  </span>
                </div>
              );
            }

            const isOwn = msg.sender_id === currentUserId;
            const isReadByCounterpart = (msg.read_count ?? 0) > 0;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-2 text-[11px] text-[#6C706C] dark:text-[#9CA19C] mb-1 px-1">
                  <span className="font-semibold text-[#171918] dark:text-[#F7F7F4]">
                    {isOwn ? 'You' : msg.sender_name}
                  </span>
                  <span>&middot;</span>
                  <span className="capitalize">{msg.sender_role.replace('_', ' ')}</span>
                  <span>&middot;</span>
                  <span className="font-mono tabular-nums">
                    {formatRelativeTime(msg.created_at)}
                  </span>
                </div>

                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm space-y-2.5 ${
                    isOwn
                      ? 'bg-[#171918] dark:bg-[#252925] text-[#F7F7F4] border border-[#171918] dark:border-white/10'
                      : 'bg-white dark:bg-[#1E211F] text-[#171918] dark:text-[#F7F7F4] border border-[#DCDDDA] dark:border-white/10'
                  }`}
                >
                  {msg.message_content && (
                    <p className="whitespace-pre-line leading-relaxed text-xs sm:text-sm">
                      {msg.message_content}
                    </p>
                  )}

                  {msg.attachment_file_id && msg.attachment_filename && (
                    <div
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-3 text-xs ${
                        isOwn
                          ? 'border-white/15 bg-white/5'
                          : 'border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {msg.message_type === 'image' ? (
                          <ImageIcon className="w-4 h-4 text-[#B7D96C] shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-[#B7D96C] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium truncate">{msg.attachment_filename}</div>
                          {typeof msg.attachment_size_bytes === 'number' && (
                            <div className="font-mono text-[10px] opacity-75 tabular-nums">
                              {formatFileSize(msg.attachment_size_bytes)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(msg.message_type === 'image' || msg.message_type === 'pdf') && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAttachment(
                                msg.attachment_file_id!,
                                msg.attachment_filename!,
                                'preview'
                              )
                            }
                            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                            title="Preview attachment"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenAttachment(
                              msg.attachment_file_id!,
                              msg.attachment_filename!,
                              'download'
                            )
                          }
                          className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                          title="Download attachment"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {isOwn && (
                    <div className="flex items-center justify-end gap-1 text-[10px] opacity-75">
                      {isReadByCounterpart ? (
                        <>
                          <CheckCheck className="w-3 h-3 text-[#B7D96C]" />
                          <span>Read</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Delivered</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-4 border-t border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] space-y-2.5"
      >
        {pendingAttachment && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#B7D96C] bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Paperclip className="w-3.5 h-3.5 text-[#567617] dark:text-[#B7D96C] shrink-0" />
              <span className="font-medium truncate">{pendingAttachment.original_filename}</span>
              <span className="font-mono text-[11px] text-[#6C706C] tabular-nums shrink-0">
                {formatFileSize(pendingAttachment.file_size_bytes)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingAttachment(null)}
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
              aria-label="Remove attachment"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2.5">
          <label
            className={`shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] cursor-pointer hover:border-[#B7D96C] transition-colors ${
              uploadingAttachment ? 'opacity-50 pointer-events-none' : ''
            }`}
            title="Attach file to private vault"
          >
            {uploadingAttachment ? (
              <Upload className="w-4 h-4 animate-pulse text-[#B7D96C]" />
            ) : (
              <Paperclip className="w-4 h-4" />
            )}
            <input
              type="file"
              onChange={handleAttachmentSelect}
              disabled={uploadingAttachment}
              className="sr-only"
              aria-label="Attach file"
            />
          </label>

          <textarea
            rows={2}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend(e as unknown as FormEvent);
              }
            }}
            placeholder="Write a project update or message (Enter to send, Shift+Enter for new line)..."
            className="flex-1 rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#171918] dark:focus:border-[#B7D96C] resize-none"
          />

          <button
            type="submit"
            disabled={sending || uploadingAttachment || (!draftText.trim() && !pendingAttachment)}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#B7D96C] px-4 py-2.5 h-10 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-40 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </form>

      {/* Signed Private Attachment Preview Modal */}
      {previewUrlModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#171918] text-[#F7F7F4] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="text-xs font-semibold truncate">{previewUrlModal.filename}</div>
              <button
                type="button"
                onClick={() => setPreviewUrlModal(null)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center max-h-[80vh] overflow-auto">
              {previewUrlModal.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewUrlModal.url}
                  title={previewUrlModal.filename}
                  className="w-full h-[70vh] rounded-lg bg-white"
                />
              ) : (
                <img
                  src={previewUrlModal.url}
                  alt={previewUrlModal.filename}
                  className="max-h-[72vh] object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
