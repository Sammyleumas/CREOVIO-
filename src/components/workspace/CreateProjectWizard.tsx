import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Layers,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  SYSTEM_TEMPLATE_FALLBACKS,
  type ClientRecord,
  type ProjectRecord,
  type ProjectStatus,
  type ProjectTemplate,
  type ProjectVisibility,
  type TemplateCategory,
  type WorkspaceMember,
} from '../../types/database';
import { createClient, createProject, fetchTemplates } from '../../lib/workspaceApi';
import { EmptyStage3D } from '../three/EmptyStage3D';
import {
  CURATED_COVER_PRESETS,
  formatDateShort,
  getCategoryLabel,
  getStatusLabel,
  getVisibilityLabel,
} from './helpers';

interface CreateProjectWizardProps {
  isOpen: boolean;
  accessToken: string;
  userId: string;
  actorName: string;
  workspaceId: string;
  clients: ClientRecord[];
  teamMembers: WorkspaceMember[];
  onClientAdded: (client: ClientRecord) => void;
  onCreated: (project: ProjectRecord) => void;
  onClose: () => void;
}

const STEPS = [
  { id: 1, label: 'Project Info' },
  { id: 2, label: 'Category' },
  { id: 3, label: 'Client' },
  { id: 4, label: 'Settings' },
  { id: 5, label: 'Template' },
  { id: 6, label: 'Review' },
];

export function CreateProjectWizard({
  isOpen,
  accessToken,
  userId,
  actorName,
  workspaceId,
  clients,
  teamMembers,
  onClientAdded,
  onCreated,
  onClose,
}: CreateProjectWizardProps) {
  const [step, setStep] = useState(1);

  // Step 1: Project Information
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brief, setBrief] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string>(CURATED_COVER_PRESETS[0].url);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState('');

  // Step 2: Creative Category
  const [category, setCategory] = useState<TemplateCategory>('photography');

  // Step 3: Client Selection / Inline Quick Add
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientCompany, setNewClientCompany] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [addingClient, setAddingClient] = useState(false);

  // Step 4: Project Settings
  const [status, setStatus] = useState<ProjectStatus>('draft');
  const [visibility, setVisibility] = useState<ProjectVisibility>('private');
  const [revisionLimit, setRevisionLimit] = useState(3);
  const [terms, setTerms] = useState(
    'Original master files are released upon final client approval.'
  );
  const [assignedMemberIds, setAssignedMemberIds] = useState<string[]>([]);

  // Step 5: Presentation Template
  const [templates, setTemplates] = useState<ProjectTemplate[]>(SYSTEM_TEMPLATE_FALLBACKS);
  const [selectedTemplateSlug, setSelectedTemplateSlug] = useState<string>('editorial-photography');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchTemplates(accessToken).then(({ templates: loaded }) => {
      if (!active || loaded.length === 0) return;
      setTemplates(loaded);
      const match = loaded.find((t) => t.category === category);
      if (match) {
        setSelectedTemplateSlug(match.slug);
        setSelectedTemplateId(match.id);
      }
    });
    return () => {
      active = false;
    };
  }, [accessToken, category, isOpen]);

  if (!isOpen) return null;

  const handleCategoryChange = (nextCategory: TemplateCategory) => {
    setCategory(nextCategory);
    const match = templates.find((t) => t.category === nextCategory);
    if (match) {
      setSelectedTemplateSlug(match.slug);
      setSelectedTemplateId(match.id);
    }
    const presetCover = CURATED_COVER_PRESETS.find((c) => c.category === nextCategory);
    if (presetCover && CURATED_COVER_PRESETS.some((p) => p.url === coverImageUrl)) {
      setCoverImageUrl(presetCover.url);
    }
  };

  const handleCoverUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450 * 1024) {
      setErrorMsg('Cover image upload must be under 450 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQuickCreateClient = async () => {
    setErrorMsg(null);
    if (newClientName.trim().length < 2) {
      setErrorMsg('Client full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newClientEmail.trim())) {
      setErrorMsg('Please enter a valid client email address.');
      return;
    }

    setAddingClient(true);
    try {
      const res = await createClient(accessToken, workspaceId, {
        full_name: newClientName,
        email: newClientEmail,
        company_name: newClientCompany,
        phone: newClientPhone,
      });
      if (res.error || !res.client) {
        setErrorMsg(res.error || 'Could not add client.');
        return;
      }
      onClientAdded(res.client);
      setSelectedClientId(res.client.id);
      setShowNewClientForm(false);
      setNewClientName('');
      setNewClientEmail('');
      setNewClientCompany('');
      setNewClientPhone('');
    } finally {
      setAddingClient(false);
    }
  };

  const toggleMember = (memberId: string) => {
    setAssignedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 1 && title.trim().length < 2) {
      setErrorMsg('Please enter a project title (at least 2 characters).');
      return;
    }
    if (step === 1 && startDate && deadline && deadline < startDate) {
      setErrorMsg('Deadline cannot be earlier than the start date.');
      return;
    }
    setStep((s) => Math.min(6, s + 1));
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    if (title.trim().length < 2) {
      setErrorMsg('Project title is required.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const res = await createProject(accessToken, userId, actorName, workspaceId, {
        title: title.trim(),
        description: description.trim(),
        brief: brief.trim() || null,
        terms: terms.trim() || null,
        template_category: category,
        template_id: selectedTemplateId,
        template_slug: selectedTemplateSlug,
        client_id: selectedClientId,
        cover_image_url: coverImageUrl || null,
        status,
        start_date: startDate || null,
        deadline: deadline || null,
        revision_limit: revisionLimit,
        visibility,
        assigned_member_ids: assignedMemberIds,
      });

      if (res.error || !res.project) {
        setErrorMsg(res.error || 'Failed to create project.');
        return;
      }

      onCreated(res.project);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const filteredClients = clients.filter((c) => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.full_name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.company_name || '').toLowerCase().includes(q)
    );
  });

  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;
  const selectedTemplate =
    templates.find((t) => t.slug === selectedTemplateSlug) ??
    templates.find((t) => t.category === category) ??
    templates[0];

  const sortedTemplates = [...templates].sort((a, b) => {
    if (a.category === category && b.category !== category) return -1;
    if (b.category === category && a.category !== category) return 1;
    return 0;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-wizard-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#1E211F] text-[#171918] dark:text-[#F7F7F4] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918]">
          <div>
            <div className="text-[11px] font-mono text-[#6C706C] dark:text-[#9CA19C]">
              Step {step} of 6
            </div>
            <h2 id="create-project-wizard-title" className="font-display text-lg font-bold">
              Create New Project
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="Close project wizard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="border-b border-[#DCDDDA] dark:border-white/10 bg-white/60 dark:bg-[#171918]/60 px-6 py-3 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max">
            {STEPS.map((item) => {
              const isCurrent = step === item.id;
              const isDone = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id < step || (title.trim().length >= 2 && item.id <= step + 1)) {
                      setErrorMsg(null);
                      setStep(item.id);
                    }
                  }}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    isCurrent
                      ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                      : isDone
                        ? 'bg-[#B7D96C]/25 text-[#171918] dark:text-[#B7D96C]'
                        : 'text-[#6C706C] dark:text-[#9CA19C]'
                  }`}
                >
                  <span className="font-mono text-[11px]">
                    {isDone ? <Check className="w-3 h-3" /> : `0${item.id}`}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: Project Information */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold">1. Project Information</h3>
                <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                  Define the core project title, timeline, cover visual, and creative brief.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-title" className="block text-xs font-medium">
                    Project Title *
                  </label>
                  <input
                    id="wiz-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Autumn Editorial Lookbook — Lagos & London"
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-desc" className="block text-xs font-medium">
                    Short Project Description
                  </label>
                  <textarea
                    id="wiz-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Summary shown on project cards and the client portal hero."
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-start" className="block text-xs font-medium">
                    Start Date
                  </label>
                  <input
                    id="wiz-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-deadline" className="block text-xs font-medium">
                    Target Deadline
                  </label>
                  <input
                    id="wiz-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>Cover Image</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#171918] dark:text-[#B7D96C] hover:underline">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload custom cover</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleCoverUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {CURATED_COVER_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setCoverImageUrl(preset.url)}
                        className={`rounded-xl border overflow-hidden text-left transition-all ${
                          coverImageUrl === preset.url
                            ? 'border-[#171918] dark:border-[#B7D96C] ring-2 ring-[#B7D96C]/40'
                            : 'border-[#DCDDDA] dark:border-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          className="w-full h-16 object-cover"
                        />
                        <div className="px-2 py-1 text-[10px] font-medium truncate bg-white dark:bg-[#171918]">
                          {preset.label}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-brief" className="block text-xs font-medium">
                    Project Brief
                  </label>
                  <textarea
                    id="wiz-brief"
                    rows={3}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="Creative direction, deliverable specs, aspect ratios, or milestones."
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Creative Category */}
          {step === 2 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div>
                  <h3 className="font-display text-base font-semibold">
                    2. Select Creative Category
                  </h3>
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                    Choose the creative discipline so CREOVIO prepares matching presentation modules.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PROJECT_CATEGORIES.map((item) => {
                    const selected = category === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => handleCategoryChange(item.value)}
                        className={`text-left rounded-xl border p-4 transition-colors ${
                          selected
                            ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                            : 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] hover:border-[#171918]/40 dark:hover:border-white/30'
                        }`}
                      >
                        <div className="text-sm font-semibold">{item.label}</div>
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            selected
                              ? 'text-[#DCDDDA] dark:text-[#252925]'
                              : 'text-[#6C706C] dark:text-[#9CA19C]'
                          }`}
                        >
                          {item.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] p-5 space-y-3">
                <div className="text-xs font-mono text-[#6C706C] dark:text-[#9CA19C]">
                  3D Discipline Preview
                </div>
                <EmptyStage3D variant={category} height={170} />
                <div className="space-y-1 pt-2 border-t border-[#DCDDDA] dark:border-white/10">
                  <div className="text-xs font-semibold">{getCategoryLabel(category)}</div>
                  <p className="text-[11px] text-[#6C706C] dark:text-[#9CA19C] leading-relaxed">
                    {PROJECT_CATEGORIES.find((c) => c.value === category)?.deliverablesHint}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Add or Select Client */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold">3. Add or Select Client</h3>
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                    Link an existing workspace client, create a new client record, or assign later.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewClientForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-3.5 py-2 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] self-start"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{showNewClientForm ? 'Hide New Client Form' : 'New Client'}</span>
                </button>
              </div>

              {showNewClientForm && (
                <div className="rounded-xl border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] p-5 space-y-4">
                  <div className="text-xs font-semibold">Quick Add Client</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder="Full name *"
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#1E211F] px-3 py-2 text-sm focus:outline-none"
                    />
                    <input
                      type="email"
                      value={newClientEmail}
                      onChange={(e) => setNewClientEmail(e.target.value)}
                      placeholder="Email address *"
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#1E211F] px-3 py-2 text-sm focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newClientCompany}
                      onChange={(e) => setNewClientCompany(e.target.value)}
                      placeholder="Company name (optional)"
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#1E211F] px-3 py-2 text-sm focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      placeholder="Phone number (optional)"
                      className="rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#1E211F] px-3 py-2 text-sm focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={addingClient}
                      onClick={handleQuickCreateClient}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{addingClient ? 'Adding...' : 'Save & Select Client'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#6C706C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Search workspace clients by name, email, or company..."
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] pl-10 pr-4 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => setSelectedClientId(null)}
                  className={`text-left rounded-xl border p-3.5 transition-colors ${
                    selectedClientId === null
                      ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                      : 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918]'
                  }`}
                >
                  <div className="text-xs font-semibold">Assign Client Later</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      selectedClientId === null
                        ? 'text-[#DCDDDA] dark:text-[#252925]'
                        : 'text-[#6C706C] dark:text-[#9CA19C]'
                    }`}
                  >
                    Create as internal draft first
                  </div>
                </button>

                {filteredClients.map((client) => {
                  const active = selectedClientId === client.id;
                  return (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => setSelectedClientId(client.id)}
                      className={`text-left rounded-xl border p-3.5 transition-colors ${
                        active
                          ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                          : 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] hover:border-[#171918]/40'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{client.full_name}</div>
                      <div
                        className={`text-[11px] mt-0.5 truncate ${
                          active
                            ? 'text-[#DCDDDA] dark:text-[#252925]'
                            : 'text-[#6C706C] dark:text-[#9CA19C]'
                        }`}
                      >
                        {client.company_name ? `${client.company_name} · ` : ''}
                        {client.email}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 4: Configure Project Settings */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold">
                  4. Configure Project Settings
                </h3>
                <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                  Set initial workflow status, revision allowance, visibility, delivery terms, and
                  team assignments.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="wiz-status" className="block text-xs font-medium">
                    Initial Status
                  </label>
                  <select
                    id="wiz-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-visibility" className="block text-xs font-medium">
                    Project Visibility
                  </label>
                  <select
                    id="wiz-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as ProjectVisibility)}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3 py-2.5 text-sm focus:outline-none"
                  >
                    {PROJECT_VISIBILITIES.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-revisions" className="block text-xs font-medium">
                    Revision Allowance (Rounds)
                  </label>
                  <input
                    id="wiz-revisions"
                    type="number"
                    min={0}
                    max={50}
                    value={revisionLimit}
                    onChange={(e) => setRevisionLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wiz-terms" className="block text-xs font-medium">
                  Project Terms & Delivery Notes
                </label>
                <textarea
                  id="wiz-terms"
                  rows={3}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium">Assigned Team Members</div>
                {teamMembers.length === 0 ? (
                  <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    Only you are currently in this workspace. Invite collaborators in the Team
                    section to assign them to projects.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {teamMembers.map((member) => {
                      const active = assignedMemberIds.includes(member.id);
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => toggleMember(member.id)}
                          className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                              : 'border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#171918]'
                          }`}
                        >
                          {member.invited_email} ({member.role})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 5: Select Presentation Template */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold">
                  5. Select a Presentation Template
                </h3>
                <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                  Templates organize how your client website renders in Phases 4–5. Recommended for{' '}
                  <strong>{getCategoryLabel(category)}</strong> is placed first.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {sortedTemplates.map((tpl) => {
                  const selected = selectedTemplateSlug === tpl.slug;
                  const isRecommended = tpl.category === category;
                  return (
                    <button
                      key={tpl.slug}
                      type="button"
                      onClick={() => {
                        setSelectedTemplateSlug(tpl.slug);
                        setSelectedTemplateId(tpl.id);
                      }}
                      className={`text-left rounded-xl border p-4 transition-colors flex flex-col justify-between ${
                        selected
                          ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                          : 'border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] hover:border-[#171918]/40'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                            <Layers className="w-4 h-4 shrink-0" />
                            <span>{tpl.name}</span>
                          </span>
                          {isRecommended && (
                            <span
                              className={`text-[10px] font-mono ${
                                selected
                                  ? 'text-[#B7D96C] dark:text-[#171918]'
                                  : 'text-[#6C706C] dark:text-[#B7D96C]'
                              }`}
                            >
                              Recommended
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            selected
                              ? 'text-[#DCDDDA] dark:text-[#252925]'
                              : 'text-[#6C706C] dark:text-[#9CA19C]'
                          }`}
                        >
                          {tpl.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 6: Review and Create Project */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold">6. Review & Create Project</h3>
                <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                  Confirm all project parameters before creating the record in your workspace.
                </p>
              </div>

              <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] overflow-hidden">
                {coverImageUrl && (
                  <img
                    src={coverImageUrl}
                    alt={title || 'Project cover'}
                    className="w-full h-40 object-cover"
                  />
                )}
                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                  <div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C]">Project Title</div>
                    <div className="font-display text-base font-bold mt-0.5">{title}</div>
                    {description && (
                      <p className="text-[#4F544F] dark:text-[#B8BCB8] mt-1 leading-relaxed">
                        {description}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="mt-2 font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline"
                    >
                      Edit info
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Category</span>
                      <span className="font-semibold">{getCategoryLabel(category)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Client</span>
                      <span className="font-semibold">
                        {selectedClient ? selectedClient.full_name : 'Unassigned'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Status</span>
                      <span className="font-semibold">{getStatusLabel(status)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Visibility</span>
                      <span className="font-semibold">{getVisibilityLabel(visibility)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Revision Allowance</span>
                      <span className="font-semibold">{revisionLimit} rounds</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Timeline</span>
                      <span className="font-semibold">
                        {formatDateShort(startDate)} &rarr; {formatDateShort(deadline)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Template</span>
                      <span className="font-semibold">{selectedTemplate?.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C706C] dark:text-[#9CA19C]">Assigned Team</span>
                      <span className="font-semibold">{assignedMemberIds.length} member(s)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918]">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep((s) => s - 1))}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDDDA] dark:border-white/15 px-4 py-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{step === 1 ? 'Cancel' : 'Back'}</span>
          </button>

          {step < 6 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-5 py-2.5 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] hover:opacity-90 transition-opacity"
            >
              <span>Continue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-5 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{submitting ? 'Creating Project...' : 'Create Project'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
