import { useState, type FormEvent } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type { WorkspaceMember } from '../../types/database';
import { addTeamMember, removeTeamMember } from '../../lib/workspaceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Button, Input, NotificationBanner, Select, StatusIndicator } from '../ui';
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
        <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
          Workspace Team
        </h1>
        <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
          Add studio collaborators so they can be assigned to projects during creation or editing.
        </p>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 flex flex-col sm:flex-row gap-3 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
      >
        <Input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="collaborator@studio.com"
          aria-label="Collaborator email address"
          className="flex-1"
        />
        <Select
          aria-label="Collaborator role"
          value={role}
          onChange={(e) => setRole(e.target.value as typeof role)}
          className="sm:w-36"
        >
          <option value="admin">Admin</option>
          <option value="editor">Editor</option>
          <option value="viewer">Viewer</option>
        </Select>
        <Button type="submit" disabled={busy} icon={<UserPlus className="w-4 h-4" />}>
          {busy ? 'Adding...' : 'Add Member'}
        </Button>
      </form>

      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] divide-y divide-[#E7E5DF] dark:divide-white/10 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        {members.length === 0 ? (
          <div className="p-8 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
            No collaborators listed yet.
          </div>
        ) : (
          members.map((member) => (
            <div key={member.id} className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[0.9375rem] font-semibold text-[#24262B] dark:text-[#F6F3ED] flex items-center gap-2 truncate">
                  <ShieldCheck className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4] shrink-0" />
                  <span className="truncate">{member.invited_email}</span>
                </div>
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                  <span className="capitalize">{member.role}</span>
                  <span aria-hidden="true">&middot;</span>
                  <StatusIndicator
                    label={member.status}
                    tone={member.status === 'active' ? 'sage' : 'cobalt'}
                  />
                  <span aria-hidden="true">&middot;</span>
                  <span>Added {formatDateShort(member.created_at)}</span>
                </div>
              </div>
              {member.role !== 'owner' && (
                <button
                  type="button"
                  onClick={() => setRemoveTarget(member)}
                  className="p-2 rounded-[10px] hover:bg-red-500/10 text-red-600 dark:text-red-400 studio-transition shrink-0"
                  title="Remove member"
                  aria-label={`Remove ${member.invited_email}`}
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
