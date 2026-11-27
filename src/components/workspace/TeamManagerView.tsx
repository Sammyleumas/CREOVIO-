import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type { WorkspaceMember } from '../../types/database';
import { addTeamMember, removeTeamMember } from '../../lib/workspaceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatDateShort } from './helpers';

interface TeamManagerViewProps {
  members: WorkspaceMember[];
  accessToken: string;
  workspaceId: string;
  userId: string;
  onTeamChanged: () => Promise<void>;
}

export function TeamManagerView({
  members,
  accessToken,
  workspaceId,
  userId,
  onTeamChanged,
}: TeamManagerViewProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMember | null>(null);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter a valid collaborator email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await addTeamMember(accessToken, workspaceId, userId, email, role);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setEmail('');
      await onTeamChanged();
      setInfoMsg('Collaborator added to workspace team. You can now assign them to projects.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    setBusy(true);
    try {
      const res = await removeTeamMember(accessToken, workspaceId, removeTarget.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setRemoveTarget(null);
      await onTeamChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Workspace Team</h1>
        <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] mt-1">
          Add studio collaborators so they can be assigned to projects during creation or editing.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="collaborator@studio.com"
          className="flex-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2 text-sm focus:outline-none"
        />
        <select
          aria-label="Collaborator role"
          value={role}
          onChange={(e) => setRole(e.target.value as typeof role)}
          className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-medium focus:outline-none"
        >
          <option value="admin">Admin</option>
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </select>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Member</span>
        </button>
      </form>

      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] divide-y divide-[#DCDDDA] dark:divide-white/10">
        {members.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6C706C] dark:text-[#9CA19C]">
            No collaborators listed yet.
          </div>
        ) : (
          members.map((member) => (
            <div key={member.id} className="p-4 flex items-center justify-between gap-4 text-xs">
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-2 truncate">
                  <ShieldCheck className="w-4 h-4 text-[#B7D96C] shrink-0" />
                  <span className="truncate">{member.invited_email}</span>
                </div>
                <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                  Role: {member.role} &middot; Status: {member.status} &middot; Added{' '}
                  {formatDateShort(member.created_at)}
                </div>
              </div>
              {member.role !== 'owner' && (
                <button
                  type="button"
                  onClick={() => setRemoveTarget(member)}
                  className="p-2 rounded-lg hover:bg-red-500/10 text-red-600 dark:text-red-400"
                  title="Remove member"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(removeTarget)}
        title="Remove Team Member"
        description={
          removeTarget
            ? `Remove ${removeTarget.invited_email} from this workspace?`
            : ''
        }
        confirmLabel="Remove"
        destructive
        busy={busy}
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
