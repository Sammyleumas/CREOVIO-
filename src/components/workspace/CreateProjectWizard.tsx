import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  UploadCloud,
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
  type UploadQueueItem,
  type WorkspaceMember,
} from '../../types/database';
import type { WebsiteMediaRole, WebsiteTemplateType } from '../../types/websiteBuilder';
import { createClient, createProject, fetchTemplates } from '../../lib/workspaceApi';
import { createProjectGuestLink, updateClientVisibleFiles } from '../../lib/clientPortalApi';
import { updateProjectDeliverySettings } from '../../lib/deliveryApi';
import { createInitialQueueItem, executeQueuedFileUpload } from '../../lib/fileUploadEngine';
import { fetchProjectFiles } from '../../lib/storageApi';
import {
  attachWebsiteMedia,
  initializeProjectWebsite,
  publishProjectWebsite,
} from '../../lib/websiteApi';
import {
  buildDefaultWebsiteMeta,
  createClientSlugCandidate,
  TEMPLATE_BLUEPRINTS,
} from '../../lib/websiteTemplates';
import { processProfileOrLogoFile } from '../../lib/imageUploadHelper';
import { EmptyStage3D } from '../three/EmptyStage3D';
import type { AppRoute } from '../layout/Navbar';
import { Button } from '../ui';
import {
  formatBytes,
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
  studioName?: string;
  contactEmail?: string;
  websiteUrl?: string;
  clients: ClientRecord[];
  teamMembers: WorkspaceMember[];
  onClientAdded: (client: ClientRecord) => void;
  onCreated: (project: ProjectRecord) => void | Promise<void>;
  onOpenRoute?: (route: AppRoute) => void;
  onClose: () => void;
}

interface QueuedWizardFile {
  id: string;
  file: File;
  previewUrl: string | null;
}

interface SetupResultState {
  project: ProjectRecord;
  guestUrl: string | null;
  guestRoute: AppRoute | null;
  publicUrl: string | null;
  publicRoute: AppRoute | null;
  uploadedCount: number;
  failedCount: number;
  warningMessage: string | null;
}

const STEPS = [
  { id: 1, label: 'Project Info' },
  { id: 2, label: 'Category' },
  { id: 3, label: 'Client' },
  { id: 4, label: 'Settings' },
  { id: 5, label: 'Deliverables' },
  { id: 6, label: 'Template' },
  { id: 7, label: 'Review' },
];

function mapCategoryToWebsiteTemplate(
  category: TemplateCategory,
  selectedSlug: string
): WebsiteTemplateType {
  if (selectedSlug.includes('video')) return 'videography';
  if (selectedSlug.includes('graphic')) return 'graphic_design';
  if (selectedSlug.includes('brand')) return 'brand_identity';
  if (selectedSlug.includes('web')) return 'web_design_dev';
  if (selectedSlug.includes('photo')) return 'photography';
  if (category === 'other_creative') return 'graphic_design';
  return category;
}

function resolveAutoMediaRole(
  templateType: WebsiteTemplateType,
  mimeType: string,
  imageIndex: number
): WebsiteMediaRole | null {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime === 'application/pdf') {
    if (templateType === 'brand_identity') return 'brand_guideline';
    if (templateType === 'web_design_dev') return 'handover_doc';
    return null;
  }
  if (!mime.startsWith('image/')) return null;

  if (templateType === 'videography') return imageIndex === 0 ? 'poster' : 'bts';
  if (templateType === 'brand_identity') {
    if (imageIndex === 0) return 'logo_primary';
    if (imageIndex === 1) return 'brand_mark';
    return 'mockup';
  }
  if (templateType === 'web_design_dev') {
    return imageIndex === 0 ? 'screenshot' : 'mockup';
  }
  if (templateType === 'graphic_design') {
    return imageIndex === 0 ? 'hero' : 'mockup';
  }
  return imageIndex === 0 ? 'hero' : 'gallery';
}

function renderDeliverableFileIcon(mime: string) {
  if (mime.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-[#315BDB] dark:text-[#9BB4FF]" />;
  if (mime.startsWith('video/')) return <Film className="w-4 h-4 text-[#315BDB] dark:text-[#9BB4FF]" />;
  if (mime.includes('zip') || mime.includes('archive')) {
    return <FileArchive className="w-4 h-4 text-[#315BDB] dark:text-[#9BB4FF]" />;
  }
  return <FileText className="w-4 h-4 text-[#315BDB] dark:text-[#9BB4FF]" />;
}

export function CreateProjectWizard({
  isOpen,
  accessToken,
  userId,
  actorName,
  workspaceId,
  studioName,
  contactEmail,
  websiteUrl,
  clients,
  teamMembers,
  onClientAdded,
  onCreated,
  onOpenRoute,
  onClose,
}: CreateProjectWizardProps) {
  const [step, setStep] = useState(1);

  // Step 1: Project Information
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brief, setBrief] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string>('');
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
  const [status, setStatus] = useState<ProjectStatus>('in_review');
  const [visibility, setVisibility] = useState<ProjectVisibility>('link');
  const [revisionLimit, setRevisionLimit] = useState(3);
  const [terms, setTerms] = useState(
    'Client deliverables are ready for preview and bit-identical original download.'
  );
  const [assignedMemberIds, setAssignedMemberIds] = useState<string[]>([]);

  // Step 5: Client Deliverable Files & Download Access
  const [queuedFiles, setQueuedFiles] = useState<QueuedWizardFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [allowImmediateDownload, setAllowImmediateDownload] = useState(true);
  const [publishAndShareOnCreate, setPublishAndShareOnCreate] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 6: Presentation Template
  const [templates, setTemplates] = useState<ProjectTemplate[]>(SYSTEM_TEMPLATE_FALLBACKS);
  const [selectedTemplateSlug, setSelectedTemplateSlug] = useState<string>('editorial-photography');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  // Creation, Upload & Completion States
  const [submitting, setSubmitting] = useState(false);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [setupResult, setSetupResult] = useState<SetupResultState | null>(null);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const queuedFilesRef = useRef<QueuedWizardFile[]>([]);
  queuedFilesRef.current = queuedFiles;

  const resetWizardState = () => {
    for (const q of queuedFilesRef.current) {
      if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
    }
    setStep(1);
    setTitle('');
    setDescription('');
    setBrief('');
    setCoverImageUrl('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setDeadline('');
    setCategory('photography');
    setSelectedClientId(null);
    setClientSearch('');
    setShowNewClientForm(false);
    setNewClientName('');
    setNewClientEmail('');
    setNewClientCompany('');
    setNewClientPhone('');
    setStatus('in_review');
    setVisibility('link');
    setRevisionLimit(3);
    setTerms('Client deliverables are ready for preview and bit-identical original download.');
    setAssignedMemberIds([]);
    setQueuedFiles([]);
    setAllowImmediateDownload(true);
    setPublishAndShareOnCreate(true);
    setSubmitting(false);
    setProgressStage(null);
    setUploadQueue([]);
    setSetupResult(null);
    setCopiedLinkKey(null);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetWizardState();
      return;
    }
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
  }, [accessToken, isOpen]);

  useEffect(() => {
    return () => {
      for (const q of queuedFilesRef.current) {
        if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
      }
    };
  }, []);

  const totalQueuedBytes = useMemo(
    () => queuedFiles.reduce((sum, item) => sum + item.file.size, 0),
    [queuedFiles]
  );

  if (!isOpen) return null;

  const handleCategoryChange = (nextCategory: TemplateCategory) => {
    setCategory(nextCategory);
    const match = templates.find((t) => t.category === nextCategory);
    if (match) {
      setSelectedTemplateSlug(match.slug);
      setSelectedTemplateId(match.id);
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

  const appendDeliverableFiles = (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    setErrorMsg(null);
    setQueuedFiles((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.file.name}:${p.file.size}`));
      const next: QueuedWizardFile[] = [...prev];
      for (const file of incoming) {
        const key = `${file.name}:${file.size}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
        next.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl,
        });
      }
      return next;
    });
  };

  const handleDeliverablesInput = (e: ChangeEvent<HTMLInputElement>) => {
    appendDeliverableFiles(e.target.files);
    e.target.value = '';
  };

  const handleDeliverablesDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    appendDeliverableFiles(e.dataTransfer.files);
  };

  const removeQueuedFile = (id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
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
    setStep((s) => Math.min(STEPS.length, s + 1));
  };

  const copyToClipboard = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLinkKey(key);
      setTimeout(() => setCopiedLinkKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      setErrorMsg('Clipboard access denied. Select the link text and copy manually.');
    }
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    if (title.trim().length < 2) {
      setErrorMsg('Project title is required.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    setProgressStage('Creating project workspace...');
    const warnings: string[] = [];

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

      const createdProject = res.project;
      let uploadedCount = 0;
      let failedCount = 0;

      // 1. Upload queued client deliverable files into Supabase Storage vault
      if (queuedFiles.length > 0) {
        setProgressStage(`Uploading ${queuedFiles.length} deliverable file(s) to vault...`);
        const initialQueue = queuedFiles.map((q) =>
          createInitialQueueItem({
            file: q.file,
            projectId: createdProject.id,
            workspaceId,
            folderId: null,
          })
        );
        setUploadQueue(initialQueue);

        const queueState = [...initialQueue];
        const updateQueueItem = (localId: string, patch: Partial<UploadQueueItem>) => {
          const idx = queueState.findIndex((item) => item.localId === localId);
          if (idx >= 0) {
            queueState[idx] = { ...queueState[idx], ...patch };
          }
          setUploadQueue((prev) =>
            prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
          );
        };

        const abortController = new AbortController();
        for (const item of initialQueue) {
          await executeQueuedFileUpload(item, {
            accessToken,
            abortController,
            onUpdate: updateQueueItem,
            onCompleted: () => {
              uploadedCount += 1;
            },
          });
        }

        failedCount = queueState.filter((q) => q.status === 'failed').length;
        if (failedCount > 0) {
          warnings.push(`${failedCount} deliverable file(s) could not be uploaded right now.`);
        }
      }

      // 2. Fetch stored files and enable client visibility & download permissions
      setProgressStage('Configuring client download permissions...');
      const filesRes = await fetchProjectFiles(accessToken, createdProject.id);
      const storedFiles = (filesRes.data?.files ?? []).filter((f) => f.storage_status === 'stored');

      if (storedFiles.length > 0) {
        const visRes = await updateClientVisibleFiles(
          accessToken,
          createdProject.id,
          storedFiles.map((f) => ({
            fileId: f.id,
            visibilityStatus: 'downloadable',
          }))
        );
        if (visRes.error) {
          warnings.push(visRes.error);
        }
      }

      const dlRes = await updateProjectDeliverySettings(accessToken, createdProject.id, {
        downloadsEnabled: true,
        defaultPermissionMode: allowImmediateDownload ? 'always_available' : 'approval_required',
        approvalRequired: !allowImmediateDownload,
        paymentRequired: false,
        zipDownloadEnabled: true,
        defaultExpiration: null,
        deliveryInstructions: terms.trim() || null,
        syncVisibleFiles: true,
      });
      if (dlRes.error) {
        warnings.push(dlRes.error);
      }

      // 3. Publish presentation website & generate shareable client guest link
      let guestUrl: string | null = null;
      let guestRoute: AppRoute | null = null;
      let publicUrl: string | null = null;
      let publicRoute: AppRoute | null = null;

      if (publishAndShareOnCreate) {
        setProgressStage('Publishing showcase & generating shareable client link...');
        const websiteTemplateType = mapCategoryToWebsiteTemplate(category, selectedTemplateSlug);
        const blueprint = TEMPLATE_BLUEPRINTS[websiteTemplateType];
        const meta = buildDefaultWebsiteMeta({
          projectTitle: createdProject.title,
          projectDescription: createdProject.description || '',
          studioName,
          contactEmail,
          websiteUrl,
          templateType: websiteTemplateType,
        });
        const slugCandidate = createClientSlugCandidate(createdProject.title);

        const initRes = await initializeProjectWebsite(accessToken, createdProject.id, {
          templateType: websiteTemplateType,
          websiteTitle: createdProject.title,
          websiteDescription: createdProject.description || '',
          slug: slugCandidate,
          themeSettings: meta.theme,
          layoutSettings: meta.layout,
          seoSettings: meta.seo,
          brandProfile: meta.brandProfile,
          sections: blueprint.createDefaultSections(
            createdProject.title,
            createdProject.description || ''
          ),
        });

        if (initRes.data?.website) {
          // Attach displayable deliverables directly into the presentation template
          let imgCounter = 0;
          for (const stored of storedFiles) {
            const role = resolveAutoMediaRole(websiteTemplateType, stored.mime_type, imgCounter);
            if (stored.mime_type.startsWith('image/')) imgCounter += 1;
            if (!role) continue;
            await attachWebsiteMedia(accessToken, createdProject.id, {
              fileId: stored.id,
              mediaRole: role,
              caption: stored.display_name || stored.original_filename,
            });
          }

          const pubRes = await publishProjectWebsite(
            accessToken,
            createdProject.id,
            'Published during project creation'
          );
          if (pubRes.publicPath) {
            const origin = typeof window !== 'undefined' ? window.location.origin : '';
            publicUrl = `${origin}${pubRes.publicPath}`;
            publicRoute = pubRes.publicPath as AppRoute;
          } else if (pubRes.error) {
            warnings.push(pubRes.error);
          }
        } else if (initRes.error) {
          warnings.push(initRes.error);
        }

        const guestLinkRes = await createProjectGuestLink(accessToken, createdProject.id, {
          label: `${createdProject.title} — Client Share`,
          expiresInDays: null,
          requireEmailVerification: false,
        });

        if (guestLinkRes.data?.guestUrl) {
          guestUrl = guestLinkRes.data.guestUrl;
          try {
            const parsed = new URL(guestUrl);
            guestRoute = parsed.pathname as AppRoute;
          } catch {
            if (guestUrl.startsWith('/guest/')) {
              guestRoute = guestUrl as AppRoute;
            }
          }
        } else if (guestLinkRes.error) {
          warnings.push(guestLinkRes.error);
        }
      }

      await onCreated(createdProject);

      setSetupResult({
        project: createdProject,
        guestUrl,
        guestRoute,
        publicUrl,
        publicRoute,
        uploadedCount,
        failedCount,
        warningMessage: warnings.length > 0 ? warnings.join(' ') : null,
      });
    } finally {
      setSubmitting(false);
      setProgressStage(null);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151313]/65 backdrop-blur-md p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-wizard-title"
    >
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-white/60 dark:border-white/15 bg-[#F6F3ED]/92 dark:bg-[#1E2025]/88 backdrop-blur-2xl text-[#24262B] dark:text-[#F6F3ED] shadow-[0_24px_64px_rgba(15,23,42,0.28)] overflow-hidden">
        {/* Ambient Frosted Glow Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 w-72 h-72 rounded-full bg-[#315BDB]/18 blur-3xl"
        />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/75 dark:bg-[#16181C]/75 backdrop-blur-xl">
          <div>
            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
              {setupResult ? 'Setup Complete' : `Step ${step} of ${STEPS.length}`}
            </div>
            <h2 id="create-project-wizard-title" className="text-[1.3125rem] font-semibold leading-[1.3]">
              {setupResult ? 'Project Ready to Share' : 'Create New Project'}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-2 rounded-[10px] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition disabled:opacity-50"
            aria-label="Close project wizard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator (hidden after setup completion) */}
        {!setupResult && (
          <div className="relative z-10 border-b border-[#E7E5DF]/80 dark:border-white/10 bg-white/60 dark:bg-[#16181C]/55 backdrop-blur-lg px-6 py-3 overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max">
              {STEPS.map((item) => {
                const isCurrent = step === item.id;
                const isDone = step > item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      if (item.id < step || (title.trim().length >= 2 && item.id <= step + 1)) {
                        setErrorMsg(null);
                        setStep(item.id);
                      }
                    }}
                    className={`inline-flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-[0.875rem] font-medium leading-[1.25] studio-transition ${
                      isCurrent
                        ? 'bg-[#315BDB] text-white shadow-sm'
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
        )}

        {/* Body */}
        <div className="relative z-10 flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="rounded-xl border border-[#D77B60]/45 bg-[#D77B60]/12 dark:bg-[#D77B60]/20 p-3.5 text-[0.8125rem] font-normal leading-[1.5] text-[#7F301B] dark:text-[#FAD2C5] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* COMPLETION VIEW: SHAREABLE CLIENT LINK */}
          {setupResult ? (
            <div className="space-y-6">
              <div className="creovio-glass rounded-2xl p-6 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-[#315BDB] text-white flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[0.75rem] font-medium uppercase tracking-[0.04em] text-[#315BDB] dark:text-[#9BB4FF]">
                        Workspace Project Created
                      </div>
                      <h3 className="text-[1.25rem] font-semibold leading-[1.3]">
                        {setupResult.project.title}
                      </h3>
                      <p className="text-[0.875rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                        {setupResult.uploadedCount > 0
                          ? `${setupResult.uploadedCount} deliverable file${setupResult.uploadedCount === 1 ? '' : 's'} uploaded, verified with SHA-256, and marked ready for client access.`
                          : 'Project workspace and presentation template are ready. You can upload deliverables anytime in Project Files.'}
                      </p>
                    </div>
                  </div>
                </div>

                {setupResult.warningMessage && (
                  <div className="rounded-xl border border-[#D77B60]/40 bg-[#D77B60]/12 p-3 text-[0.8125rem] text-[#7F301B] dark:text-[#FAD2C5]">
                    {setupResult.warningMessage}
                  </div>
                )}
              </div>

              {/* Frosted Cobalt Shareable Client Link Card */}
              <div className="creovio-glass-cobalt rounded-2xl p-6 sm:p-7 text-white space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium uppercase tracking-[0.05em] text-[#DCE5F8]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Shareable Client Link</span>
                    </div>
                    <h4 className="text-[1.125rem] font-semibold leading-[1.35]">
                      Send this link to your client — no sign-in required
                    </h4>
                    <p className="text-[0.8125rem] text-[#DCE5F8] leading-[1.5]">
                      Clients see only this project&apos;s deliverables and can preview or download originals directly.
                    </p>
                  </div>
                </div>

                {setupResult.guestUrl ? (
                  <div className="space-y-3">
                    <div className="text-[0.75rem] font-medium text-[#DCE5F8]">
                      Direct Client Deliverables Link
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="flex-1 min-w-0 flex items-center gap-2 rounded-xl bg-white/15 border border-white/25 px-3.5 py-2.5 backdrop-blur-md">
                        <Link2 className="w-4 h-4 shrink-0 text-[#DCE5F8]" />
                        <input
                          type="text"
                          readOnly
                          value={setupResult.guestUrl}
                          aria-label="Shareable client link"
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-transparent text-[0.875rem] font-mono text-white focus:outline-none truncate"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyToClipboard('guest', setupResult.guestUrl!)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white text-[#24262B] px-4 py-2.5 text-[0.875rem] font-semibold hover:bg-[#DCE5F8] studio-transition shrink-0"
                      >
                        {copiedLinkKey === 'guest' ? (
                          <>
                            <Check className="w-4 h-4 text-[#315BDB]" />
                            <span>Copied Link!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                      {setupResult.guestRoute && onOpenRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            const route = setupResult.guestRoute!;
                            onClose();
                            onOpenRoute(route);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/35 bg-white/12 px-4 py-2.5 text-[0.875rem] font-semibold text-white hover:bg-white/20 studio-transition shrink-0"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>Open Client Link</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-[0.875rem] text-[#DCE5F8]">
                    Open the project&apos;s Client Access tab anytime to generate a new client link.
                  </p>
                )}

                {setupResult.publicUrl && (
                  <div className="pt-4 border-t border-white/20 space-y-2">
                    <div className="text-[0.75rem] font-medium text-[#DCE5F8]">
                      Shareable Project Slug Link
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="flex-1 min-w-0 flex items-center gap-2 rounded-xl bg-white/12 border border-white/20 px-3.5 py-2">
                        <input
                          type="text"
                          readOnly
                          value={setupResult.publicUrl}
                          aria-label="Shareable project slug link"
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-transparent text-[0.8125rem] font-mono text-white/95 focus:outline-none truncate"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyToClipboard('public', setupResult.publicUrl!)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/12 px-3.5 py-2 text-[0.8125rem] font-semibold text-white hover:bg-white/20 studio-transition shrink-0"
                      >
                        {copiedLinkKey === 'public' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Slug Link</span>
                          </>
                        )}
                      </button>
                      {setupResult.publicRoute && onOpenRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            const route = setupResult.publicRoute!;
                            onClose();
                            onOpenRoute(route);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/12 px-3.5 py-2 text-[0.8125rem] font-semibold text-white hover:bg-white/20 studio-transition shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Slug Link</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none tabular-nums"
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[0.75rem] font-medium leading-[1.35]">
                        <span>Cover Image (Optional)</span>
                        {coverImageUrl && (
                          <button
                            type="button"
                            onClick={() => setCoverImageUrl('')}
                            className="text-[0.8125rem] font-medium text-[#5B5F68] dark:text-[#9397A1] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#315BDB] rounded"
                          >
                            Clear cover
                          </button>
                        )}
                      </div>
                      {coverImageUrl ? (
                        <div className="rounded-xl border border-[#315BDB]/40 overflow-hidden bg-white dark:bg-[#16181C] flex items-center justify-between gap-3 p-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={coverImageUrl}
                              alt="Uploaded project cover preview"
                              className="w-20 h-14 object-cover rounded-lg shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[0.8125rem] font-medium text-[#24262B] dark:text-[#F6F3ED] truncate">
                                Custom uploaded cover attached
                              </div>
                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                Only your uploaded cover will be displayed
                              </div>
                            </div>
                          </div>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-2 text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] hover:bg-[#315BDB]/8 shrink-0">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Replace</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => void handleCoverUpload(e)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      ) : (
                        <label className="rounded-xl border border-dashed border-[#E7E5DF] dark:border-white/15 bg-white/60 dark:bg-[#16181C]/60 px-4 py-4 flex items-center justify-between gap-3 cursor-pointer hover:border-[#315BDB]/60 studio-transition">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-[#315BDB]/10 text-[#315BDB] dark:text-[#7D9CF4] flex items-center justify-center shrink-0">
                              <ImagePlus className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[0.875rem] font-medium text-[#24262B] dark:text-[#F6F3ED]">
                                Upload your own cover image
                              </div>
                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                Optional &middot; PNG, JPG, or WEBP up to 10 MB
                              </div>
                            </div>
                          </div>
                          <span className="text-[0.8125rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4] whitespace-nowrap shrink-0">
                            Choose file
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => void handleCoverUpload(e)}
                            className="sr-only"
                          />
                        </label>
                      )}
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] focus:border-[#315BDB] focus:outline-none"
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
                                : 'creovio-glass-subtle hover:border-[#315BDB]/50'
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

                  <div className="lg:col-span-4 creovio-glass rounded-2xl p-5 space-y-3">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                      3D Discipline Preview
                    </div>
                    <EmptyStage3D variant={category} height={170} />
                    <div className="space-y-1 pt-2 border-t border-[#E7E5DF]/70 dark:border-white/10">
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
                    <div className="creovio-glass rounded-xl p-5 space-y-4">
                      <div className="text-[0.875rem] font-semibold">Quick Add Client</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={newClientName}
                          onChange={(e) => setNewClientName(e.target.value)}
                          placeholder="Full name *"
                          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                        />
                        <input
                          type="email"
                          value={newClientEmail}
                          onChange={(e) => setNewClientEmail(e.target.value)}
                          placeholder="Email address *"
                          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={newClientCompany}
                          onChange={(e) => setNewClientCompany(e.target.value)}
                          placeholder="Company name (optional)"
                          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
                        />
                        <input
                          type="tel"
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          placeholder="Phone number (optional)"
                          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#1E2025] px-3 py-2 text-[0.9375rem] focus:outline-none"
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
                      className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 pl-10 pr-4 py-2.5 text-[0.9375rem] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => setSelectedClientId(null)}
                      className={`text-left rounded-xl border p-3.5 studio-transition ${
                        selectedClientId === null
                          ? 'border-[#315BDB] bg-[#315BDB] text-white'
                          : 'creovio-glass-subtle'
                      }`}
                    >
                      <div className="text-[0.875rem] font-semibold">Assign Client Later</div>
                      <div
                        className={`text-[0.75rem] font-medium leading-[1.35] mt-0.5 ${
                          selectedClientId === null ? 'text-white/80' : 'text-[#5B5F68] dark:text-[#9397A1]'
                        }`}
                      >
                        Share directly via client guest link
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
                              : 'creovio-glass-subtle hover:border-[#315BDB]/50'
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3 py-2.5 text-[0.9375rem] focus:outline-none"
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3 py-2.5 text-[0.9375rem] focus:outline-none"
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
                        className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] focus:outline-none tabular-nums"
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
                      className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white/85 dark:bg-[#16181C]/85 px-3.5 py-2.5 text-[0.9375rem] focus:outline-none"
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
                                  : 'border-[#E7E5DF] dark:border-white/15 bg-white/80 dark:bg-[#16181C]/80'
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

              {/* STEP 5: CLIENT DELIVERABLES UPLOAD */}
              {step === 5 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      5. Attach Deliverable Files for Your Client
                    </h3>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                      Add images, videos, PDFs, design files, or ZIP packages now so your client can download them right away from the shareable link.
                    </p>
                  </div>

                  {/* Frosted Glass Upload Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDeliverablesDrop}
                    className={`creovio-glass rounded-2xl border-2 border-dashed p-7 sm:p-9 text-center space-y-3 studio-transition ${
                      dragActive
                        ? 'border-[#315BDB] bg-[#315BDB]/10'
                        : 'border-[#315BDB]/35 dark:border-white/20'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[#315BDB] dark:text-[#9BB4FF] flex items-center justify-center mx-auto">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[0.9375rem] font-semibold">
                        Drag &amp; drop client deliverable files here
                      </p>
                      <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Supports RAW/JPG/PNG/WEBP, MP4/MOV, PDF, PSD/AI/FIG, and ZIP archives. Stored untouched with SHA-256 checksums.
                      </p>
                    </div>
                    <div className="pt-1">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={handleDeliverablesInput}
                        className="sr-only"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={<Plus className="w-4 h-4" />}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Browse Deliverable Files
                      </Button>
                    </div>
                  </div>

                  {/* Queued Deliverable Files List */}
                  {queuedFiles.length > 0 && (
                    <div className="creovio-glass-subtle rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[0.875rem] font-semibold tabular-nums">
                          {queuedFiles.length} deliverable{queuedFiles.length === 1 ? '' : 's'} queued ({formatBytes(totalQueuedBytes)})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            for (const q of queuedFiles) {
                              if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
                            }
                            setQueuedFiles([]);
                          }}
                          className="text-[0.75rem] font-medium text-[#9A4229] dark:text-[#F5B5A2] hover:underline"
                        >
                          Clear all
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                        {queuedFiles.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-3 rounded-xl border border-[#E7E5DF]/80 dark:border-white/10 bg-white/80 dark:bg-[#16181C]/80 p-2.5"
                          >
                            <div className="w-11 h-11 rounded-lg bg-[#F6F3ED] dark:bg-[#1E2025] border border-[#E7E5DF] dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                              {item.previewUrl ? (
                                <img
                                  src={item.previewUrl}
                                  alt={item.file.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                renderDeliverableFileIcon(item.file.type)
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-[0.8125rem] font-semibold truncate">
                                {item.file.name}
                              </div>
                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                {formatBytes(item.file.size)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeQueuedFile(item.id)}
                              aria-label={`Remove ${item.file.name}`}
                              className="p-1.5 rounded-lg text-[#5B5F68] hover:text-[#9A4229] hover:bg-[#D77B60]/12 studio-transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Client Download Access Toggle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setAllowImmediateDownload(true)}
                      className={`text-left rounded-xl border p-4 studio-transition ${
                        allowImmediateDownload
                          ? 'border-[#315BDB] bg-[#315BDB] text-white'
                          : 'creovio-glass-subtle hover:border-[#315BDB]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-[0.9375rem] font-semibold">
                        <Unlock className="w-4 h-4" />
                        <span>Allow Immediate Client Download</span>
                      </div>
                      <p
                        className={`text-[0.8125rem] mt-1 leading-[1.45] ${
                          allowImmediateDownload ? 'text-white/85' : 'text-[#5B5F68] dark:text-[#9397A1]'
                        }`}
                      >
                        Clients opening the shareable link can preview and download originals right away without signing up.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAllowImmediateDownload(false)}
                      className={`text-left rounded-xl border p-4 studio-transition ${
                        !allowImmediateDownload
                          ? 'border-[#315BDB] bg-[#315BDB] text-white'
                          : 'creovio-glass-subtle hover:border-[#315BDB]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-[0.9375rem] font-semibold">
                        <Lock className="w-4 h-4" />
                        <span>Unlock After Client Approval</span>
                      </div>
                      <p
                        className={`text-[0.8125rem] mt-1 leading-[1.45] ${
                          !allowImmediateDownload ? 'text-white/85' : 'text-[#5B5F68] dark:text-[#9397A1]'
                        }`}
                      >
                        Clients preview deliverables first; bit-identical originals unlock once approval or payment is verified.
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 6 */}
              {step === 6 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      6. Select a Presentation Template
                    </h3>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                      Templates organize how your client presentation renders and automatically adapt to your uploaded media. Recommended for{' '}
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
                              : 'creovio-glass-subtle hover:border-[#315BDB]/50'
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

              {/* STEP 7 */}
              {step === 7 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      7. Review &amp; Create Project
                    </h3>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                      Confirm project parameters, deliverables, and share link generation before finalizing setup.
                    </p>
                  </div>

                  <div className="creovio-glass rounded-2xl overflow-hidden">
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
                            {selectedClient ? selectedClient.full_name : 'Shareable Link (No Sign-Up)'}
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
                          <span className="text-[#5B5F68] dark:text-[#9397A1]">Deliverables Attached</span>
                          <span className="font-semibold tabular-nums">
                            {queuedFiles.length} file{queuedFiles.length === 1 ? '' : 's'}
                            {queuedFiles.length > 0 ? ` (${formatBytes(totalQueuedBytes)})` : ''}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#5B5F68] dark:text-[#9397A1]">Client Downloads</span>
                          <span className="font-semibold">
                            {allowImmediateDownload ? 'Immediate Download' : 'After Approval'}
                          </span>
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
                      </div>
                    </div>
                  </div>

                  {/* Auto-Publish & Share Link Toggle */}
                  <label className="creovio-glass-subtle rounded-xl p-4 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={publishAndShareOnCreate}
                      onChange={(e) => setPublishAndShareOnCreate(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded accent-[#315BDB]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-[0.875rem] font-semibold">
                        Publish presentation &amp; generate shareable client link immediately
                      </div>
                      <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Displays your ready-to-share client link as soon as project setup finishes so clients can view and download deliverables right away.
                      </p>
                    </div>
                  </label>

                  {/* Live Creation & Upload Progress */}
                  {submitting && (
                    <div className="creovio-glass rounded-xl p-4 space-y-3">
                      <div className="flex items-center gap-2 text-[0.875rem] font-semibold text-[#315BDB] dark:text-[#9BB4FF]">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{progressStage || 'Finalizing project setup...'}</span>
                      </div>
                      {uploadQueue.length > 0 && (
                        <div className="space-y-2">
                          {uploadQueue.map((item) => (
                            <div key={item.localId} className="space-y-1">
                              <div className="flex items-center justify-between text-[0.75rem]">
                                <span className="truncate font-medium">{item.file.name}</span>
                                <span className="tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                                  {item.status === 'completed'
                                    ? 'Uploaded'
                                    : item.status === 'failed'
                                      ? item.errorMessage || 'Failed'
                                      : item.status === 'hashing'
                                        ? `Hashing ${item.hashProgress}%`
                                        : `${item.uploadProgress}%`}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    item.status === 'failed' ? 'bg-[#D77B60]' : 'bg-[#315BDB]'
                                  }`}
                                  style={{
                                    width: `${
                                      item.status === 'completed'
                                        ? 100
                                        : Math.max(8, item.uploadProgress || item.hashProgress)
                                    }%`,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="relative z-10 flex items-center justify-between px-6 py-4 border-t border-[#E7E5DF]/80 dark:border-white/10 bg-white/75 dark:bg-[#16181C]/75 backdrop-blur-xl">
          {setupResult ? (
            <>
              <Button variant="outline" onClick={resetWizardState}>
                Create Another Project
              </Button>
              <div className="flex items-center gap-2.5">
                {setupResult.guestUrl && (
                  <Button
                    variant="secondary"
                    icon={<Download className="w-3.5 h-3.5" />}
                    onClick={() => void copyToClipboard('footer', setupResult.guestUrl!)}
                  >
                    {copiedLinkKey === 'footer' ? 'Link Copied!' : 'Copy Client Link'}
                  </Button>
                )}
                <Button variant="primary" icon={<Check className="w-3.5 h-3.5" />} onClick={onClose}>
                  Open Project in Studio
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                icon={<ArrowLeft className="w-3.5 h-3.5" />}
                disabled={submitting}
                onClick={() => (step === 1 ? onClose() : setStep((s) => s - 1))}
              >
                {step === 1 ? 'Cancel' : 'Back'}
              </Button>

              {step < STEPS.length ? (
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
                  {submitting
                    ? 'Setting Up Project...'
                    : publishAndShareOnCreate
                      ? 'Create Project & Get Link'
                      : 'Create Project'}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
