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
import { processProfileOrLogoFile } from '../../lib/imageUploadHelper';
import { EmptyStage3D } from '../three/EmptyStage3D';
import { Button } from '../ui';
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

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await processProfileOrLogoFile(file, { allowSvg: false });
    if (res.error || !res.dataUrl) {
      setErrorMsg(res.error || 'Cover image upload must be 10 MB or smaller.');
      return;
    }
    setCoverImageUrl(res.dataUrl);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/65 backdrop-blur-xs p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-wizard-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C]">
          <div>
            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
              Step {step} of 6
            </div>
            <h2 id="create-project-wizard-title" className="text-[1.3125rem] font-semibold leading-[1.3]">
              Create New Project
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[10px] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition"
            aria-label="Close project wizard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="border-b border-[#E7E5DF] dark:border-white/10 bg-white/80 dark:bg-[#16181C]/60 px-6 py-3 overflow-x-auto">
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
                  className={`inline-flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-[0.875rem] font-medium leading-[1.25] studio-transition ${
                    isCurrent
                      ? 'bg-[#315BDB] text-white'
                      : isDone
                        ? 'bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#1D3E9E] dark:text-[#B8CBFF]'
                        : 'text-[#5B5F68] dark:text-[#9397A1]'
                  }`}
                >
                  <span className="text-[0.75rem] font-medium tabular-nums">
                    {isDone ? <Check className="w-3.5 h-3.5" /> : `0${item.id}`}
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
            <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 p-3.5 text-[0.8125rem] font-normal leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1 */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[1rem] font-semibold leading-[1.35]">1. Project Information</h3>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  Define the core project title, timeline, cover visual, and creative brief.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-title" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Project Title *
                  </label>
                  <input
                    id="wiz-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Autumn Editorial Lookbook — Lagos & London"
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-desc" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Short Project Description
                  </label>
                  <textarea
                    id="wiz-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Summary shown on project cards and the client presentation hero."
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-start" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Start Date
                  </label>
                  <input
                    id="wiz-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-deadline" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Target Deadline
                  </label>
                  <input
                    id="wiz-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35]">
                    <span>Cover Image</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload custom cover (up to 10 MB)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleCoverUpload(e)}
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
                        className={`rounded-xl border overflow-hidden text-left studio-transition ${
                          coverImageUrl === preset.url
                            ? 'border-[#315BDB] ring-2 ring-[#315BDB]/30'
                            : 'border-[#E7E5DF] dark:border-white/10 opacity-85 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-16 object-cover"
                        />
                        <div className="px-2 py-1 text-[0.75rem] font-medium leading-[1.35] truncate bg-white dark:bg-[#16181C]">
                          {preset.label}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="wiz-brief" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Project Brief
                  </label>
                  <textarea
                    id="wiz-brief"
                    rows={3}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="Creative direction, deliverable specs, aspect ratios, or milestones."
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div>
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    2. Select Creative Category
                  </h3>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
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
                        className={`text-left rounded-xl border p-4 studio-transition ${
                          selected
                            ? 'border-[#315BDB] bg-[#315BDB] text-white'
                            : 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] hover:border-[#315BDB]/50'
                        }`}
                      >
                        <div className="text-[1rem] font-semibold leading-[1.35]">{item.label}</div>
                        <p
                          className={`text-[0.8125rem] font-normal leading-[1.5] mt-1 ${
                            selected ? 'text-white/85' : 'text-[#5B5F68] dark:text-[#9397A1]'
                          }`}
                        >
                          {item.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] p-5 space-y-3">
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  3D Discipline Preview
                </div>
                <EmptyStage3D variant={category} height={170} />
                <div className="space-y-1 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
                  <div className="text-[0.875rem] font-semibold">{getCategoryLabel(category)}</div>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                    {PROJECT_CATEGORIES.find((c) => c.value === category)?.deliverablesHint}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    3. Add or Select Client
                  </h3>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                    Link an existing workspace client, create a new client record, or assign later.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<UserPlus className="w-3.5 h-3.5" />}
                  onClick={() => setShowNewClientForm((prev) => !prev)}
                  className="self-start"
                >
                  {showNewClientForm ? 'Hide New Client Form' : 'New Client'}
                </Button>
              </div>

              {showNewClientForm && (
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] p-5 space-y-4">
                  <div className="text-[0.875rem] font-semibold">Quick Add Client</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder="Full name *"
                      className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                    />
                    <input
                      type="email"
                      value={newClientEmail}
                      onChange={(e) => setNewClientEmail(e.target.value)}
                      placeholder="Email address *"
                      className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newClientCompany}
                      onChange={(e) => setNewClientCompany(e.target.value)}
                      placeholder="Company name (optional)"
                      className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      placeholder="Phone number (optional)"
                      className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={addingClient}
                      icon={<Plus className="w-3.5 h-3.5" />}
                      onClick={handleQuickCreateClient}
                    >
                      {addingClient ? 'Adding...' : 'Save & Select Client'}
                    </Button>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#5B5F68] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Search workspace clients by name, email, or company..."
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] pl-10 pr-4 py-2.5 text-[0.9375rem] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => setSelectedClientId(null)}
                  className={`text-left rounded-xl border p-3.5 studio-transition ${
                    selectedClientId === null
                      ? 'border-[#315BDB] bg-[#315BDB] text-white'
                      : 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C]'
                  }`}
                >
                  <div className="text-[0.875rem] font-semibold">Assign Client Later</div>
                  <div
                    className={`text-[0.75rem] font-medium leading-[1.35] mt-0.5 ${
                      selectedClientId === null ? 'text-white/80' : 'text-[#5B5F68] dark:text-[#9397A1]'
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
                      className={`text-left rounded-xl border p-3.5 studio-transition ${
                        active
                          ? 'border-[#315BDB] bg-[#315BDB] text-white'
                          : 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] hover:border-[#315BDB]/50'
                      }`}
                    >
                      <div className="text-[0.875rem] font-semibold truncate">{client.full_name}</div>
                      <div
                        className={`text-[0.75rem] font-medium leading-[1.35] mt-0.5 truncate ${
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
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  4. Configure Project Settings
                </h3>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  Set workflow status, revision allowance, visibility, delivery terms, and team assignments.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="wiz-status" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Initial Status
                  </label>
                  <select
                    id="wiz-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-visibility" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Project Visibility
                  </label>
                  <select
                    id="wiz-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as ProjectVisibility)}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3 py-2.5 text-[0.9375rem] focus:outline-none"
                  >
                    {PROJECT_VISIBILITIES.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wiz-revisions" className="block text-[0.75rem] font-medium leading-[1.35]">
                    Revision Allowance (Rounds)
                  </label>
                  <input
                    id="wiz-revisions"
                    type="number"
                    min={0}
                    max={50}
                    value={revisionLimit}
                    onChange={(e) => setRevisionLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wiz-terms" className="block text-[0.75rem] font-medium leading-[1.35]">
                  Project Terms &amp; Delivery Notes
                </label>
                <textarea
                  id="wiz-terms"
                  rows={3}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="text-[0.75rem] font-medium leading-[1.35]">Assigned Team Members</div>
                {teamMembers.length === 0 ? (
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                    Only you are currently in this workspace. Invite collaborators in Team to assign them here.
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
                          className={`rounded-[10px] border px-3 py-2 text-[0.875rem] font-medium leading-[1.25] studio-transition ${
                            active
                              ? 'border-[#315BDB] bg-[#315BDB] text-white'
                              : 'border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#16181C]'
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

          {/* STEP 5 */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  5. Select a Presentation Template
                </h3>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  Templates organize how your client presentation renders. Recommended for{' '}
                  <strong className="font-semibold">{getCategoryLabel(category)}</strong> appears first.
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
                      className={`text-left rounded-xl border p-4 studio-transition flex flex-col justify-between ${
                        selected
                          ? 'border-[#315BDB] bg-[#315BDB] text-white'
                          : 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] hover:border-[#315BDB]/50'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[1rem] font-semibold leading-[1.35]">
                            <Layers className="w-4 h-4 shrink-0" />
                            <span>{tpl.name}</span>
                          </span>
                          {isRecommended && (
                            <span
                              className={`text-[0.75rem] font-medium leading-[1.35] ${
                                selected ? 'text-white/90' : 'text-[#315BDB] dark:text-[#7D9CF4]'
                              }`}
                            >
                              Recommended
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[0.8125rem] font-normal leading-[1.5] ${
                            selected ? 'text-white/85' : 'text-[#5B5F68] dark:text-[#9397A1]'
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

          {/* STEP 6 */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  6. Review &amp; Create Project
                </h3>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  Confirm all project parameters before creating the record in your workspace.
                </p>
              </div>

              <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] overflow-hidden">
                {coverImageUrl && (
                  <img
                    src={coverImageUrl}
                    alt={title || 'Project cover'}
                    referrerPolicy="no-referrer"
                    className="w-full h-40 object-cover"
                  />
                )}
                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      Project Title
                    </div>
                    <div className="text-[1rem] font-semibold leading-[1.35] mt-0.5">{title}</div>
                    {description && (
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
                        {description}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="mt-2 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline"
                    >
                      Edit info
                    </button>
                  </div>

                  <div className="space-y-2.5 text-[0.8125rem] font-normal leading-[1.5]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Category</span>
                      <span className="font-semibold">{getCategoryLabel(category)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Client</span>
                      <span className="font-semibold">
                        {selectedClient ? selectedClient.full_name : 'Unassigned'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Status</span>
                      <span className="font-semibold">{getStatusLabel(status)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Visibility</span>
                      <span className="font-semibold">{getVisibilityLabel(visibility)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Revision Allowance</span>
                      <span className="font-semibold tabular-nums">{revisionLimit} rounds</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Timeline</span>
                      <span className="font-semibold tabular-nums">
                        {formatDateShort(startDate)} &rarr; {formatDateShort(deadline)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Template</span>
                      <span className="font-semibold">{selectedTemplate?.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Assigned Team</span>
                      <span className="font-semibold tabular-nums">
                        {assignedMemberIds.length} member(s)
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C]">
          <Button
            variant="outline"
            icon={<ArrowLeft className="w-3.5 h-3.5" />}
            disabled={submitting}
            onClick={() => (step === 1 ? onClose() : setStep((s) => s - 1))}
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>

          {step < 6 ? (
            <Button
              variant="primary"
              icon={<ArrowRight className="w-3.5 h-3.5" />}
              onClick={handleNext}
            >
              Continue
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={submitting}
              icon={<Check className="w-3.5 h-3.5" />}
              onClick={handleCreate}
            >
              {submitting ? 'Creating Project...' : 'Create Project'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
