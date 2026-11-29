import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  Check,
  Clock,
  Crosshair,
  Edit2,
  Eye,
  GitCompare,
  History,
  Layers,
  MessageSquare,
  Pin,
  Play,
  Reply,
  RotateCcw,
  Trash2,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CollaborationDeliverableOption,
  CollaborationFileVersionRecord,
  FileCommentRecord,
  ImageAnnotationRecord,
  VideoCommentRecord,
} from '../../types/collaboration';
import {
  createFileComment,
  createImageAnnotation,
  createVideoComment,
  deleteFileComment,
  fetchFileComments,
  fetchFileVersionLineage,
  fetchImageAnnotations,
  fetchVideoComments,
  formatPlaybackTimestamp,
  getCollaborationAttachmentUrl,
  replyToImageAnnotation,
  restoreFileVersionAsLatest,
  updateFileComment,
  updateImageAnnotation,
  updateVideoComment,
} from '../../lib/collaborationApi';
import { Button, NotificationBanner } from '../ui';
import { formatFileSize, formatRelativeTime } from '../workspace/helpers';

export type FileReviewSubMode = 'comments' | 'annotations' | 'video' | 'versions';

interface FileReviewStudioPanelProps {
  projectId: string;
  accessToken: string;
  currentUserId: string;
  canManage: boolean;
  deliverables: CollaborationDeliverableOption[];
  initialFileId?: string | null;
  initialMode?: FileReviewSubMode;
  realtimeSignal: number;
  onDataChanged?: () => void;
}

export function FileReviewStudioPanel({
  projectId,
  accessToken,
  currentUserId,
  canManage,
  deliverables,
  initialFileId,
  initialMode = 'comments',
  realtimeSignal,
  onDataChanged,
}: FileReviewStudioPanelProps) {
  const [selectedFileId, setSelectedFileId] = useState<string>(
    initialFileId || deliverables[0]?.id || ''
  );
  const [mode, setMode] = useState<FileReviewSubMode>(initialMode);

  // Preview URL state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewable, setPreviewable] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Comments
  const [comments, setComments] = useState<FileCommentRecord[]>([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Image Annotations
  const [annotations, setAnnotations] = useState<ImageAnnotationRecord[]>([]);
  const [annotateMode, setAnnotateMode] = useState(true);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [pendingPin, setPendingPin] = useState<{ x: number; y: number } | null>(null);
  const [pendingPinText, setPendingPinText] = useState('');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annotationReplyText, setAnnotationReplyText] = useState('');

  // Video Comments
  const [videoComments, setVideoComments] = useState<VideoCommentRecord[]>([]);
  const [currentVideoSeconds, setCurrentVideoSeconds] = useState(0);
  const [videoNoteText, setVideoNoteText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // File Versions & Comparison
  const [versions, setVersions] = useState<CollaborationFileVersionRecord[]>([]);
  const [supportsImageCompare, setSupportsImageCompare] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');
  const [compareLeftUrl, setCompareLeftUrl] = useState<string | null>(null);
  const [compareRightUrl, setCompareRightUrl] = useState<string | null>(null);
  const [compareStyle, setCompareStyle] = useState<'side_by_side' | 'slider'>('side_by_side');
  const [sliderPercent, setSliderPercent] = useState(50);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialFileId && deliverables.some((d) => d.id === initialFileId)) {
      setSelectedFileId(initialFileId);
    } else if (!selectedFileId && deliverables.length > 0) {
      setSelectedFileId(deliverables[0].id);
    }
  }, [initialFileId, deliverables, selectedFileId]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const activeFile = deliverables.find((d) => d.id === selectedFileId) ?? null;
  const activeExt = (activeFile?.file_extension || '').toLowerCase();
  const isImageFile = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(activeExt);
  const isVideoFile = ['mp4', 'webm', 'mov', 'm4v'].includes(activeExt);

  const loadFileCollaborationData = useCallback(async () => {
    if (!selectedFileId) return;
    setErrorMsg(null);
    const [commentsRes, annRes, vidRes, verRes] = await Promise.all([
      fetchFileComments(accessToken, projectId, selectedFileId, 'root'),
      fetchImageAnnotations(accessToken, projectId, selectedFileId),
      fetchVideoComments(accessToken, projectId, selectedFileId),
      fetchFileVersionLineage(accessToken, projectId, selectedFileId),
    ]);

    if (commentsRes.data) setComments(commentsRes.data.comments);
    if (annRes.data) setAnnotations(annRes.data.annotations);
    if (vidRes.data) setVideoComments(vidRes.data.comments);
    if (verRes.data) {
      setVersions(verRes.data.versions);
      setSupportsImageCompare(verRes.data.supportsImageComparison);
      if (verRes.data.versions.length >= 2) {
        setCompareRightId((prev) => prev || verRes.data!.versions[0].id);
        setCompareLeftId((prev) => prev || verRes.data!.versions[1].id);
      } else if (verRes.data.versions.length === 1) {
        setCompareRightId(verRes.data.versions[0].id);
        setCompareLeftId(verRes.data.versions[0].id);
      }
    }
  }, [accessToken, projectId, selectedFileId]);

  const loadSignedPreview = useCallback(async () => {
    if (!selectedFileId) {
      setPreviewUrl(null);
      setPreviewable(false);
      return;
    }
    setLoadingPreview(true);
    try {
      const res = await getCollaborationAttachmentUrl(
        accessToken,
        projectId,
        selectedFileId,
        'preview'
      );
      if (res.data && res.data.previewable) {
        setPreviewUrl(res.data.url);
        setPreviewable(true);
      } else {
        setPreviewUrl(null);
        setPreviewable(false);
      }
    } finally {
      setLoadingPreview(false);
    }
  }, [accessToken, projectId, selectedFileId]);

  useEffect(() => {
    void loadFileCollaborationData();
    void loadSignedPreview();
    setPendingPin(null);
    setSelectedAnnotationId(null);
  }, [loadFileCollaborationData, loadSignedPreview]);

  useEffect(() => {
    if (realtimeSignal > 0 && selectedFileId) {
      void loadFileCollaborationData();
    }
  }, [realtimeSignal, selectedFileId, loadFileCollaborationData]);

  useEffect(() => {
    if (!supportsImageCompare || !compareLeftId || !compareRightId || mode !== 'versions') {
      return;
    }
    let active = true;
    Promise.all([
      getCollaborationAttachmentUrl(accessToken, projectId, compareLeftId, 'preview'),
      getCollaborationAttachmentUrl(accessToken, projectId, compareRightId, 'preview'),
    ]).then(([leftRes, rightRes]) => {
      if (!active) return;
      setCompareLeftUrl(leftRes.data?.previewable ? leftRes.data.url : null);
      setCompareRightUrl(rightRes.data?.previewable ? rightRes.data.url : null);
    });
    return () => {
      active = false;
    };
  }, [accessToken, projectId, supportsImageCompare, compareLeftId, compareRightId, mode]);

  const handleCreateComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFileId || !newCommentText.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await createFileComment(accessToken, projectId, selectedFileId, {
        commentContent: newCommentText.trim(),
        parentCommentId: replyParentId,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setNewCommentText('');
      setReplyParentId(null);
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    if (!selectedFileId || !editingCommentText.trim()) return;
    setBusy(true);
    try {
      const res = await updateFileComment(accessToken, projectId, selectedFileId, commentId, {
        commentContent: editingCommentText.trim(),
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setEditingCommentId(null);
      setEditingCommentText('');
      await loadFileCollaborationData();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCommentStatus = async (comment: FileCommentRecord) => {
    setBusy(true);
    try {
      await updateFileComment(accessToken, projectId, selectedFileId, comment.id, {
        commentStatus: comment.comment_status === 'open' ? 'resolved' : 'open',
      });
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setBusy(true);
    try {
      const res = await deleteFileComment(accessToken, projectId, selectedFileId, commentId);
      if (res.error) setErrorMsg(res.error);
      else await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleImageCanvasClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!annotateMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setPendingPin({ x, y });
    setPendingPinText('');
  };

  const handleCreateAnnotation = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingPin || !pendingPinText.trim() || !selectedFileId || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await createImageAnnotation(accessToken, projectId, selectedFileId, {
        coordinateX: pendingPin.x,
        coordinateY: pendingPin.y,
        annotationContent: pendingPinText.trim(),
      });
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not place annotation.');
        return;
      }
      setPendingPin(null);
      setPendingPinText('');
      setSelectedAnnotationId(res.data.annotation.id);
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleAnnotationReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAnnotationId || !annotationReplyText.trim() || busy) return;
    setBusy(true);
    try {
      const res = await replyToImageAnnotation(
        accessToken,
        projectId,
        selectedFileId,
        selectedAnnotationId,
        annotationReplyText.trim()
      );
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setAnnotationReplyText('');
      await loadFileCollaborationData();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAnnotationStatus = async (ann: ImageAnnotationRecord) => {
    setBusy(true);
    try {
      await updateImageAnnotation(accessToken, projectId, selectedFileId, ann.id, {
        annotationStatus: ann.annotation_status === 'open' ? 'resolved' : 'open',
      });
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVideoComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFileId || !videoNoteText.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await createVideoComment(accessToken, projectId, selectedFileId, {
        timestampSeconds: currentVideoSeconds,
        commentContent: videoNoteText.trim(),
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setVideoNoteText('');
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleJumpToTimestamp = (seconds: number) => {
    setCurrentVideoSeconds(seconds);
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      void videoRef.current.play().catch(() => undefined);
    }
  };

  const handleRestoreVersion = async (versionFileId: string, versionNumber: number) => {
    if (!canManage || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await restoreFileVersionAsLatest(
        accessToken,
        projectId,
        selectedFileId,
        versionFileId
      );
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg(
        `Version ${versionNumber} restored as the active deliverable pointer without altering existing storage binaries.`
      );
      setSelectedFileId(versionFileId);
      await loadFileCollaborationData();
      onDataChanged?.();
    } finally {
      setBusy(false);
    }
  };

  if (deliverables.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-10 text-center space-y-2">
        <p className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
          No deliverables available for review
        </p>
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] max-w-md mx-auto">
          {canManage
            ? 'Upload original deliverables in the Deliverables & Vault Files tab to start collecting comments, pinned image annotations, and video timestamp notes.'
            : 'Once the studio shares deliverable files with your portal, you can leave comments, pinned image feedback, and timestamp notes here.'}
        </p>
      </div>
    );
  }

  const topLevelComments = comments.filter((c) => !c.parent_comment_id);
  const selectedAnnotation = annotations.find((a) => a.id === selectedAnnotationId) ?? null;

  return (
    <div className="space-y-5">
      {/* Deliverable Selector & Mode Switcher */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1 min-w-[220px] max-w-md space-y-1">
          <label
            htmlFor="review-deliverable-select"
            className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]"
          >
            Selected Deliverable
          </label>
          <select
            id="review-deliverable-select"
            value={selectedFileId}
            onChange={(e) => setSelectedFileId(e.target.value)}
            className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] tabular-nums focus:outline-none focus:border-[#315BDB]"
          >
            {deliverables.map((d) => (
              <option key={d.id} value={d.id}>
                {d.display_name} (v{d.version_number} &middot; {formatFileSize(d.file_size_bytes)})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'comments', label: `Comments (${comments.length})`, icon: MessageSquare },
            { id: 'annotations', label: `Image Pins (${annotations.length})`, icon: Crosshair },
            { id: 'video', label: `Video Notes (${videoComments.length})`, icon: Video },
            { id: 'versions', label: `Versions (${versions.length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id as FileReviewSubMode)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] tabular-nums whitespace-nowrap studio-transition ${
                  active
                    ? 'bg-[#315BDB] text-white'
                    : 'border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-[#24262B]/5 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* MODE 1: FILE COMMENTS + PREVIEW */}
      {mode === 'comments' && activeFile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#16181C] text-[#F6F3ED] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-[0.8125rem] leading-[1.5]">
              <span className="font-semibold truncate">{activeFile.display_name}</span>
              <span className="text-[0.75rem] font-medium text-[#7D9CF4] shrink-0 tabular-nums">
                Version {activeFile.version_number}
              </span>
            </div>
            <div className="flex-1 min-h-[280px] flex items-center justify-center p-4">
              {loadingPreview ? (
                <span className="text-[0.8125rem] text-[#9397A1]">Loading signed preview...</span>
              ) : previewable && previewUrl ? (
                isImageFile ? (
                  <img
                    src={previewUrl}
                    alt={activeFile.display_name}
                    referrerPolicy="no-referrer"
                    className="max-h-[420px] object-contain rounded"
                  />
                ) : isVideoFile ? (
                  <video src={previewUrl} controls className="w-full max-h-[420px] rounded" />
                ) : activeExt === 'pdf' ? (
                  <iframe
                    src={previewUrl}
                    title={activeFile.display_name}
                    className="w-full h-[400px] rounded bg-white"
                  />
                ) : (
                  <span className="text-[0.8125rem] text-[#9397A1]">Preview ready.</span>
                )
              ) : (
                <div className="text-center space-y-2 max-w-xs">
                  <Eye className="w-6 h-6 text-[#9397A1] mx-auto" />
                  <p className="text-[0.8125rem] leading-[1.5] text-[#C5C8CE] tabular-nums">
                    Inline preview unavailable for .{activeExt.toUpperCase()} master format. Comments still attach directly to Version {activeFile.version_number}.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
              <h4 className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
                Threaded Deliverable Feedback ({comments.length})
              </h4>

              {topLevelComments.length === 0 ? (
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                  No file comments yet. Leave feedback tied directly to {activeFile.display_name} (v{activeFile.version_number}).
                </p>
              ) : (
                <div className="space-y-3">
                  {topLevelComments.map((comment) => {
                    const replies = comments.filter((c) => c.parent_comment_id === comment.id);
                    const isOwn = comment.author_id === currentUserId;
                    const isVersionMismatch =
                      comment.version_number !== activeFile.version_number;

                    return (
                      <div
                        key={comment.id}
                        className={`rounded-xl border p-3.5 space-y-2 ${
                          comment.comment_status === 'resolved'
                            ? 'border-[#E7E5DF]/70 dark:border-white/5 bg-[#F6F3ED]/60 dark:bg-[#16181C]/50 opacity-75'
                            : 'border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[0.8125rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                              {comment.author_name}
                            </span>
                            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF] tabular-nums">
                              v{comment.version_number}
                            </span>
                            {isVersionMismatch && (
                              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#9A4229] dark:text-[#F5B5A2]">
                                (Earlier version)
                              </span>
                            )}
                            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              {formatRelativeTime(comment.created_at)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {(isOwn || canManage) && (
                              <button
                                type="button"
                                onClick={() => void handleToggleCommentStatus(comment)}
                                className="text-[0.75rem] font-semibold hover:underline text-[#315BDB] dark:text-[#B8CBFF]"
                              >
                                {comment.comment_status === 'resolved' ? 'Reopen' : 'Resolve'}
                              </button>
                            )}
                            {isOwn && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(comment.id);
                                    setEditingCommentText(comment.comment_content);
                                  }}
                                  className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                                  aria-label="Edit comment"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(comment.id)}
                                  className="p-1 rounded text-red-600 dark:text-red-300 hover:bg-red-500/10"
                                  aria-label="Delete comment"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {editingCommentId === comment.id ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={editingCommentText}
                              onChange={(e) => setEditingCommentText(e.target.value)}
                              className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-2 text-[0.9375rem] font-normal leading-[1.5]"
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => void handleSaveCommentEdit(comment.id)}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingCommentId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#24262B] dark:text-[#F6F3ED] whitespace-pre-line">
                            {comment.comment_content}
                          </p>
                        )}

                        <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35]">
                          <span className="capitalize text-[#5B5F68] dark:text-[#9397A1]">
                            Status: {comment.comment_status}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyParentId(comment.id)}
                            className="inline-flex items-center gap-1 font-semibold hover:underline text-[#315BDB] dark:text-[#B8CBFF]"
                          >
                            <Reply className="w-3 h-3" />
                            <span>Reply</span>
                          </button>
                        </div>

                        {replies.length > 0 && (
                          <div className="mt-2 pt-2.5 border-t border-[#E7E5DF] dark:border-white/10 space-y-2">
                            {replies.map((rep) => (
                              <div key={rep.id} className="space-y-0.5 pl-2">
                                <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                                  <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                                    {rep.author_name}
                                  </span>
                                  <span className="tabular-nums">
                                    {formatRelativeTime(rep.created_at)}
                                  </span>
                                </div>
                                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                                  {rep.comment_content}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <form
              onSubmit={handleCreateComment}
              className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 space-y-2"
            >
              {replyParentId && (
                <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF]">
                  <span>Replying to thread comment</span>
                  <button
                    type="button"
                    onClick={() => setReplyParentId(null)}
                    className="underline"
                  >
                    Cancel reply
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder={`Comment on ${activeFile.display_name} (v${activeFile.version_number})...`}
                  className="flex-1 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={busy || !newCommentText.trim()}
                >
                  Post
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODE 2: INTERACTIVE IMAGE ANNOTATIONS */}
      {mode === 'annotations' && activeFile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#16181C] text-[#F6F3ED] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAnnotateMode((p) => !p)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap studio-transition ${
                    annotateMode
                      ? 'bg-[#315BDB] text-white'
                      : 'border border-white/20 text-[#F6F3ED]'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{annotateMode ? 'Pin Mode Active (Tap image)' : 'Enable Pin Mode'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[0.75rem] font-medium">
                <button
                  type="button"
                  onClick={() => setZoom((z) => (z === 2 ? 1.5 : 1))}
                  className="p-1.5 rounded border border-white/15 hover:bg-white/10"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 tabular-nums">{zoom}x</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => (z === 1 ? 1.5 : 2))}
                  className="p-1.5 rounded border border-white/15 hover:bg-white/10"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[340px]">
              {!isImageFile ? (
                <div className="text-center space-y-2 text-[0.8125rem] leading-[1.5] text-[#C5C8CE] max-w-sm">
                  <Crosshair className="w-6 h-6 mx-auto text-[#9397A1]" />
                  <p>
                    Interactive coordinate pins require an image deliverable (JPG, PNG, WebP). Select an image deliverable above or switch to Comments / Video Notes.
                  </p>
                </div>
              ) : loadingPreview ? (
                <span className="text-[0.8125rem] text-[#9397A1]">
                  Loading signed image canvas...
                </span>
              ) : previewUrl ? (
                <div
                  className={`relative inline-block select-none ${
                    annotateMode ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                  style={{
                    width: `${zoom * 100}%`,
                    maxWidth: zoom === 1 ? '100%' : 'none',
                  }}
                  onClick={handleImageCanvasClick}
                >
                  <img
                    src={previewUrl}
                    alt={activeFile.display_name}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-auto block rounded"
                  />

                  {annotations.map((ann) => {
                    const isSelected = selectedAnnotationId === ann.id;
                    const isStaleVersion = ann.version_number !== activeFile.version_number;
                    return (
                      <button
                        key={ann.id}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedAnnotationId(ann.id);
                        }}
                        style={{
                          left: `${ann.coordinate_x * 100}%`,
                          top: `${ann.coordinate_y * 100}%`,
                        }}
                        title={`#${ann.marker_number} (v${ann.version_number}): ${ann.annotation_content}`}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-[0.75rem] font-semibold tabular-nums flex items-center justify-center border-2 shadow-lg transition-transform ${
                          ann.annotation_status === 'resolved'
                            ? 'bg-[#657F70] text-white border-white opacity-80'
                            : isStaleVersion
                              ? 'bg-[#D77B60] text-white border-[#16181C]'
                              : 'bg-[#315BDB] text-white border-white'
                        } ${isSelected ? 'scale-125 ring-4 ring-white/40 z-20' : 'z-10'}`}
                      >
                        {ann.marker_number}
                      </button>
                    );
                  })}

                  {pendingPin && (
                    <div
                      style={{
                        left: `${pendingPin.x * 100}%`,
                        top: `${pendingPin.y * 100}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white text-[#24262B] border-2 border-[#315BDB] ring-4 ring-[#315BDB]/30 text-[0.75rem] font-semibold flex items-center justify-center z-20"
                    >
                      +
                    </div>
                  )}
                </div>
              ) : (
                <span className="text-[0.8125rem] text-[#9397A1]">
                  Signed image preview unavailable.
                </span>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4 max-h-[540px] overflow-y-auto">
            <h4 className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
              Visual Annotations ({annotations.length})
            </h4>

            {pendingPin && (
              <form
                onSubmit={handleCreateAnnotation}
                className="rounded-xl border border-[#315BDB]/50 bg-[#F6F3ED] dark:bg-[#16181C] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                  <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                    New Pin at ({(pendingPin.x * 100).toFixed(1)}%, {(pendingPin.y * 100).toFixed(1)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingPin(null)}
                    className="text-[0.75rem] font-semibold underline"
                  >
                    Cancel
                  </button>
                </div>
                <textarea
                  rows={2}
                  required
                  value={pendingPinText}
                  onChange={(e) => setPendingPinText(e.target.value)}
                  placeholder="Describe the change or feedback at this coordinate..."
                  className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:outline-none focus:border-[#315BDB]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy || !pendingPinText.trim()}
                >
                  Save Annotation Pin
                </Button>
              </form>
            )}

            {annotations.length === 0 ? (
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                Tap or click anywhere on the image canvas while Pin Mode is active to attach visual feedback at an exact normalized coordinate.
              </p>
            ) : (
              <div className="space-y-3">
                {annotations.map((ann) => {
                  const isSelected = selectedAnnotation?.id === ann.id;
                  const isEarlier = ann.version_number !== activeFile.version_number;
                  return (
                    <div
                      key={ann.id}
                      onClick={() => setSelectedAnnotationId(ann.id)}
                      className={`rounded-xl border p-3.5 space-y-2 cursor-pointer studio-transition ${
                        isSelected
                          ? 'border-[#315BDB] bg-[#DCE5F8]/30 dark:bg-[#315BDB]/15'
                          : 'border-[#E7E5DF] dark:border-white/10 hover:border-[#315BDB]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#B8CBFF] tabular-nums">
                            #{ann.marker_number}
                          </span>
                          <span className="text-[0.8125rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                            {ann.author_name}
                          </span>
                          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                            v{ann.version_number}
                          </span>
                          {isEarlier && (
                            <span className="text-[0.75rem] font-medium leading-[1.35] text-[#9A4229] dark:text-[#F5B5A2]">
                              (Earlier version pin)
                            </span>
                          )}
                        </div>
                        {(ann.author_id === currentUserId || canManage) && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              void handleToggleAnnotationStatus(ann);
                            }}
                            className="text-[0.75rem] font-semibold hover:underline text-[#315BDB] dark:text-[#B8CBFF]"
                          >
                            {ann.annotation_status === 'resolved' ? 'Reopen' : 'Resolve'}
                          </button>
                        )}
                      </div>

                      <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#24262B] dark:text-[#F6F3ED]">
                        {ann.annotation_content}
                      </p>
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        Coord: ({ann.coordinate_x.toFixed(3)}, {ann.coordinate_y.toFixed(3)}) &middot;{' '}
                        {ann.annotation_status}
                      </div>

                      {(ann.replies?.length ?? 0) > 0 && (
                        <div className="pt-2 border-t border-[#E7E5DF] dark:border-white/10 space-y-1.5">
                          {ann.replies!.map((rep) => (
                            <div key={rep.id} className="text-[0.8125rem] leading-[1.5] pl-2">
                              <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                                {rep.author_name}:{' '}
                              </span>
                              <span className="text-[#5B5F68] dark:text-[#C5C8CE]">
                                {rep.reply_content}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isSelected && (
                        <form
                          onSubmit={handleAnnotationReply}
                          onClick={(ev) => ev.stopPropagation()}
                          className="flex gap-2 pt-1.5"
                        >
                          <input
                            type="text"
                            value={annotationReplyText}
                            onChange={(e) => setAnnotationReplyText(e.target.value)}
                            placeholder="Reply to this pin..."
                            className="flex-1 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-1.5 text-[0.9375rem] font-normal leading-[1.5]"
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={busy || !annotationReplyText.trim()}
                          >
                            Reply
                          </Button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: VIDEO TIMESTAMP FEEDBACK */}
      {mode === 'video' && activeFile && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#16181C] text-[#F6F3ED] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-[0.8125rem] leading-[1.5]">
              <span className="font-semibold truncate">{activeFile.display_name}</span>
              <span className="text-[0.75rem] font-medium text-[#7D9CF4] tabular-nums">
                Playhead: {formatPlaybackTimestamp(currentVideoSeconds)}
              </span>
            </div>

            <div className="p-4 flex-1 flex items-center justify-center min-h-[300px]">
              {!isVideoFile ? (
                <div className="text-center space-y-2 text-[0.8125rem] leading-[1.5] text-[#C5C8CE] max-w-sm">
                  <Video className="w-6 h-6 mx-auto text-[#9397A1]" />
                  <p>
                    Select a browser-playable video deliverable (MP4, WebM, MOV, M4V) to capture exact playback timestamps.
                  </p>
                </div>
              ) : loadingPreview ? (
                <span className="text-[0.8125rem] text-[#9397A1]">
                  Loading signed video stream...
                </span>
              ) : previewUrl ? (
                <video
                  ref={videoRef}
                  src={previewUrl}
                  controls
                  onTimeUpdate={(e) => setCurrentVideoSeconds(e.currentTarget.currentTime)}
                  className="w-full max-h-[420px] rounded bg-black"
                />
              ) : (
                <span className="text-[0.8125rem] text-[#9397A1]">
                  Signed video preview unavailable.
                </span>
              )}
            </div>

            {isVideoFile && (
              <form
                onSubmit={handleCreateVideoComment}
                className="p-4 border-t border-white/10 bg-[#1E2025] flex flex-col sm:flex-row gap-2.5"
              >
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#16181C] border border-white/15 px-3 py-2 text-[0.75rem] font-medium leading-[1.35] text-[#7D9CF4] shrink-0 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>At {formatPlaybackTimestamp(currentVideoSeconds)}</span>
                </div>
                <input
                  type="text"
                  value={videoNoteText}
                  onChange={(e) => setVideoNoteText(e.target.value)}
                  placeholder="Describe edit or sound cue at this exact timestamp..."
                  className="flex-1 rounded-lg border border-white/15 bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#F6F3ED] focus:outline-none focus:border-[#315BDB]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={busy || !videoNoteText.trim()}
                >
                  Save Note
                </Button>
              </form>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4 max-h-[540px] overflow-y-auto">
            <h4 className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
              Timestamped Feedback ({videoComments.length})
            </h4>

            {videoComments.length === 0 ? (
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                Play or scrub the video player and enter a note to pin feedback at that exact second.
              </p>
            ) : (
              <div className="space-y-2.5">
                {videoComments.map((vc) => (
                  <div
                    key={vc.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      vc.comment_status === 'resolved'
                        ? 'border-[#E7E5DF]/60 dark:border-white/5 opacity-70'
                        : 'border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleJumpToTimestamp(vc.timestamp_seconds)}
                        className="inline-flex items-center gap-1.5 rounded bg-[#315BDB] text-white px-2.5 py-1 text-[0.75rem] font-semibold leading-[1.2] tabular-nums hover:bg-[#274BB8] studio-transition"
                      >
                        <Play className="w-3 h-3" />
                        <span>{formatPlaybackTimestamp(vc.timestamp_seconds)}</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                          v{vc.version_number}
                        </span>
                        {(vc.author_id === currentUserId || canManage) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateVideoComment(
                                accessToken,
                                projectId,
                                selectedFileId,
                                vc.id,
                                {
                                  commentStatus:
                                    vc.comment_status === 'open' ? 'resolved' : 'open',
                                }
                              );
                              await loadFileCollaborationData();
                              onDataChanged?.();
                            }}
                            className="text-[0.75rem] font-semibold hover:underline text-[#315BDB] dark:text-[#B8CBFF]"
                          >
                            {vc.comment_status === 'resolved' ? 'Reopen' : 'Resolve'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-[0.8125rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                      {vc.author_name}
                    </div>
                    <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                      {vc.comment_content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 4: FILE VERSIONS & VISUAL COMPARISON */}
      {mode === 'versions' && activeFile && (
        <div className="space-y-6">
          {/* Version History Table */}
          <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7E5DF] dark:border-white/10 flex items-center justify-between gap-4">
              <div>
                <h4 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
                  <Layers className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <span>Immutable Version History &mdash; {activeFile.display_name}</span>
                </h4>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  Every uploaded version preserves its own SHA-256 original binary in private vault storage. Restoring switches the active deliverable pointer without overwriting prior versions.
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[0.8125rem] leading-[1.5]"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[0.9375rem] font-semibold leading-[1.4] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
                        Version {ver.version_number}
                      </span>
                      {ver.is_latest_version && (
                        <span className="inline-flex items-center gap-1 text-[0.75rem] font-medium leading-[1.35] text-[#345040] dark:text-[#CBE0D3]">
                          <Check className="w-3.5 h-3.5" />
                          Active Latest
                        </span>
                      )}
                      <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        &middot; Uploaded by {ver.uploader_name} &middot;{' '}
                        {formatRelativeTime(ver.created_at)}
                      </span>
                    </div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] truncate tabular-nums">
                      {ver.original_filename} &middot; {formatFileSize(ver.file_size_bytes)} &middot;
                      SHA-256:{' '}
                      <code className="font-mono">{ver.sha256_checksum.slice(0, 16)}...</code>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedFileId(ver.id)}
                    >
                      Inspect Feedback
                    </Button>
                    {canManage && !ver.is_latest_version && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleRestoreVersion(ver.id, ver.version_number)}
                        icon={<RotateCcw className="w-3.5 h-3.5" />}
                      >
                        Restore as Active
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Version Comparison Studio */}
          {versions.length >= 2 && (
            <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <GitCompare className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <h4 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                    Version Comparison
                  </h4>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={compareLeftId}
                    onChange={(e) => setCompareLeftId(e.target.value)}
                    aria-label="Baseline version"
                    className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.875rem] font-medium leading-[1.25] tabular-nums"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Before: Version {v.version_number}
                      </option>
                    ))}
                  </select>

                  <select
                    value={compareRightId}
                    onChange={(e) => setCompareRightId(e.target.value)}
                    aria-label="Target version"
                    className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-2.5 py-1.5 text-[0.875rem] font-medium leading-[1.25] tabular-nums"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        After: Version {v.version_number}
                      </option>
                    ))}
                  </select>

                  {supportsImageCompare && (
                    <div className="inline-flex rounded-lg border border-[#E7E5DF] dark:border-white/15 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setCompareStyle('side_by_side')}
                        className={`px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap ${
                          compareStyle === 'side_by_side'
                            ? 'bg-[#315BDB] text-white'
                            : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                        }`}
                      >
                        Side-by-Side
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareStyle('slider')}
                        className={`px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap ${
                          compareStyle === 'slider'
                            ? 'bg-[#315BDB] text-white'
                            : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                        }`}
                      >
                        Before / After Slider
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {supportsImageCompare && compareLeftUrl && compareRightUrl ? (
                compareStyle === 'side_by_side' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#16181C] p-3 space-y-2">
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#C5C8CE] tabular-nums">
                        Before (v{versions.find((v) => v.id === compareLeftId)?.version_number})
                      </div>
                      <img
                        src={compareLeftUrl}
                        alt="Before version"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[360px] object-contain rounded"
                      />
                    </div>
                    <div className="rounded-xl border border-[#315BDB] bg-[#16181C] p-3 space-y-2">
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#B8CBFF] tabular-nums">
                        After (v{versions.find((v) => v.id === compareRightId)?.version_number})
                      </div>
                      <img
                        src={compareRightUrl}
                        alt="After version"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[360px] object-contain rounded"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="relative w-full max-w-3xl mx-auto rounded-xl overflow-hidden bg-[#16181C] border border-[#E7E5DF] dark:border-white/15">
                      <img
                        src={compareRightUrl}
                        alt="After version"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[440px] object-contain block"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - sliderPercent}% 0 0)` }}
                      >
                        <img
                          src={compareLeftUrl}
                          alt="Before version"
                          referrerPolicy="no-referrer"
                          className="w-full h-full max-h-[440px] object-contain block"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#315BDB] pointer-events-none"
                        style={{ left: `${sliderPercent}%` }}
                      />
                    </div>
                    <div className="max-w-md mx-auto flex items-center gap-3 text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                      <span>Before</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={sliderPercent}
                        onChange={(e) => setSliderPercent(Number(e.target.value))}
                        aria-label="Before after slider split"
                        className="flex-1 accent-[#315BDB]"
                      />
                      <span>After ({sliderPercent}%)</span>
                    </div>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[0.8125rem] leading-[1.5]">
                  {[compareLeftId, compareRightId].map((cid, idx) => {
                    const v = versions.find((item) => item.id === cid);
                    if (!v) return null;
                    return (
                      <div
                        key={`${cid}-${idx}`}
                        className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-1.5"
                      >
                        <div className="text-[1rem] font-semibold leading-[1.35] tabular-nums text-[#24262B] dark:text-[#F6F3ED]">
                          {idx === 0 ? 'Baseline' : 'Comparison'}: Version {v.version_number}
                        </div>
                        <div>Filename: {v.original_filename}</div>
                        <div className="tabular-nums">
                          Size: {formatFileSize(v.file_size_bytes)}
                        </div>
                        <div className="text-[0.75rem] font-medium leading-[1.35] break-all text-[#5B5F68] dark:text-[#9397A1]">
                          SHA-256: <code className="font-mono">{v.sha256_checksum}</code>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
