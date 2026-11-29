import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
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
import {
  Button,
  Card,
  EmptyState,
  NotificationBanner,
  StatusIndicator,
  getProjectStatusTone,
  getStatusIcon,
} from '../ui';
import { formatDateShort, getStatusLabel } from './helpers';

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
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em]">Clients</h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
            Maintain your studio client directory, link projects, review history, and dispatch portal invites.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          icon={<UserPlus className="w-4 h-4" />}
          onClick={openAddModal}
          className="self-start sm:self-auto"
        >
          Add Client
        </Button>
      </div>

      {(error || errorMsg) && (
        <NotificationBanner tone="error" message={errorMsg || error || ''} onDismiss={() => setErrorMsg(null)} />
      )}

      {feedbackMsg && (
        <NotificationBanner tone="success" message={feedbackMsg} onDismiss={() => setFeedbackMsg(null)} />
      )}

      {/* Search & Filter Controls */}
      <Card padding="sm" tone="white" className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5B5F68] dark:text-[#9397A1] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search clients by name, email, company, or notes..."
            className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] pl-10 pr-4 py-2 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
          />
        </div>

        <select
          aria-label="Filter clients"
          value={filterMode}
          onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium focus:outline-none tabular-nums"
        >
          <option value="all">All Clients ({clients.length})</option>
          <option value="with_projects">With Associated Projects</option>
          <option value="invited">Invited</option>
          <option value="not_invited">Not Yet Invited</option>
        </select>
      </Card>

      {/* Directory + Selected Profile */}
      {loading && clients.length === 0 ? (
        <Card padding="lg" tone="white" className="text-center text-[0.9375rem] text-[#5B5F68] dark:text-[#9397A1]">
          Loading workspace clients...
        </Card>
      ) : filteredClients.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title={clients.length === 0 ? 'No clients in your directory yet' : 'No matching clients'}
          description="Add your clients here to link them with projects, track revision history, and send portal invitations."
          action={
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={openAddModal}>
              Add First Client
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Client List */}
          <div className="lg:col-span-5 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] divide-y divide-[#E7E5DF] dark:divide-white/10 overflow-hidden shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
            {filteredClients.map((client) => {
              const active = selectedClient?.id === client.id;
              const projCount = client.projects?.length ?? 0;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setSelectedClientId(client.id)}
                  className={`w-full text-left p-4 studio-transition ${
                    active
                      ? 'bg-[#315BDB] text-white'
                      : 'hover:bg-[#F6F3ED]/70 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[1rem] font-semibold leading-[1.35] truncate">
                      {client.full_name}
                    </span>
                    <span
                      className={`text-[0.75rem] font-medium leading-[1.35] tabular-nums shrink-0 ${
                        active ? 'text-white/90' : 'text-[#5B5F68] dark:text-[#9397A1]'
                      }`}
                    >
                      {projCount} {projCount === 1 ? 'project' : 'projects'}
                    </span>
                  </div>
                  <div
                    className={`text-[0.8125rem] font-normal leading-[1.5] mt-1 truncate ${
                      active ? 'text-white/80' : 'text-[#5B5F68] dark:text-[#9397A1]'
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
            <Card padding="lg" tone="white" className="lg:col-span-7 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E7E5DF] dark:border-white/10 pb-5">
                <div>
                  <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                    {selectedClient.full_name}
                  </h2>
                  {selectedClient.company_name && (
                    <div className="inline-flex items-center gap-1.5 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{selectedClient.company_name}</span>
                    </div>
                  )}
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                    Added {formatDateShort(selectedClient.created_at)} &middot; Portal:{' '}
                    {(selectedClient.invite_status || 'not_invited').replace(/_/g, ' ')}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    icon={<Send className="w-3.5 h-3.5" />}
                    onClick={() => handleInvite(selectedClient)}
                  >
                    {selectedClient.invite_status === 'invited' ? 'Resend Invite' : 'Invite Client'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Edit3 className="w-3.5 h-3.5" />}
                    onClick={() => openEditModal(selectedClient)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    aria-label="Delete client"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setDeleteTarget(selectedClient)}
                  >
                    Remove
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#F6F3ED] dark:bg-[#16181C] p-3.5 space-y-1">
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </div>
                  <div className="text-[0.875rem] font-medium leading-[1.5] break-all">
                    {selectedClient.email}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F6F3ED] dark:bg-[#16181C] p-3.5 space-y-1">
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>Phone</span>
                  </div>
                  <div className="text-[0.875rem] font-medium leading-[1.5] tabular-nums">
                    {selectedClient.phone || 'Not provided'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Client Notes
                </div>
                <p className="text-[0.875rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] rounded-xl bg-[#F6F3ED] dark:bg-[#16181C] p-3.5">
                  {selectedClient.notes?.trim()
                    ? selectedClient.notes
                    : 'No internal notes recorded for this client.'}
                </p>
              </div>

              {/* Associate Existing Project */}
              <div className="space-y-2.5 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                <div className="text-[0.8125rem] font-semibold flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#315BDB]" />
                  <span>Associate Project with Client</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    aria-label="Select project to associate"
                    value={assignProjectId}
                    onChange={(e) => setAssignProjectId(e.target.value)}
                    className="flex-1 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] font-medium focus:outline-none"
                  >
                    <option value="">Choose a workspace project...</option>
                    {assignableProjects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.title} ({getStatusLabel(proj.status)})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!assignProjectId || busy}
                    onClick={handleAssociateProject}
                  >
                    Link Project
                  </Button>
                </div>
              </div>

              {/* Client Project History */}
              <div className="space-y-3 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
                <h3 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-1.5 tabular-nums">
                  <FolderKanban className="w-4 h-4 text-[#315BDB]" />
                  <span>Project History ({selectedClient.projects?.length ?? 0})</span>
                </h3>

                {!selectedClient.projects || selectedClient.projects.length === 0 ? (
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                    No projects linked to this client yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedClient.projects.map((proj) => (
                      <li key={proj.id}>
                        <button
                          type="button"
                          onClick={() => onOpenProjectDetail(proj.id)}
                          className="w-full text-left rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/60 dark:bg-[#16181C] px-4 py-3 flex items-center justify-between gap-3 hover:border-[#315BDB]/55 studio-transition"
                        >
                          <div className="min-w-0">
                            <div className="text-[0.875rem] font-semibold truncate">{proj.title}</div>
                            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              {proj.deadline
                                ? `Deadline ${formatDateShort(proj.deadline)}`
                                : 'No deadline set'}
                            </div>
                          </div>
                          <StatusIndicator
                            label={getStatusLabel(proj.status)}
                            tone={getProjectStatusTone(proj.status)}
                            icon={getStatusIcon(proj.status)}
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Add / Edit Client Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C]">
              <h2 id="client-modal-title" className="text-[1rem] font-semibold leading-[1.35]">
                {editingClient ? 'Edit Client Details' : 'Add New Client'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClient} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="cli-name" className="block text-[0.75rem] font-medium leading-[1.35]">
                  Full Name *
                </label>
                <input
                  id="cli-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Amaka Okafor"
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cli-email" className="block text-[0.75rem] font-medium leading-[1.35]">
                  Email Address *
                </label>
                <input
                  id="cli-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="amaka@solarisbrand.com"
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="cli-company" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Company Name
                  </label>
                  <input
                    id="cli-company"
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Solaris Luxury Goods"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cli-phone" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Phone Number
                  </label>
                  <input
                    id="cli-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 803 000 0000"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cli-notes" className="block text-[0.75rem] font-medium leading-[1.35]">
                  Notes
                </label>
                <textarea
                  id="cli-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred deliverables, billing contact, or brand preferences."
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none focus:border-[#315BDB]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={busy}>
                  {busy ? 'Saving...' : editingClient ? 'Save Client' : 'Create Client'}
                </Button>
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
