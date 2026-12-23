import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Heart,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import type { CreatorProofingSummary } from '../../types/proofing';
import {
  downloadCreatorProofingZip,
  downloadProofingCsv,
  fetchCreatorProofingSummary,
  reopenClientSelectionSession,
  updateCreatorProofingSettings,
} from '../../lib/proofingApi';
import { NotificationBanner } from '../ui';
import { formatRelativeTime } from './helpers';

interface ProjectProofingPanelProps {
  projectId: string;
  projectTitle: string;
  accessToken: string;
}

export function ProjectProofingPanel({
  projectId,
  projectTitle,
  accessToken,
}: ProjectProofingPanelProps) {
  const [summary, setSummary] = useState<CreatorProofingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'comma' | 'lines' | null>(null);

  // Settings form state
  const [selectionEnabled, setSelectionEnabled] = useState(true);
  const [allowNotes, setAllowNotes] = useState(true);
  const [maxSelectsInput, setMaxSelectsInput] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchCreatorProofingSummary(accessToken, projectId);
    setLoading(false);
    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Could not load client selections.');
      return;
    }
    setSummary(res.data);
    setSelectionEnabled(res.data.settings.selectionEnabled);
    setAllowNotes(res.data.settings.allowNotes);
    setMaxSelectsInput(
      res.data.settings.maxSelects !== null ? String(res.data.settings.maxSelects) : ''
    );
  }, [accessToken, projectId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    let maxSelects: number | null = null;
    if (maxSelectsInput.trim()) {
      const parsed = Number(maxSelectsInput.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) {
        setErrorMsg('Selection limit must be a whole number between 1 and 10,000.');
        return;
      }
      maxSelects = parsed;
    }

    setBusy(true);
    const res = await updateCreatorProofingSettings(accessToken, projectId, {
      selectionEnabled,
      maxSelects,
      allowNotes,
    });
    setBusy(false);

    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Could not save proofing settings.');
      return;
    }
    setInfoMsg('Proofing settings saved.');
    await loadSummary();
  };

  const handleReopenSession = async (sessionId: string) => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await reopenClientSelectionSession(accessToken, projectId, sessionId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not reopen selection session.');
      return;
    }
    setInfoMsg('Selection reopened so the client can update their favorites.');
    await loadSummary();
  };

  const handleCopyFilenames = async (mode: 'comma' | 'lines') => {
    if (!summary || summary.selectedFiles.length === 0) return;
    const names = summary.selectedFiles.map((f) => f.filename);
    const text = mode === 'comma' ? names.join(', ') : names.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(mode);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Clipboard access was denied. Try exporting CSV instead.');
    }
  };

  const handleExportCsv = () => {
    if (!summary || summary.selectedFiles.length === 0) return;
    const rows = summary.selectedFiles.flatMap((file) =>
      file.sessions.map((s) => ({
        filename: file.filename,
        clientLabel:
          s.clientLabel || (s.shareSource === 'guest_token' ? 'Guest Link' : 'Public Link'),
        status: s.status === 'submitted' ? 'Submitted' : 'In Progress',
        shareSource: s.shareSource === 'guest_token' ? 'Guest Link' : 'Share Link',
        note: s.note || '',
        selectedAt: s.selectedAt,
      }))
    );
    downloadProofingCsv(projectTitle, rows);
  };

  const handleDownloadZip = async (sessionId?: string) => {
    setZipBusy(true);
    setErrorMsg(null);
    const res = await downloadCreatorProofingZip(
      accessToken,
      projectId,
      sessionId ? { sessionId } : undefined
    );
    setZipBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not download selected files ZIP.');
    }
  };

  return (
    <section
      aria-label="Client Favorites and Proofing"
      className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-[1.0625rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2">
            <Heart className="w-4 h-4 text-[#C94A5A]" />
            <span>Client Favorites &amp; Proofing Selects</span>
          </h2>
          {summary && !summary.migrationRequired && (
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
              {summary.totalSelectedCount} file{summary.totalSelectedCount === 1 ? '' : 's'} shortlisted
              <span aria-hidden="true"> &middot; </span>
              {summary.submittedSessionCount} submitted
              {summary.settings.maxSelects !== null && (
                <>
                  <span aria-hidden="true"> &middot; </span>
                  Limit {summary.settings.maxSelects}
                </>
              )}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadSummary()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5 self-start sm:self-auto studio-transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {summary?.migrationRequired && (
        <NotificationBanner
          tone="info"
          message="Run database migration 0013_client_proofing_selects.sql in Supabase to enable client favorites and proofing selects."
        />
      )}

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {!summary?.migrationRequired && (
        <>
          {/* Settings form */}
          <form
            onSubmit={handleSaveSettings}
            className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end border-y border-[#E7E5DF]/80 dark:border-white/10 py-4"
          >
            <label className="md:col-span-4 flex items-center gap-2.5 min-h-[40px] cursor-pointer text-[0.875rem] font-medium text-[#24262B] dark:text-[#F6F3ED]">
              <input
                type="checkbox"
                checked={selectionEnabled}
                onChange={(e) => setSelectionEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#315BDB]"
              />
              <span>Allow client favorites &amp; submit</span>
            </label>

            <label className="md:col-span-3 flex items-center gap-2.5 min-h-[40px] cursor-pointer text-[0.875rem] font-medium text-[#24262B] dark:text-[#F6F3ED]">
              <input
                type="checkbox"
                checked={allowNotes}
                onChange={(e) => setAllowNotes(e.target.checked)}
                className="w-4 h-4 rounded accent-[#315BDB]"
              />
              <span>Allow short notes</span>
            </label>

            <div className="md:col-span-3 space-y-1">
              <label
                htmlFor="proofing-max-selects"
                className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]"
              >
                Max selects (optional)
              </label>
              <input
                id="proofing-max-selects"
                type="number"
                min={1}
                max={10000}
                step={1}
                value={maxSelectsInput}
                onChange={(e) => setMaxSelectsInput(e.target.value)}
                placeholder="Unlimited"
                className="w-full min-h-[40px] rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 text-[0.875rem] text-[#24262B] dark:text-[#F6F3ED] tabular-nums focus:border-[#315BDB] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex md:justify-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#315BDB] hover:bg-[#274BB8] text-white text-[0.8125rem] font-semibold disabled:opacity-50 studio-transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </form>

          {/* Export & Copy Shortcuts */}
          {summary && summary.selectedFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyFilenames('comma')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5 studio-transition"
              >
                {copiedKey === 'comma' ? (
                  <Check className="w-3.5 h-3.5 text-[#345040]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'comma' ? 'Copied' : 'Copy Filenames'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyFilenames('lines')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5 studio-transition"
              >
                {copiedKey === 'lines' ? (
                  <Check className="w-3.5 h-3.5 text-[#345040]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'lines' ? 'Copied List' : 'Copy List (1/line)'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-[#E7E5DF] dark:border-white/15 text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5 studio-transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                disabled={zipBusy}
                onClick={() => void handleDownloadZip()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-[#24262B] dark:bg-[#315BDB] hover:opacity-90 text-white text-[0.8125rem] font-semibold disabled:opacity-50 studio-transition"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>
                  {zipBusy
                    ? 'Preparing ZIP...'
                    : `Download Selects ZIP (${summary.selectedFiles.length})`}
                </span>
              </button>
            </div>
          )}

          {/* Sessions */}
          {summary && summary.sessions.length > 0 ? (
            <div className="space-y-2.5">
              <h3 className="text-[0.8125rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                Client Sessions
              </h3>
              <div className="divide-y divide-[#E7E5DF]/70 dark:divide-white/10">
                {summary.sessions.map((session) => (
                  <div
                    key={session.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.875rem] font-medium text-[#24262B] dark:text-[#F6F3ED]">
                        <span className="truncate">
                          {session.clientLabel ||
                            (session.shareSource === 'guest_token'
                              ? 'Guest Access Link'
                              : 'Public Share Link')}
                        </span>
                        <span aria-hidden="true" className="text-[#9397A1]">
                          &middot;
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[0.75rem] font-semibold ${
                            session.status === 'submitted'
                              ? 'text-[#345040] dark:text-[#CBE0D3]'
                              : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                          }`}
                        >
                          {session.status === 'submitted' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>{session.status === 'submitted' ? 'Submitted' : 'In Progress'}</span>
                        </span>
                      </div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        {session.selectedCount} selected
                        <span aria-hidden="true"> &middot; </span>
                        Updated {formatRelativeTime(session.updatedAt)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {session.selectedCount > 0 && (
                        <button
                          type="button"
                          disabled={zipBusy}
                          onClick={() => void handleDownloadZip(session.id)}
                          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-[#E7E5DF] dark:border-white/15 text-[0.75rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/5"
                        >
                          <Archive className="w-3 h-3" />
                          <span>ZIP</span>
                        </button>
                      )}
                      {session.status === 'submitted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReopenSession(session.id)}
                          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-[#E7E5DF] dark:border-white/15 text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#9BB4FF] hover:bg-[#315BDB]/10"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reopen</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            !loading && (
              <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                No client favorites yet. Once someone hearts deliverables on your share link, their shortlist and notes will appear here.
              </p>
            )
          )}

          {/* Selected Files & Notes List */}
          {summary && summary.selectedFiles.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#E7E5DF]/80 dark:border-white/10">
              <h3 className="text-[0.8125rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                Shortlisted Deliverables
              </h3>
              <ul className="divide-y divide-[#E7E5DF]/60 dark:divide-white/5 max-h-[280px] overflow-y-auto">
                {summary.selectedFiles.map((file) => (
                  <li key={file.fileId} className="py-2.5 space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-mono text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] truncate">
                        {file.filename}
                      </span>
                      <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
                        {file.selectedCount} pick{file.selectedCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    {file.sessions
                      .filter((s) => Boolean(s.note))
                      .map((s) => (
                        <p
                          key={s.sessionId}
                          className="text-[0.75rem] text-[#5B5F68] dark:text-[#C5C8CE] pl-2 border-l-2 border-[#C94A5A]/45"
                        >
                          <span className="font-medium">
                            {s.clientLabel || (s.shareSource === 'guest_token' ? 'Guest' : 'Client')}:
                          </span>{' '}
                          {s.note}
                        </p>
                      ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
