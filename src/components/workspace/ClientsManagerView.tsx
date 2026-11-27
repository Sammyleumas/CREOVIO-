import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Edit3,
  FolderKanban,
  Link2,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ClientRecord, ProjectRecord } from '../../types/database';
import {
  createClient,
  deleteClient,
  inviteClientByEmail,
  updateClient,
} from '../../lib/workspaceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatDateShort, getStatusDotColor, getStatusLabel } from './helpers';

interface ClientsManagerViewProps {
  clients: ClientRecord[];
  projects: ProjectRecord[];
  loading: boolean;
  error: string | null;
  accessToken: string;
  workspaceId: string;
  openCreateImmediately?: boolean;
  onConsumeOpenCreate?: () => void;
  onClientsChanged: () => Promise<void>;
  onOpenProjectDetail: (projectId: string) => void;
}

export function ClientsManagerView({
  clients,
  projects,
  loading,
  error,
  accessToken,
  workspaceId,
  openCreateImmediately = false,
  onConsumeOpenCreate,
  onClientsChanged,
  onOpenProjectDetail,
}: ClientsManagerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'with_projects' | 'invited' | 'not_invited'>(
    'all'
  );
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(openCreateImmediately);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [notes, setNotes] = useState('');

  const [assignProjectId, setAssignProjectId] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);

  if (openCreateImmediately && !modalOpen) {
    setModalOpen(true);
    onConsumeOpenCreate?.();
  } else if (openCreateImmediately && onConsumeOpenCreate) {
    onConsumeOpenCreate();
  }

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (filterMode === 'with_projects' && (c.projects?.length ?? 0) === 0) return false;
      if (filterMode === 'invited' && c.invite_status !== 'invited' && c.invite_status !== 'accepted') {
        return false;
      }
      if (filterMode === 'not_invited' && c.invite_status && c.invite_status !== 'not_invited') {
        return false;
      }
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.company_name || '').toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q)
      );
    });
  }, [clients, filterMode, searchQuery]);

  const selectedClient =
    clients.find((c) => c.id === selectedClientId) ?? filteredClients[0] ?? null;

  const openAddModal = () => {
    setEditingClient(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setCompanyName('');
    setNotes('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (client: ClientRecord) => {
    setEditingClient(client);
    setFullName(client.full_name);
    setEmail(client.email);
    setPhone(client.phone || '');
    setCompanyName(client.company_name || '');
    setNotes(client.notes || '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSaveClient = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Client full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid client email address.');
      return;
    }

    setBusy(true);
    try {
      if (editingClient) {
        const res = await updateClient(accessToken, workspaceId, editingClient.id, {
          full_name: fullName,
          email,
          phone,
          company_name: companyName,
          notes,
        });
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setModalOpen(false);
        await onClientsChanged();
        setFeedbackMsg(`Updated client "${fullName.trim()}".`);
      } else {
        const res = await createClient(accessToken, workspaceId, {
          full_name: fullName,
          email,
          phone,
          company_name: companyName,
          notes,
        });
        if (res.error || !res.client) {
          setErrorMsg(res.error || 'Could not create client.');
          return;
        }
        setModalOpen(false);
        setSelectedClientId(res.client.id);
        await onClientsChanged();
        setFeedbackMsg(`Added client "${res.client.full_name}".`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (client: ClientRecord) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy(true);
    try {
      const res = await inviteClientByEmail(accessToken, workspaceId, client.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      await onClientsChanged();
      setFeedbackMsg(res.note);
    } finally {
      setBusy(false);
    }
  };

  const handleAssociateProject = async () => {
    if (!selectedClient || !assignProjectId) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy(true);
    try {
      const res = await updateClient(accessToken, workspaceId, selectedClient.id, {
        assignProjectId,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setAssignProjectId('');
      await onClientsChanged();
      setFeedbackMsg(`Associated project with ${selectedClient.full_name}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await deleteClient(accessToken, workspaceId, deleteTarget.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (selectedClientId === deleteTarget.id) {
        setSelectedClientId(null);
      }
      setDeleteTarget(null);
      await onClientsChanged();
    } finally {
      setBusy(false);
    }
  };

  const assignableProjects = selectedClient
    ? projects.filter((p) => p.client_id !== selectedClient.id)
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Clients</h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] mt-1">
            Maintain your workspace client directory, associate projects, review history, and send
            portal invitations.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Client</span>
        </button>
      </div>

      {(error || errorMsg) && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg || error}</span>
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6C706C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search clients by name, email, company, or notes..."
            className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] pl-10 pr-4 py-2 text-sm focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter clients"
          value={filterMode}
          onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
          className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs font-medium focus:outline-none"
        >
          <option value="all">All Clients ({clients.length})</option>
          <option value="with_projects">With Associated Projects</option>
          <option value="invited">Invited</option>
          <option value="not_invited">Not Yet Invited</option>
        </select>
      </div>

      {/* Directory + Selected Profile */}
      {loading && clients.length === 0 ? (
        <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-10 text-center text-sm text-[#6C706C]">
          Loading workspace clients...
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#1E211F] p-10 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-[#6C706C]" />
          <h2 className="font-display text-lg font-semibold">
            {clients.length === 0 ? 'No clients in your directory yet' : 'No matching clients'}
          </h2>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] max-w-md mx-auto">
            Add your clients here to link them with projects, track revision history, and send
            email invitations.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Client</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Client List */}
          <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] divide-y divide-[#DCDDDA] dark:divide-white/10 overflow-hidden">
            {filteredClients.map((client) => {
              const active = selectedClient?.id === client.id;
              const projCount = client.projects?.length ?? 0;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setSelectedClientId(client.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    active
                      ? 'bg-[#171918] dark:bg-[#252925] text-[#F7F7F4]'
                      : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-semibold text-sm truncate">
                      {client.full_name}
                    </span>
                    <span
                      className={`text-[11px] font-mono shrink-0 ${
                        active ? 'text-[#B7D96C]' : 'text-[#6C706C] dark:text-[#9CA19C]'
                      }`}
                    >
                      {projCount} {projCount === 1 ? 'project' : 'projects'}
                    </span>
                  </div>
                  <div
                    className={`text-xs mt-1 truncate ${
                      active ? 'text-[#DCDDDA]' : 'text-[#6C706C] dark:text-[#9CA19C]'
                    }`}
                  >
                    {client.company_name ? `${client.company_name} · ` : ''}
                    {client.email}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Client Profile Detail */}
          {selectedClient && (
            <div className="lg:col-span-7 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#DCDDDA] dark:border-white/10 pb-5">
                <div>
                  <h2 className="font-display text-xl font-bold">{selectedClient.full_name}</h2>
                  {selectedClient.company_name && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{selectedClient.company_name}</span>
                    </div>
                  )}
                  <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] mt-1">
                    Added {formatDateShort(selectedClient.created_at)} &middot; Invite:{' '}
                    {(selectedClient.invite_status || 'not_invited').replace(/_/g, ' ')}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleInvite(selectedClient)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {selectedClient.invite_status === 'invited' ? 'Resend Invite' : 'Invite Client'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedClient)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 px-3 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selectedClient)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/50 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-[#F7F7F4] dark:bg-[#171918] p-3.5 space-y-1">
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </div>
                  <div className="font-medium break-all">{selectedClient.email}</div>
                </div>
                <div className="rounded-xl bg-[#F7F7F4] dark:bg-[#171918] p-3.5 space-y-1">
                  <div className="text-[#6C706C] dark:text-[#9CA19C] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>Phone</span>
                  </div>
                  <div className="font-medium">{selectedClient.phone || 'Not provided'}</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Client Notes</div>
                <p className="text-xs text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed rounded-xl bg-[#F7F7F4] dark:bg-[#171918] p-3.5">
                  {selectedClient.notes?.trim()
                    ? selectedClient.notes
                    : 'No internal notes recorded for this client.'}
                </p>
              </div>

              {/* Associate Existing Project */}
              <div className="space-y-2.5 pt-2 border-t border-[#DCDDDA] dark:border-white/10">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Associate Project with Client</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    aria-label="Select project to associate"
                    value={assignProjectId}
                    onChange={(e) => setAssignProjectId(e.target.value)}
                    className="flex-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs focus:outline-none"
                  >
                    <option value="">Choose a workspace project...</option>
                    {assignableProjects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.title} ({getStatusLabel(proj.status)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!assignProjectId || busy}
                    onClick={handleAssociateProject}
                    className="rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] disabled:opacity-40"
                  >
                    Link Project
                  </button>
                </div>
              </div>

              {/* Client Project History */}
              <div className="space-y-3 pt-2 border-t border-[#DCDDDA] dark:border-white/10">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <FolderKanban className="w-3.5 h-3.5" />
                    <span>Project History ({selectedClient.projects?.length ?? 0})</span>
                  </h3>
                </div>

                {!selectedClient.projects || selectedClient.projects.length === 0 ? (
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    No projects linked to this client yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedClient.projects.map((proj) => (
                      <li key={proj.id}>
                        <button
                          type="button"
                          onClick={() => onOpenProjectDetail(proj.id)}
                          className="w-full text-left rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] px-4 py-3 flex items-center justify-between gap-3 hover:border-[#171918]/40 dark:hover:border-[#B7D96C]/60 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{proj.title}</div>
                            <div className="text-[11px] text-[#6C706C] dark:text-[#9CA19C]">
                              {proj.deadline
                                ? `Deadline ${formatDateShort(proj.deadline)}`
                                : 'No deadline set'}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${getStatusDotColor(proj.status)}`}
                            />
                            {getStatusLabel(proj.status)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Client Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#1E211F] text-[#171918] dark:text-[#F7F7F4] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918]">
              <h2 id="client-modal-title" className="font-display text-base font-bold">
                {editingClient ? 'Edit Client Details' : 'Add New Client'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClient} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="cli-name" className="block text-xs font-medium">
                  Full Name *
                </label>
                <input
                  id="cli-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Amaka Okafor"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cli-email" className="block text-xs font-medium">
                  Email Address *
                </label>
                <input
                  id="cli-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="amaka@solarisbrand.com"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="cli-company" className="block text-xs font-medium">
                    Company Name
                  </label>
                  <input
                    id="cli-company"
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Solaris Luxury Goods"
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cli-phone" className="block text-xs font-medium">
                    Phone Number
                  </label>
                  <input
                    id="cli-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 803 000 0000"
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cli-notes" className="block text-xs font-medium">
                  Notes
                </label>
                <textarea
                  id="cli-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred deliverables, billing contact, or brand preferences."
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#B7D96C] px-5 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                >
                  {busy ? 'Saving...' : editingClient ? 'Save Client' : 'Create Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Remove Client"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.full_name}" from your client directory? Linked projects will remain intact with their client marked as unassigned.`
            : ''
        }
        confirmLabel="Remove Client"
        destructive
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
