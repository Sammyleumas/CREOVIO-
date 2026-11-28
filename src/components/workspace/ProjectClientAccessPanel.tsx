import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileCheck2,
  KeyRound,
  Link2,
  Mail,
  RefreshCw,
  Save,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { ClientRecord } from '../../types/database';
import type {
  CreatorProjectClientAccessBundle,
  DeliverableVisibilityStatus,
  InviteEmailPreviewPayload,
} from '../../types/clientPortal';
import {
  createProjectGuestLink,
  createProjectInvitation,
  fetchProjectClientAccess,
  resendProjectInvitation,
  revokeProjectClientAccess,
  revokeProjectGuestLink,
  revokeProjectInvitation,
  updateClientVisibleFiles,
  updateProjectClientInfo,
} from '../../lib/clientPortalApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatDateShort, formatRelativeTime } from './helpers';

interface ProjectClientAccessPanelProps {
  projectId: string;
  accessToken: string;
  clients: ClientRecord[];
  onOpenWebsiteBuilder?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function ProjectClientAccessPanel({
  projectId,
  accessToken,
  clients,
  onOpenWebsiteBuilder,
}: ProjectClientAccessPanelProps) {
  const [bundle, setBundle] = useState<CreatorProjectClientAccessBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Invite form state
  const [selectedClientId, setSelectedClientId] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [invitationType, setInvitationType] = useState<'authenticated' | 'guest'>('authenticated');
  const [inviteExpiryDays, setInviteExpiryDays] = useState(14);
  const [inviteMessage, setInviteMessage] = useState('');
  const [latestInvitePreview, setLatestInvitePreview] = useState<{
    inviteUrl: string;
    emailPreview: InviteEmailPreviewPayload;
    deliveryNote: string;
  } | null>(null);

  // Guest link generator state
  const [guestLabel, setGuestLabel] = useState('Client Review Link');
  const [guestPassword, setGuestPassword] = useState('');
  const [guestExpiryDays, setGuestExpiryDays] = useState<number | 'none'>(30);
  const [requireGuestEmail, setRequireGuestEmail] = useState(false);
  const [guestVerifiedEmail, setGuestVerifiedEmail] = useState('');
  const [latestGuestUrl, setLatestGuestUrl] = useState<string | null>(null);

  // Deliverables visibility draft state
  const [visibilityMap, setVisibilityMap] = useState<Record<string, DeliverableVisibilityStatus>>({});

  // Client-visible info draft state
  const [scopeSummary, setScopeSummary] = useState('');
  const [instructions, setInstructions] = useState('');
  const [visibleNotes, setVisibleNotes] = useState('');

  // Revoke member confirm modal
  const [revokeAccessTarget, setRevokeAccessTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await fetchProjectClientAccess(accessToken, projectId);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load client access controls.');
      return;
    }
    setBundle(res.data);
    const initialVis: Record<string, DeliverableVisibilityStatus> = {};
    for (const row of res.data.deliverables) {
      initialVis[row.file_id] = row.visibility_status;
    }
    setVisibilityMap(initialVis);
    setScopeSummary(res.data.project.client_scope_summary || '');
    setInstructions(res.data.project.client_instructions || '');
    setVisibleNotes(res.data.project.client_visible_notes || '');
  }, [accessToken, projectId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Clipboard access denied. Please select and copy the text manually.');
    }
  };

  const handleSelectExistingClient = (id: string) => {
    setSelectedClientId(id);
    const found = clients.find((c) => c.id === id);
    if (found) {
      setRecipientEmail(found.email);
      setRecipientName(found.full_name);
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await createProjectInvitation(accessToken, projectId, {
        recipientEmail: recipientEmail.trim(),
        recipientName: recipientName.trim() || undefined,
        invitationType,
        expiresInDays: inviteExpiryDays,
        message: inviteMessage.trim() || undefined,
        clientRecordId: selectedClientId || null,
      });
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Failed to create invitation.');
        return;
      }
      setLatestInvitePreview({
        inviteUrl: res.data.inviteUrl,
        emailPreview: res.data.emailPreview,
        deliveryNote: res.data.deliveryNote,
      });
      setInfoMsg(`Invitation created for ${res.data.invitation.recipient_email}.`);
      setInviteMessage('');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleResendInvite = async (inviteId: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await resendProjectInvitation(accessToken, projectId, inviteId, 14);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Failed to regenerate invitation.');
        return;
      }
      setLatestInvitePreview({
        inviteUrl: res.data.inviteUrl,
        emailPreview: res.data.emailPreview,
        deliveryNote: res.data.deliveryNote,
      });
      setInfoMsg('Fresh single-use invitation link generated.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await revokeProjectInvitation(accessToken, projectId, inviteId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Invitation revoked.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRevokeMember = async () => {
    if (!revokeAccessTarget) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await revokeProjectClientAccess(accessToken, projectId, revokeAccessTarget.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setRevokeAccessTarget(null);
      setInfoMsg('Client access revoked.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGuestLink = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await createProjectGuestLink(accessToken, projectId, {
        label: guestLabel.trim() || 'Client Review Link',
        password: guestPassword.trim() || undefined,
        expiresInDays: guestExpiryDays === 'none' ? null : guestExpiryDays,
        requireEmailVerification: requireGuestEmail,
        guestEmail: requireGuestEmail && guestVerifiedEmail.trim() ? guestVerifiedEmail.trim() : undefined,
      });
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Failed to generate guest access link.');
        return;
      }
      setLatestGuestUrl(res.data.guestUrl);
      setGuestPassword('');
      setInfoMsg('Secure guest access link created. Copy the URL below (it is hashed in storage).');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeGuestLink = async (linkId: string) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await revokeProjectGuestLink(accessToken, projectId, linkId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Guest link revoked.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDeliverablesVisibility = async () => {
    if (!bundle) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const items = bundle.deliverables.map((row) => ({
        fileId: row.file_id,
        visibilityStatus: visibilityMap[row.file_id] ?? row.visibility_status,
      }));
      const res = await updateClientVisibleFiles(accessToken, projectId, items);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Client deliverable visibility rules saved.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveClientInfo = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateProjectClientInfo(accessToken, projectId, {
        clientScopeSummary: scopeSummary,
        clientInstructions: instructions,
        clientVisibleNotes: visibleNotes,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Client-visible project information updated.');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !bundle) {
    return (
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center text-sm text-[#6C706C] dark:text-[#9CA19C]">
        Loading client access controls...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{infoMsg}</span>
        </div>
      )}

      {bundle && !bundle.project.is_published && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Project is not yet published for external guest viewing</p>
              <p className="opacity-85 mt-0.5">
                Authenticated invited clients can still open this project once accepted, while tokenized guest links require the project website to be published first.
              </p>
            </div>
          </div>
          {onOpenWebsiteBuilder && (
            <button
              type="button"
              onClick={onOpenWebsiteBuilder}
              className="rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-3 py-1.5 font-semibold text-[#F7F7F4] dark:text-[#171918] whitespace-nowrap self-start sm:self-center"
            >
              Open Website Builder
            </button>
          )}
        </div>
      )}

      {/* Row 1: Invite Client + Secure Guest Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Invite Client Card */}
        <div className="lg:col-span-6 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-[#DCDDDA] dark:border-white/10 pb-4">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                <span>Invite Client</span>
              </h2>
              <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
                Generate a single-use hashed invitation link for a client portal account or direct review.
              </p>
            </div>
          </div>

          <form onSubmit={handleSendInvite} className="space-y-4">
            {clients.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="invite-existing-client" className="block text-xs font-medium">
                  Select Existing Workspace Client (Optional)
                </label>
                <select
                  id="invite-existing-client"
                  value={selectedClientId}
                  onChange={(e) => handleSelectExistingClient(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                >
                  <option value="">Enter client email manually</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="invite-email" className="block text-xs font-medium">
                  Client Email
                </label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-name" className="block text-xs font-medium">
                  Client Name (Optional)
                </label>
                <input
                  id="invite-name"
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Ama Mensah"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="invite-type" className="block text-xs font-medium">
                  Access Method
                </label>
                <select
                  id="invite-type"
                  value={invitationType}
                  onChange={(e) =>
                    setInvitationType(e.target.value as 'authenticated' | 'guest')
                  }
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                >
                  <option value="authenticated">Authenticated Client Portal</option>
                  <option value="guest">Guest Invitation</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-expiry" className="block text-xs font-medium">
                  Expires After
                </label>
                <select
                  id="invite-expiry"
                  value={inviteExpiryDays}
                  onChange={(e) => setInviteExpiryDays(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                >
                  <option value={3}>3 days</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="invite-msg" className="block text-xs font-medium">
                Personal Message (Optional)
              </label>
              <textarea
                id="invite-msg"
                rows={2}
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                placeholder="Your gallery and deliverable portal is ready to review."
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{busy ? 'Creating Invite...' : 'Generate Client Invitation'}</span>
            </button>
          </form>

          {latestInvitePreview && (
            <div className="rounded-xl border border-[#B7D96C]/60 bg-[#F7F7F4] dark:bg-[#171918] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#567617] dark:text-[#B7D96C]" />
                  <span>Invitation Ready to Share</span>
                </span>
                <button
                  type="button"
                  onClick={() => copyValue('invite-url', latestInvitePreview.inviteUrl)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCDDDA] dark:border-white/15 px-2.5 py-1 font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                >
                  {copiedKey === 'invite-url' ? (
                    <Check className="w-3 h-3 text-[#567617] dark:text-[#B7D96C]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'invite-url' ? 'Copied' : 'Copy Invite Link'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] break-all rounded border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-2.5">
                {latestInvitePreview.inviteUrl}
              </div>
              <p className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                {latestInvitePreview.deliveryNote}
              </p>
              <div className="space-y-1.5 pt-1 border-t border-[#DCDDDA] dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11px]">Email Message Template</span>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        'invite-email-body',
                        `Subject: ${latestInvitePreview.emailPreview.subject}\n\n${latestInvitePreview.emailPreview.textBody}`
                      )
                    }
                    className="text-[11px] font-semibold underline underline-offset-2"
                  >
                    {copiedKey === 'invite-email-body' ? 'Email copied' : 'Copy email text'}
                  </button>
                </div>
                <pre className="text-[11px] whitespace-pre-wrap font-sans text-[#4F544F] dark:text-[#B8BCB8] bg-white dark:bg-[#1E211F] rounded p-2.5 border border-[#DCDDDA] dark:border-white/10">
                  {latestInvitePreview.emailPreview.textBody}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Tokenized Guest Link Generator */}
        <div className="lg:col-span-6 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-5">
          <div className="border-b border-[#DCDDDA] dark:border-white/10 pb-4">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
              <span>Secure Guest Links</span>
            </h2>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
              Create unpredictable hashed-token links with optional passcode, email check, and expiration.
            </p>
          </div>

          <form onSubmit={handleCreateGuestLink} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="guest-label" className="block text-xs font-medium">
                  Link Label
                </label>
                <input
                  id="guest-label"
                  type="text"
                  required
                  value={guestLabel}
                  onChange={(e) => setGuestLabel(e.target.value)}
                  placeholder="Executive Review Link"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="guest-expiry" className="block text-xs font-medium">
                  Expiration Window
                </label>
                <select
                  id="guest-expiry"
                  value={guestExpiryDays}
                  onChange={(e) =>
                    setGuestExpiryDays(e.target.value === 'none' ? 'none' : Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                >
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={90}>90 days</option>
                  <option value="none">No expiration</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="guest-pass" className="block text-xs font-medium">
                Optional Passcode Protection (Min 4 characters)
              </label>
              <input
                id="guest-pass"
                type="password"
                minLength={4}
                value={guestPassword}
                onChange={(e) => setGuestPassword(e.target.value)}
                placeholder="Leave blank for open tokenized link"
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-3.5 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGuestEmail}
                  onChange={(e) => setRequireGuestEmail(e.target.checked)}
                  className="rounded border-[#DCDDDA]"
                />
                <span>Require guest email check before opening</span>
              </label>
              {requireGuestEmail && (
                <input
                  type="email"
                  value={guestVerifiedEmail}
                  onChange={(e) => setGuestVerifiedEmail(e.target.value)}
                  placeholder="Optional specific email to allow (or leave blank to capture email)"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-3 py-2 text-xs focus:outline-none"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] hover:opacity-90 disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{busy ? 'Generating...' : 'Generate Guest Link'}</span>
            </button>
          </form>

          {latestGuestUrl && (
            <div className="rounded-xl border border-[#B7D96C]/60 bg-[#F7F7F4] dark:bg-[#171918] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">New Guest URL (Shown Once)</span>
                <button
                  type="button"
                  onClick={() => copyValue('guest-url', latestGuestUrl)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCDDDA] dark:border-white/15 px-2.5 py-1 font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                >
                  {copiedKey === 'guest-url' ? (
                    <Check className="w-3 h-3 text-[#567617] dark:text-[#B7D96C]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'guest-url' ? 'Copied' : 'Copy Guest URL'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] break-all rounded border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-2.5">
                {latestGuestUrl}
              </div>
            </div>
          )}

          {/* Existing Guest Links List */}
          <div className="space-y-2.5 pt-2 border-t border-[#DCDDDA] dark:border-white/10">
            <h3 className="text-xs font-semibold">Issued Guest Links ({bundle?.guestLinks.length ?? 0})</h3>
            {!bundle || bundle.guestLinks.length === 0 ? (
              <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                No guest access links created for this project yet.
              </p>
            ) : (
              <div className="space-y-2">
                {bundle.guestLinks.map((link) => (
                  <div
                    key={link.id}
                    className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            link.is_active ? 'bg-emerald-500' : 'bg-zinc-400'
                          }`}
                        />
                        <span className="truncate">{link.label}</span>
                      </div>
                      <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                        {[
                          link.has_password ? 'Passcode protected' : 'No passcode',
                          link.require_email_verification ? 'Email check' : null,
                          link.expires_at ? `Expires ${formatDateShort(link.expires_at)}` : 'No expiry',
                          link.revoked_at ? 'Revoked' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    {!link.revoked_at && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeGuestLink(link.id)}
                        className="rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Active Authenticated Clients + Sent Invitations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
            <span>Authenticated Client Access</span>
          </h2>
          {!bundle || bundle.accessList.length === 0 ? (
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              No authenticated clients have joined this project yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {bundle.accessList.map((member) => (
                <div
                  key={member.id}
                  className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{member.client_name}</div>
                    <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] truncate">
                      {member.client_email || 'Portal account'} &middot;{' '}
                      {member.access_status === 'active' ? 'Active' : 'Revoked'}
                    </div>
                  </div>
                  {member.access_status === 'active' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setRevokeAccessTarget({
                          id: member.id,
                          label: member.client_name || member.client_email,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Revoke</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
            <span>Sent Invitations ({bundle?.invitations.length ?? 0})</span>
          </h2>
          {!bundle || bundle.invitations.length === 0 ? (
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              No invitations sent for this project yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {bundle.invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold truncate">
                      {inv.recipient_name ? `${inv.recipient_name} · ` : ''}
                      {inv.recipient_email}
                    </div>
                    <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                      <span className="capitalize font-medium text-[#171918] dark:text-[#F7F7F4]">
                        {inv.invitation_status}
                      </span>{' '}
                      &middot; {inv.invitation_type === 'authenticated' ? 'Portal Account' : 'Guest'}{' '}
                      &middot; Expires {formatDateShort(inv.expires_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {inv.invitation_status !== 'accepted' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResendInvite(inv.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Resend</span>
                      </button>
                    )}
                    {inv.invitation_status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRevokeInvite(inv.id)}
                        className="rounded-lg border border-red-200 dark:border-red-900/50 px-2.5 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Client-Visible Deliverables Matrix */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DCDDDA] dark:border-white/10 pb-4">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
              <span>Client Deliverable Access Controls</span>
            </h2>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
              Decide which vault files are hidden from clients, available for preview only, or authorized for zero-loss original download.
            </p>
          </div>
          {bundle && bundle.deliverables.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveDeliverablesVisibility}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50 self-start"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Visibility Rules</span>
            </button>
          )}
        </div>

        {!bundle || bundle.deliverables.length === 0 ? (
          <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
            No stored project files yet. Upload files under &ldquo;Deliverables &amp; Vault Files&rdquo; first.
          </p>
        ) : (
          <div className="divide-y divide-[#DCDDDA] dark:divide-white/10">
            {bundle.deliverables.map((file) => {
              const val = visibilityMap[file.file_id] ?? file.visibility_status;
              return (
                <div
                  key={file.file_id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono font-semibold truncate">{file.original_filename}</div>
                    <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                      V{file.version_number} &middot; {file.file_extension} &middot;{' '}
                      {formatBytes(file.file_size_bytes)} &middot; SHA-256{' '}
                      {file.sha256_checksum.slice(0, 10)}&hellip;
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Eye className="w-3.5 h-3.5 text-[#6C706C] dark:text-[#9CA19C]" />
                    <select
                      aria-label={`Visibility for ${file.original_filename}`}
                      value={val}
                      onChange={(e) =>
                        setVisibilityMap((prev) => ({
                          ...prev,
                          [file.file_id]: e.target.value as DeliverableVisibilityStatus,
                        }))
                      }
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-1.5 text-xs font-medium focus:outline-none"
                    >
                      <option value="hidden">Hidden from Client</option>
                      <option value="preview_only">Preview Only (No Download)</option>
                      <option value="downloadable">Original Downloadable</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Row 4: Client-Visible Info + Access Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveClientInfo}
          className="lg:col-span-7 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#DCDDDA] dark:border-white/10 pb-3">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#567617] dark:text-[#B7D96C]" />
                <span>Client-Visible Project Information</span>
              </h2>
              <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                Shown in Client Portal &amp; Guest Views. Internal creator brief and terms remain private.
              </p>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Info</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="client-scope-summary" className="block text-xs font-medium">
              Client Scope Summary
            </label>
            <textarea
              id="client-scope-summary"
              rows={2}
              value={scopeSummary}
              onChange={(e) => setScopeSummary(e.target.value)}
              placeholder="Summarize agreed deliverables, coverage, and presentation milestones."
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="client-instructions" className="block text-xs font-medium">
              Client Instructions
            </label>
            <textarea
              id="client-instructions"
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="How to review photography selects, color proofs, or download original masters."
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="client-visible-notes" className="block text-xs font-medium">
              Studio Note for Client
            </label>
            <textarea
              id="client-visible-notes"
              rows={2}
              value={visibleNotes}
              onChange={(e) => setVisibleNotes(e.target.value)}
              placeholder="Any delivery notes or licensing reminders for your client."
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
            />
          </div>
        </form>

        <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Recent Client &amp; Guest Activity</h2>
          {!bundle || bundle.accessLogs.length === 0 ? (
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              No client or guest access events recorded yet.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {bundle.accessLogs.slice(0, 12).map((log) => (
                <li
                  key={log.id}
                  className="flex items-start justify-between gap-2 pb-2 border-b border-[#DCDDDA]/60 dark:border-white/5 last:border-0"
                >
                  <div>
                    <div className="font-medium">{log.access_action.replace(/_/g, ' ')}</div>
                    {typeof log.metadata_json?.filename === 'string' && (
                      <div className="font-mono text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                        {log.metadata_json.filename}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] shrink-0">
                    {formatRelativeTime(log.accessed_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(revokeAccessTarget)}
        title="Revoke Client Access"
        description={`Remove ${revokeAccessTarget?.label ?? 'this client'} from viewing or downloading files in this project?`}
        confirmLabel="Revoke Access"
        destructive
        busy={busy}
        onConfirm={handleConfirmRevokeMember}
        onCancel={() => setRevokeAccessTarget(null)}
      />
    </div>
  );
}
