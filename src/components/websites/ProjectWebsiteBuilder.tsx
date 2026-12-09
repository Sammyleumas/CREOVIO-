import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Unlock,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CreativeFileCategory,
  FileFolderRecord,
  ProjectFileRecord,
  ProjectRecord,
  UploadQueueItem,
} from '../../types/database';
import type {
  ProjectWebsiteRecord,
  PublicWebsitePayload,
  WebsiteBrandProfile,
  WebsiteLayoutSettings,
  WebsiteMediaRecord,
  WebsiteMediaRole,
  WebsitePublicationLogRecord,
  WebsiteSectionRecord,
  WebsiteSeoSettings,
  WebsiteTemplateType,
  WebsiteThemeSettings,
} from '../../types/websiteBuilder';
import {
  ALL_TEMPLATE_BLUEPRINTS,
  TEMPLATE_BLUEPRINTS,
  TEMPLATE_THEME_PRESETS,
  buildDefaultWebsiteMeta,
  createClientSlugCandidate,
  mapSectionsOnTemplateSwitch,
  resolveTemplateTypeFromCategory,
  validateSlugClient,
} from '../../lib/websiteTemplates';
import {
  attachWebsiteMedia,
  checkWebsiteSlugAvailability,
  fetchProjectWebsiteBundle,
  initializeProjectWebsite,
  publishProjectWebsite,
  removeWebsiteMedia,
  saveProjectWebsiteDraft,
  saveProjectWebsiteSections,
  switchProjectWebsiteTemplate,
  unpublishProjectWebsite,
} from '../../lib/websiteApi';
import { fetchProjectFiles, fetchSignedPreviewUrl } from '../../lib/storageApi';
import {
  fetchProjectDeliverySettings,
  updateProjectDeliverySettings,
} from '../../lib/deliveryApi';
import type {
  DownloadPermissionMode,
  ProjectDownloadSettingsRecord,
} from '../../types/delivery';
import { createInitialQueueItem, executeQueuedFileUpload } from '../../lib/fileUploadEngine';
import { ProjectWebsiteRenderer } from './ProjectWebsiteRenderer';
import { WebsiteSectionEditor } from './WebsiteSectionEditor';
import { TemplatePreviewVisual } from './TemplatePreviewVisual';
import { ConfirmDialog } from '../common/ConfirmDialog';

type BuilderPanel =
  | 'overview'
  | 'templates'
  | 'content'
  | 'sections'
  | 'design'
  | 'media'
  | 'seo'
  | 'preview'
  | 'publishing';

interface ProjectWebsiteBuilderProps {
  project: ProjectRecord;
  studioName?: string;
  contactEmail?: string;
  websiteUrl?: string;
  accessToken: string;
  onBack: () => void;
  onWebsiteUpdated?: () => void;
  onOpenSetupGuide?: () => void;
}

const MEDIA_ROLE_OPTIONS: Array<{ value: WebsiteMediaRole; label: string }> = [
  { value: 'hero', label: 'Hero Cover Visual' },
  { value: 'gallery', label: 'Gallery Plate / Design' },
  { value: 'video', label: 'Screening Video File' },
  { value: 'poster', label: 'Video Poster Frame' },
  { value: 'bts', label: 'Behind-the-Scenes Still' },
  { value: 'mockup', label: 'Product / Stationery Mockup' },
  { value: 'before_image', label: 'Before Comparison Image' },
  { value: 'after_image', label: 'After Comparison Image' },
  { value: 'logo_primary', label: 'Brand Primary Logo' },
  { value: 'logo_secondary', label: 'Brand Secondary Variation' },
  { value: 'brand_mark', label: 'Brand Mark / Monogram' },
  { value: 'brand_pattern', label: 'Brand Pattern Motif' },
  { value: 'brand_guideline', label: 'Brand Guidelines Document' },
  { value: 'screenshot', label: 'Web UI Screenshot' },
  { value: 'handover_doc', label: 'Handover / Spec Document' },
  { value: 'social_og', label: 'Social Share Image (OG)' },
];

function resolveSmartMediaRole(
  file: Pick<ProjectFileRecord, 'original_filename' | 'display_name' | 'mime_type' | 'file_extension' | 'file_category'>,
  templateType: WebsiteTemplateType,
  existingRoles: Set<WebsiteMediaRole>
): WebsiteMediaRole {
  const mime = (file.mime_type || '').toLowerCase();
  const ext = (file.file_extension || '').toLowerCase();
  const name = `${file.display_name || ''} ${file.original_filename || ''}`.toLowerCase();

  if (mime.startsWith('video/') || file.file_category === 'videography') {
    return 'video';
  }
  if (mime === 'application/pdf' || ['pdf', 'doc', 'docx'].includes(ext)) {
    return templateType === 'brand_identity' ? 'brand_guideline' : 'handover_doc';
  }

  const isImage =
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(ext);
  if (!isImage) {
    return 'handover_doc';
  }

  if (name.includes('before')) return 'before_image';
  if (name.includes('after')) return 'after_image';
  if (name.includes('bts') || name.includes('behind')) return 'bts';

  if (templateType === 'brand_identity') {
    if (name.includes('logo') || name.includes('wordmark')) {
      if (!existingRoles.has('logo_primary')) return 'logo_primary';
      if (!existingRoles.has('logo_secondary')) return 'logo_secondary';
      return 'brand_mark';
    }
    if (name.includes('mark') || name.includes('icon') || name.includes('monogram')) {
      return 'brand_mark';
    }
    if (name.includes('pattern')) return 'brand_pattern';
    if (!existingRoles.has('logo_primary')) return 'logo_primary';
    return 'mockup';
  }

  if (templateType === 'videography') {
    if (!existingRoles.has('poster')) return 'poster';
    return 'bts';
  }

  if (templateType === 'web_design_dev') {
    if (!existingRoles.has('hero')) return 'hero';
    return 'screenshot';
  }

  if (templateType === 'graphic_design') {
    if (name.includes('mockup') || name.includes('mock')) return 'mockup';
    if (!existingRoles.has('hero')) return 'hero';
    return 'gallery';
  }

  // photography default
  if (!existingRoles.has('hero')) return 'hero';
  return 'gallery';
}

export function ProjectWebsiteBuilder({
  project,
  studioName,
  contactEmail,
  websiteUrl,
  accessToken,
  onBack,
  onWebsiteUpdated,
  onOpenSetupGuide,
}: ProjectWebsiteBuilderProps) {
  const [activePanel, setActivePanel] = useState<BuilderPanel>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Persistent website state
  const [website, setWebsite] = useState<ProjectWebsiteRecord | null>(null);
  const [sections, setSections] = useState<WebsiteSectionRecord[]>([]);
  const [media, setMedia] = useState<WebsiteMediaRecord[]>([]);
  const [logs, setLogs] = useState<WebsitePublicationLogRecord[]>([]);

  // Initial setup template choice (when status === 'not_created')
  const [initialTemplate, setInitialTemplate] = useState<WebsiteTemplateType>(() =>
    resolveTemplateTypeFromCategory(project.template_category)
  );
  const [previewTemplateModal, setPreviewTemplateModal] = useState<WebsiteTemplateType | null>(null);
  const [pendingSwitchTemplate, setPendingSwitchTemplate] = useState<WebsiteTemplateType | null>(
    null
  );

  // Editable draft state
  const [websiteTitle, setWebsiteTitle] = useState(project.title);
  const [websiteDescription, setWebsiteDescription] = useState(project.description || '');
  const [slug, setSlug] = useState(() => createClientSlugCandidate(project.title));
  const [slugStatus, setSlugStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    reason: string | null;
  }>({ checking: false, available: null, reason: null });

  const [themeSettings, setThemeSettings] = useState<WebsiteThemeSettings>(
    () => TEMPLATE_THEME_PRESETS[resolveTemplateTypeFromCategory(project.template_category)]
  );
  const [layoutSettings, setLayoutSettings] = useState<WebsiteLayoutSettings>(
    () => TEMPLATE_BLUEPRINTS[resolveTemplateTypeFromCategory(project.template_category)].defaultLayout
  );
  const [seoSettings, setSeoSettings] = useState<WebsiteSeoSettings>(() =>
    buildDefaultWebsiteMeta({
      projectTitle: project.title,
      projectDescription: project.description || '',
      studioName,
      contactEmail,
      websiteUrl,
      templateType: resolveTemplateTypeFromCategory(project.template_category),
    }).seo
  );
  const [brandProfile, setBrandProfile] = useState<WebsiteBrandProfile>(() =>
    buildDefaultWebsiteMeta({
      projectTitle: project.title,
      projectDescription: project.description || '',
      studioName,
      contactEmail,
      websiteUrl,
      templateType: resolveTemplateTypeFromCategory(project.template_category),
    }).brandProfile
  );

  // Sections UI state
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(null);
  const [dragSectionId, setDragSectionId] = useState<string | null>(null);

  // Media Library integration state
  const [projectFiles, setProjectFiles] = useState<ProjectFileRecord[]>([]);
  const [projectFolders, setProjectFolders] = useState<FileFolderRecord[]>([]);
  const [loadingProjectFiles, setLoadingProjectFiles] = useState(false);
  const [mediaCategoryFilter, setMediaCategoryFilter] = useState<'all' | CreativeFileCategory>('all');
  const [mediaFolderFilter, setMediaFolderFilter] = useState<string>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [selectedRole, setSelectedRole] = useState<WebsiteMediaRole>('gallery');
  const [selectedSectionBind, setSelectedSectionBind] = useState<string>('');
  const [attachCaption, setAttachCaption] = useState('');
  const [showAdvancedBinding, setShowAdvancedBinding] = useState(false);
  const [vaultThumbnails, setVaultThumbnails] = useState<Record<string, string>>({});
  const [quickUploads, setQuickUploads] = useState<UploadQueueItem[]>([]);
  const [autoAttaching, setAutoAttaching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview state
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [fullscreenPreviewOpen, setFullscreenPreviewOpen] = useState(false);

  // Publish state
  const [publishNotes, setPublishNotes] = useState('');
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);

  // Public Slug Deliverable Download policy state
  const [deliverySettings, setDeliverySettings] = useState<ProjectDownloadSettingsRecord | null>(null);
  const [savingDeliveryAccess, setSavingDeliveryAccess] = useState(false);

  const hydrateFromBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof fetchProjectWebsiteBundle>>['data']) => {
      if (!bundle || !bundle.website) {
        setWebsite(null);
        setSections([]);
        setMedia([]);
        setLogs([]);
        return;
      }
      const w = bundle.website;
      setWebsite(w);
      setSections(bundle.sections || []);
      setMedia(bundle.media || []);
      setLogs(bundle.publicationLogs || []);
      setWebsiteTitle(w.website_title);
      setWebsiteDescription(w.website_description || '');
      setSlug(w.slug);

      const fallbackMeta = buildDefaultWebsiteMeta({
        projectTitle: project.title,
        projectDescription: project.description || '',
        studioName,
        contactEmail,
        websiteUrl,
        templateType: w.template_type,
      });

      setThemeSettings({ ...fallbackMeta.theme, ...(w.theme_settings || {}) });
      setLayoutSettings({ ...fallbackMeta.layout, ...(w.layout_settings || {}) });
      setSeoSettings({ ...fallbackMeta.seo, ...(w.seo_settings || {}) });
      setBrandProfile({ ...fallbackMeta.brandProfile, ...(w.brand_profile || {}) });

      if (bundle.sections?.length && !expandedSectionId) {
        setExpandedSectionId(bundle.sections[0].id);
      }
    },
    [contactEmail, expandedSectionId, project.description, project.title, studioName, websiteUrl]
  );

  const loadWebsiteBundle = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchProjectWebsiteBundle(accessToken, project.id);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (res.data) {
      hydrateFromBundle(res.data);
    }
  }, [accessToken, hydrateFromBundle, project.id]);

  const loadVaultFiles = useCallback(async () => {
    setLoadingProjectFiles(true);
    const res = await fetchProjectFiles(accessToken, project.id);
    setLoadingProjectFiles(false);
    if (res.data) {
      setProjectFiles(res.data.files || []);
      setProjectFolders(res.data.folders || []);
    }
  }, [accessToken, project.id]);

  const loadDeliverySettings = useCallback(async () => {
    const res = await fetchProjectDeliverySettings(accessToken, project.id);
    if (res.data?.projectSettings) {
      setDeliverySettings(res.data.projectSettings);
    }
  }, [accessToken, project.id]);

  useEffect(() => {
    void loadWebsiteBundle();
    void loadVaultFiles();
    void loadDeliverySettings();
  }, [loadDeliverySettings, loadVaultFiles, loadWebsiteBundle]);

  const handleUpdatePublicDownloadPolicy = async (
    mode: DownloadPermissionMode,
    zipEnabledOverride?: boolean
  ) => {
    setSavingDeliveryAccess(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const downloadsEnabled = mode !== 'disabled';
      const approvalRequired =
        mode === 'approval_required' || mode === 'approval_and_payment_required';
      const paymentRequired =
        mode === 'payment_required' || mode === 'approval_and_payment_required';
      const zipDownloadEnabled =
        zipEnabledOverride !== undefined
          ? zipEnabledOverride
          : deliverySettings?.zip_download_enabled ?? true;

      const res = await updateProjectDeliverySettings(accessToken, project.id, {
        downloadsEnabled,
        defaultPermissionMode: mode,
        approvalRequired,
        paymentRequired,
        zipDownloadEnabled,
        defaultExpiration: deliverySettings?.default_expiration ?? null,
        deliveryInstructions: deliverySettings?.delivery_instructions ?? null,
        paymentAmountKobo: deliverySettings?.payment_amount_kobo ?? 0,
        paymentCurrency: deliverySettings?.payment_currency ?? 'NGN',
        paymentDescription: deliverySettings?.payment_description ?? null,
        syncVisibleFiles: true,
      });

      if (res.error || !res.data?.projectSettings) {
        setErrorMsg(res.error || 'Could not update deliverable download policy.');
        return;
      }

      setDeliverySettings(res.data.projectSettings);
      setInfoMsg(
        mode === 'always_available'
          ? `Direct deliverable & ZIP downloads are now enabled on /p/${slug}.`
          : mode === 'disabled'
            ? `Public deliverable downloads paused on /p/${slug}.`
            : `Updated /p/${slug} deliverable download mode to "${mode.replace(/_/g, ' ')}".`
      );
    } finally {
      setSavingDeliveryAccess(false);
    }
  };

  const smartAttachFiles = useCallback(
    async (
      filesToAttach: ProjectFileRecord[],
      templateType: WebsiteTemplateType,
      existingMediaList: WebsiteMediaRecord[]
    ): Promise<WebsiteMediaRecord[]> => {
      const existingFileIds = new Set(existingMediaList.map((m) => m.file_id));
      const existingRoles = new Set<WebsiteMediaRole>(
        existingMediaList.map((m) => m.media_role)
      );
      const newlyAttached: WebsiteMediaRecord[] = [];

      for (const file of filesToAttach) {
        if (existingFileIds.has(file.id)) continue;
        const mime = (file.mime_type || '').toLowerCase();
        const ext = (file.file_extension || '').toLowerCase();
        const isVisualOrVideoOrPdf =
          mime.startsWith('image/') ||
          mime.startsWith('video/') ||
          mime === 'application/pdf' ||
          ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg', 'mp4', 'webm', 'mov', 'pdf'].includes(ext);
        if (!isVisualOrVideoOrPdf) continue;

        const role = resolveSmartMediaRole(file, templateType, existingRoles);
        const res = await attachWebsiteMedia(accessToken, project.id, {
          fileId: file.id,
          mediaRole: role,
          sectionId: null,
        });
        if (res.mediaItem) {
          existingFileIds.add(file.id);
          existingRoles.add(role);
          newlyAttached.push(res.mediaItem);
        }
      }
      return newlyAttached;
    },
    [accessToken, project.id]
  );

  const handleInitializeWebsite = async (chosenTemplate: WebsiteTemplateType) => {
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const blueprint = TEMPLATE_BLUEPRINTS[chosenTemplate];
      const meta = buildDefaultWebsiteMeta({
        projectTitle: project.title,
        projectDescription: project.description || '',
        studioName,
        contactEmail,
        websiteUrl,
        templateType: chosenTemplate,
      });
      const defaultSections = blueprint.createDefaultSections(
        project.title,
        project.description || ''
      );

      const res = await initializeProjectWebsite(accessToken, project.id, {
        templateType: chosenTemplate,
        websiteTitle: project.title,
        websiteDescription: project.description || '',
        slug: createClientSlugCandidate(project.title),
        themeSettings: meta.theme,
        layoutSettings: meta.layout,
        seoSettings: meta.seo,
        brandProfile: meta.brandProfile,
        sections: defaultSections,
      });

      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not initialize project website.');
        return;
      }

      hydrateFromBundle(res.data);

      // Automatically populate the template with uploaded project work so it works out of the box
      const existingMedia = res.data.media || [];
      let attachedCount = 0;
      if (projectFiles.length > 0 && existingMedia.length === 0) {
        const added = await smartAttachFiles(
          projectFiles.slice(0, 12),
          chosenTemplate,
          existingMedia
        );
        if (added.length > 0) {
          setMedia((prev) => [...prev, ...added]);
          attachedCount = added.length;
        }
      }

      setInfoMsg(
        attachedCount > 0
          ? `Created "${blueprint.name}" and automatically connected ${attachedCount} uploaded file${attachedCount === 1 ? '' : 's'} to fit your work.`
          : `Initialized "${blueprint.name}" draft for ${project.title}.`
      );
      setActivePanel('overview');
      onWebsiteUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraftAll = async (markReady = false) => {
    if (!website) return;
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);

    const clientSlugErr = validateSlugClient(slug);
    if (clientSlugErr) {
      setSaving(false);
      setErrorMsg(clientSlugErr);
      return;
    }

    try {
      const [draftRes, secRes] = await Promise.all([
        saveProjectWebsiteDraft(accessToken, project.id, {
          websiteTitle,
          websiteDescription,
          slug: slug.trim().toLowerCase(),
          ...(markReady && website.website_status !== 'published'
            ? { websiteStatus: 'ready_to_publish' as const }
            : {}),
          themeSettings,
          layoutSettings,
          seoSettings,
          brandProfile,
        }),
        saveProjectWebsiteSections(accessToken, project.id, sections),
      ]);

      if (draftRes.error) {
        setErrorMsg(draftRes.error);
        return;
      }
      if (secRes.error) {
        setErrorMsg(secRes.error);
        return;
      }
      if (draftRes.website) setWebsite(draftRes.website);
      if (secRes.sections) setSections(secRes.sections);

      setInfoMsg(
        markReady
          ? 'Draft saved and marked Ready to Publish.'
          : 'All website settings, styles, and sections saved as draft.'
      );
      onWebsiteUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmTemplateSwitch = async () => {
    if (!website || !pendingSwitchTemplate) return;
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const targetBlueprint = TEMPLATE_BLUEPRINTS[pendingSwitchTemplate];
      const mappedSections = mapSectionsOnTemplateSwitch(
        sections,
        pendingSwitchTemplate,
        websiteTitle || project.title,
        websiteDescription || project.description || ''
      );

      const res = await switchProjectWebsiteTemplate(accessToken, project.id, {
        templateType: pendingSwitchTemplate,
        themeSettings: targetBlueprint.defaultTheme,
        layoutSettings: targetBlueprint.defaultLayout,
        sections: mappedSections,
      });

      if (res.error || !res.website) {
        setErrorMsg(res.error || 'Template switch failed.');
        return;
      }

      setWebsite(res.website);
      setThemeSettings(targetBlueprint.defaultTheme);
      setLayoutSettings(targetBlueprint.defaultLayout);
      setSections(res.sections ?? mappedSections);
      setPendingSwitchTemplate(null);
      setInfoMsg(
        `Switched template to "${targetBlueprint.name}". Project files and compatible copy were preserved.`
      );
      onWebsiteUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  const handleCheckSlug = async (candidate: string) => {
    const clean = candidate.trim().toLowerCase();
    setSlug(clean);
    const localErr = validateSlugClient(clean);
    if (localErr) {
      setSlugStatus({ checking: false, available: false, reason: localErr });
      return;
    }
    setSlugStatus({ checking: true, available: null, reason: null });
    const res = await checkWebsiteSlugAvailability(accessToken, project.id, clean);
    setSlugStatus({
      checking: false,
      available: res.available,
      reason: res.reason ?? null,
    });
  };

  const handleAttachProjectFile = async (
    fileId: string,
    overrideRole?: WebsiteMediaRole
  ) => {
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const roleToUse = overrideRole || selectedRole;
      const res = await attachWebsiteMedia(accessToken, project.id, {
        fileId,
        mediaRole: roleToUse,
        sectionId: overrideRole ? null : selectedSectionBind || null,
        caption: attachCaption.trim() || undefined,
      });
      if (res.error || !res.mediaItem) {
        setErrorMsg(res.error || 'Could not attach file to website.');
        return;
      }
      setMedia((prev) => [...prev, res.mediaItem!]);
      setAttachCaption('');
      setInfoMsg(
        `Added work as "${roleToUse.replace(/_/g, ' ')}" (original remains untouched).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAutoAttachAllUnlinked = async () => {
    if (!website) return;
    setAutoAttaching(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const attachedIds = new Set(media.map((m) => m.file_id));
      const candidates = projectFiles.filter((f) => !attachedIds.has(f.id)).slice(0, 16);
      if (candidates.length === 0) {
        setInfoMsg('All eligible project files are already linked to this website.');
        return;
      }
      const added = await smartAttachFiles(candidates, website.template_type, media);
      if (added.length > 0) {
        setMedia((prev) => [...prev, ...added]);
        setInfoMsg(
          `Automatically matched and placed ${added.length} uploaded file${added.length === 1 ? '' : 's'} into the template.`
        );
      } else {
        setInfoMsg('No eligible image, video, or PDF files found to auto-attach.');
      }
    } finally {
      setAutoAttaching(false);
    }
  };

  const handleQuickUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !website) return;
    const files = Array.from(fileList);
    setErrorMsg(null);
    setInfoMsg(null);

    const newItems = files.map((file) =>
      createInitialQueueItem({
        file,
        projectId: project.id,
        workspaceId: project.workspace_id,
        folderId: null,
      })
    );
    setQuickUploads((prev) => [...newItems, ...prev]);

    const uploadedFileIds: string[] = [];
    for (const item of newItems) {
      const controller = new AbortController();
      let resolvedFileId: string | null = null;
      await executeQueuedFileUpload(item, {
        accessToken,
        abortController: controller,
        onUpdate: (localId, patch) => {
          if (patch.fileId) resolvedFileId = patch.fileId;
          setQuickUploads((prev) =>
            prev.map((q) => (q.localId === localId ? { ...q, ...patch } : q))
          );
        },
        onCompleted: () => {
          if (resolvedFileId) uploadedFileIds.push(resolvedFileId);
        },
      });
    }

    const vaultRes = await fetchProjectFiles(accessToken, project.id);
    if (vaultRes.data) {
      const latestFiles = vaultRes.data.files || [];
      setProjectFiles(latestFiles);
      setProjectFolders(vaultRes.data.folders || []);
      const uploadedRecords = latestFiles.filter((f) => uploadedFileIds.includes(f.id));
      if (uploadedRecords.length > 0) {
        const added = await smartAttachFiles(uploadedRecords, website.template_type, media);
        if (added.length > 0) {
          setMedia((prev) => [...prev, ...added]);
          setInfoMsg(
            `Uploaded and placed ${added.length} file${added.length === 1 ? '' : 's'} into your template.`
          );
        }
      }
    }
  };

  const handleRemoveWebsiteMedia = async (mediaId: string) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await removeWebsiteMedia(accessToken, project.id, mediaId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setMedia((prev) => prev.filter((m) => m.id !== mediaId));
      setInfoMsg('Removed file reference from website presentation (vault file intact).');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!website) return;
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      // Save latest draft & sections right before publishing so live snapshot includes latest changes
      const [draftRes, secRes] = await Promise.all([
        saveProjectWebsiteDraft(accessToken, project.id, {
          websiteTitle,
          websiteDescription,
          slug: slug.trim().toLowerCase(),
          themeSettings,
          layoutSettings,
          seoSettings,
          brandProfile,
        }),
        saveProjectWebsiteSections(accessToken, project.id, sections),
      ]);
      if (draftRes.error) {
        setErrorMsg(draftRes.error);
        return;
      }
      if (secRes.error) {
        setErrorMsg(secRes.error);
        return;
      }

      const res = await publishProjectWebsite(accessToken, project.id, publishNotes.trim() || undefined);
      if (res.error || !res.website) {
        setErrorMsg(res.error || 'Publishing failed.');
        return;
      }
      setWebsite(res.website);
      if (res.publicationLogs) setLogs(res.publicationLogs);
      setPublishNotes('');
      setInfoMsg(
        `Website published live (v${res.website.publication_version}) at ${window.location.origin}/p/${res.website.slug}`
      );
      onWebsiteUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async () => {
    if (!website) return;
    setSaving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await unpublishProjectWebsite(accessToken, project.id);
      if (res.error || !res.website) {
        setErrorMsg(res.error || 'Could not unpublish website.');
        return;
      }
      setWebsite(res.website);
      if (res.publicationLogs) setLogs(res.publicationLogs);
      setInfoMsg('Website unpublished. Public visitors now see an unavailable page.');
      onWebsiteUpdated?.();
    } finally {
      setSaving(false);
    }
  };

  // Sections helpers
  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setSections(copy.map((s, i) => ({ ...s, sort_order: i })));
  };

  const handleDropSection = (targetId: string) => {
    if (!dragSectionId || dragSectionId === targetId) return;
    const fromIdx = sections.findIndex((s) => s.id === dragSectionId);
    const toIdx = sections.findIndex((s) => s.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const copy = [...sections];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setSections(copy.map((s, i) => ({ ...s, sort_order: i })));
    setDragSectionId(null);
  };

  const duplicateSection = (sec: WebsiteSectionRecord, idx: number) => {
    const cloned: WebsiteSectionRecord = {
      ...sec,
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sec-copy-${Date.now().toString(36)}`,
      section_title: `${sec.section_title} (Copy)`,
      section_content: JSON.parse(JSON.stringify(sec.section_content || {})),
    };
    const next = [...sections];
    next.splice(idx + 1, 0, cloned);
    setSections(next.map((s, i) => ({ ...s, sort_order: i })));
  };

  const addSectionFromCatalog = (sectionType: string) => {
    const templateType = website?.template_type || initialTemplate;
    const catalogItem = TEMPLATE_BLUEPRINTS[templateType].availableSectionTypes.find(
      (s) => s.sectionType === sectionType
    );
    if (!catalogItem) return;
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sec-new-${Date.now().toString(36)}`;
    const next: WebsiteSectionRecord = {
      id: newId,
      section_type: catalogItem.sectionType,
      section_title: catalogItem.label,
      section_content: JSON.parse(JSON.stringify(catalogItem.defaultContent)),
      display_settings: {},
      is_visible: true,
      sort_order: sections.length,
    };
    setSections((prev) => [...prev, next]);
    setExpandedSectionId(newId);
  };

  // Build live preview payload directly from current unsaved builder state
  const livePreviewPayload: PublicWebsitePayload = useMemo(() => {
    const activeTpl = website?.template_type || previewTemplateModal || initialTemplate;
    return {
      slug,
      template_type: activeTpl,
      website_title: websiteTitle || project.title,
      website_description: websiteDescription || project.description || '',
      theme_settings: themeSettings,
      layout_settings: layoutSettings,
      seo_settings: seoSettings,
      brand_profile: brandProfile,
      published_at: website?.last_published_at || null,
      publication_version: website?.publication_version || 0,
      studio: {
        name: brandProfile.studioName || studioName || 'CREOVIO Studio',
        logo_url: null,
        contact_email: brandProfile.contactEmail || contactEmail || null,
        website_url: brandProfile.contactWebsite || websiteUrl || null,
      },
      project: {
        title: project.title,
        description: project.description || '',
        client_name: project.client?.full_name || null,
        cover_image_url: project.cover_image_url || null,
      },
      sections:
        website?.template_type === activeTpl && sections.length > 0
          ? sections
          : TEMPLATE_BLUEPRINTS[activeTpl].createDefaultSections(
              project.title,
              project.description || ''
            ),
      media,
    };
  }, [
    brandProfile,
    contactEmail,
    initialTemplate,
    layoutSettings,
    media,
    previewTemplateModal,
    project.client?.full_name,
    project.cover_image_url,
    project.description,
    project.title,
    sections,
    seoSettings,
    slug,
    studioName,
    themeSettings,
    website,
    websiteDescription,
    websiteTitle,
    websiteUrl,
  ]);

  const filteredVaultFiles = useMemo(() => {
    return projectFiles.filter((f) => {
      if (mediaCategoryFilter !== 'all' && f.file_category !== mediaCategoryFilter) return false;
      if (mediaFolderFilter !== 'all') {
        if (mediaFolderFilter === 'root' && f.folder_id !== null) return false;
        if (mediaFolderFilter !== 'root' && f.folder_id !== mediaFolderFilter) return false;
      }
      if (mediaSearch.trim()) {
        const q = mediaSearch.toLowerCase();
        if (
          !f.original_filename.toLowerCase().includes(q) &&
          !(f.display_name || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [mediaCategoryFilter, mediaFolderFilter, mediaSearch, projectFiles]);

  // Preload visual thumbnails for image files when browsing Media Library
  useEffect(() => {
    if (activePanel !== 'media') return;
    let cancelled = false;

    const alreadySigned: Record<string, string> = {};
    for (const m of media) {
      if (m.file_id && m.file?.preview_url) {
        alreadySigned[m.file_id] = m.file.preview_url;
      }
    }

    const toFetch = filteredVaultFiles
      .filter((f) => {
        const mime = (f.mime_type || '').toLowerCase();
        const ext = (f.file_extension || '').toLowerCase();
        const isImg =
          mime.startsWith('image/') ||
          ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(ext);
        return isImg && !alreadySigned[f.id] && !vaultThumbnails[f.id];
      })
      .slice(0, 18);

    if (Object.keys(alreadySigned).length > 0) {
      setVaultThumbnails((prev) => ({ ...alreadySigned, ...prev }));
    }
    if (toFetch.length === 0) return;

    void (async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        toFetch.map(async (f) => {
          const res = await fetchSignedPreviewUrl(accessToken, f.id);
          if (res.data?.previewable && res.data.url) {
            updates[f.id] = res.data.url;
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setVaultThumbnails((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [accessToken, activePanel, filteredVaultFiles, media, vaultThumbnails]);

  const unattachedVaultCount = useMemo(() => {
    const attachedIds = new Set(media.map((m) => m.file_id));
    return projectFiles.filter((f) => {
      if (attachedIds.has(f.id)) return false;
      const mime = (f.mime_type || '').toLowerCase();
      const ext = (f.file_extension || '').toLowerCase();
      return (
        mime.startsWith('image/') ||
        mime.startsWith('video/') ||
        mime === 'application/pdf' ||
        ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg', 'mp4', 'webm', 'mov', 'pdf'].includes(ext)
      );
    }).length;
  }, [media, projectFiles]);

  const publicUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/p/${slug}`;
  const isPublished = website?.website_status === 'published';

  const visibleSectionsCount = sections.filter((s) => s.is_visible !== false).length;
  const checklist = [
    {
      label: 'Specialized creative template selected',
      ok: Boolean(website?.template_type),
    },
    {
      label: 'Website title configured',
      ok: websiteTitle.trim().length >= 2,
    },
    {
      label: 'Valid unique shareable URL slug',
      ok: !validateSlugClient(slug) && slugStatus.available !== false,
    },
    {
      label: 'At least 1 visible presentation section',
      ok: visibleSectionsCount > 0,
    },
  ];
  const readyToPublishAll = checklist.every((c) => c.ok);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-12 text-center text-[0.9375rem] leading-[1.6] text-[#5B5F68] dark:text-[#9397A1]">
        Loading Project Website Builder...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Builder Header Bar */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Project</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              <span className="truncate">{project.title}</span>
              <span>&middot;</span>
              <span className="capitalize whitespace-nowrap">
                {website ? website.website_status.replace(/_/g, ' ') : 'Not created'}
              </span>
            </div>
            <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] truncate">
              Project Website Builder
            </h1>
          </div>
        </div>

        {website && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveDraftAll(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0 hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Draft'}</span>
            </button>

            <button
              type="button"
              onClick={() => setFullscreenPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>

            {isPublished ? (
              <button
                type="button"
                disabled={saving || !readyToPublishAll}
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Republish Updates</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || !readyToPublishAll}
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>Publish Website</span>
              </button>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#D77B60]/40 bg-[#D77B60]/10 p-4 text-[0.8125rem] leading-[1.5] text-[#9A4229] dark:text-[#FAD2C5] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {errorMsg.includes('0004_phase4') && onOpenSetupGuide && (
            <button
              type="button"
              onClick={onOpenSetupGuide}
              className="underline text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0"
            >
              SQL Setup Guide
            </button>
          )}
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl border border-[#657F70]/35 bg-[#657F70]/10 p-4 text-[0.8125rem] leading-[1.5] text-[#345040] dark:text-[#CBE0D3] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{infoMsg}</span>
          </span>
          <button type="button" onClick={() => setInfoMsg(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* First-Time Initialization State: Choose One of Five Specialized Templates */}
      {!website ? (
        <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <div className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#7D9CF4]">
              Presentation Architecture
            </div>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
              Choose a Specialized Creative Presentation Template
            </h2>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Transform <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{project.title}</span> into a dedicated client-facing mini-website. Select the template tailored to your discipline—your project files remain untouched inside your private vault.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {ALL_TEMPLATE_BLUEPRINTS.map((tpl) => {
              const selected = initialTemplate === tpl.type;
              return (
                <div
                  key={tpl.type}
                  className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors ${
                    selected
                      ? 'border-[#315BDB] ring-2 ring-[#315BDB]/25 bg-[#F6F3ED] dark:bg-[#16181C]'
                      : 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C]'
                  }`}
                >
                  <div>
                    <div className="aspect-[16/10] bg-[#16181C] overflow-hidden">
                      <TemplatePreviewVisual template={tpl} />
                    </div>
                    <div className="p-5 space-y-2.5">
                      <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#7D9CF4]">
                        {tpl.suitableCategory}
                      </div>
                      <h3 className="text-[1rem] font-semibold leading-[1.35]">{tpl.name}</h3>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                        {tpl.description}
                      </p>
                      <ul className="space-y-1 pt-2 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                        {tpl.highlights.slice(0, 3).map((h) => (
                          <li key={h} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#657F70] dark:text-[#CBE0D3]" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="p-4 pt-0 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setInitialTemplate(tpl.type);
                        setThemeSettings(tpl.defaultTheme);
                        setLayoutSettings(tpl.defaultLayout);
                        setPreviewTemplateModal(tpl.type);
                      }}
                      className="flex-1 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleInitializeWebsite(tpl.type)}
                      className="flex-1 rounded-lg bg-[#315BDB] px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap disabled:opacity-50"
                    >
                      {saving && initialTemplate === tpl.type ? 'Creating...' : 'Use Template'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Active Builder Workspace: 9 Navigation Views + Live Right Preview */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Builder Navigation */}
          <aside className="lg:col-span-3 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-3 space-y-1">
            {[
              { id: 'overview', label: '1. Overview', icon: Sparkles },
              { id: 'templates', label: '2. Template Selection', icon: LayoutTemplate },
              { id: 'content', label: '3. Content Editor', icon: FileText },
              { id: 'sections', label: '4. Sections Manager', icon: Layers },
              { id: 'design', label: '5. Design Customization', icon: Palette },
              { id: 'media', label: '6. Media Library', icon: ImageIcon },
              { id: 'seo', label: '7. SEO & Sharing', icon: Globe },
              { id: 'preview', label: '8. Responsive Preview', icon: Monitor },
              { id: 'publishing', label: '9. Publishing', icon: Rocket },
            ].map((item) => {
              const Icon = item.icon;
              const active = activePanel === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePanel(item.id as BuilderPanel)}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[0.875rem] font-medium leading-[1.25] tabular-nums transition-colors ${
                    active
                      ? 'bg-[#315BDB] text-white'
                      : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Active Builder Panel */}
          <div className="lg:col-span-9 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 space-y-6">
            {/* 1. OVERVIEW */}
            {activePanel === 'overview' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E5DF] dark:border-white/10 pb-4">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">{websiteTitle}</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                      Template: <span className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{TEMPLATE_BLUEPRINTS[website.template_type].name}</span>
                    </p>
                  </div>
                  <div className="text-[0.75rem] font-medium leading-[1.35] tabular-nums">
                    Status:{' '}
                    <span className="font-semibold capitalize">
                      {website.website_status.replace(/_/g, ' ')}
                    </span>
                    {website.publication_version > 0 && ` · v${website.publication_version}`}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">Visible Sections</div>
                    <div className="text-[1.3125rem] font-semibold leading-[1.3] mt-1 tabular-nums">
                      {visibleSectionsCount} / {sections.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">Linked Media Items</div>
                    <div className="text-[1.3125rem] font-semibold leading-[1.3] mt-1 tabular-nums">
                      {media.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">Public URL Slug</div>
                    <div className="font-semibold text-[0.875rem] leading-[1.35] mt-1.5 truncate">/p/{slug}</div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[0.8125rem] font-semibold leading-[1.35]">Shareable Project Presentation Link</div>
                    <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] truncate mt-0.5">
                      {publicUrl}
                    </div>
                    {deliverySettings && (
                      <div className="text-[0.75rem] font-medium leading-[1.35] mt-1.5 flex flex-wrap items-center gap-2">
                        <span
                          className={
                            deliverySettings.downloads_enabled &&
                            deliverySettings.default_permission_mode === 'always_available'
                              ? 'text-[#345040] dark:text-[#CBE0D3]'
                              : 'text-[#5B5F68] dark:text-[#9397A1]'
                          }
                        >
                          {deliverySettings.downloads_enabled &&
                          deliverySettings.default_permission_mode === 'always_available'
                            ? `Deliverable downloads unlocked (${projectFiles.length} project file${projectFiles.length === 1 ? '' : 's'})`
                            : !deliverySettings.downloads_enabled ||
                                deliverySettings.default_permission_mode === 'disabled'
                              ? 'Deliverable downloads currently disabled on this slug'
                              : `Deliverable downloads gated (${deliverySettings.default_permission_mode.replace(/_/g, ' ')})`}
                        </span>
                        {!(
                          deliverySettings.downloads_enabled &&
                          deliverySettings.default_permission_mode === 'always_available'
                        ) && (
                          <button
                            type="button"
                            disabled={savingDeliveryAccess}
                            onClick={() => void handleUpdatePublicDownloadPolicy('always_available', true)}
                            className="text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#9BB4FF] hover:underline disabled:opacity-50"
                          >
                            {savingDeliveryAccess ? 'Updating...' : 'Enable direct downloads'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(publicUrl);
                        setCopiedPublicUrl(true);
                        setTimeout(() => setCopiedPublicUrl(false), 1600);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap"
                    >
                      {copiedPublicUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPublicUrl ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    {website.website_status !== 'unpublished' && (
                      <a
                        href={`/p/${slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap"
                      >
                        <span>{isPublished ? 'Open Live' : 'Open Link'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Quick Actions: Attach Work & Fit Mode */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="text-[0.875rem] font-semibold leading-[1.35]">
                      Quick Picture &amp; Media Setup
                    </div>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      {unattachedVaultCount > 0
                        ? `${unattachedVaultCount} project file${unattachedVaultCount === 1 ? '' : 's'} ready to auto-place into this template at full uncropped dimensions.`
                        : 'Upload pictures directly or adjust how your uploaded work fits inside sections.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {unattachedVaultCount > 0 && (
                      <button
                        type="button"
                        disabled={autoAttaching || saving}
                        onClick={handleAutoAttachAllUnlinked}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>
                          {autoAttaching ? 'Linking...' : `Auto-Attach Work (${unattachedVaultCount})`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActivePanel('media')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap hover:border-[#315BDB]"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Upload &amp; Manage Pictures</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. TEMPLATE SELECTION */}
            {activePanel === 'templates' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Specialized Presentation Templates</h2>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                    Switch creative presentation layouts safely without removing any project files or vault media.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ALL_TEMPLATE_BLUEPRINTS.map((tpl) => {
                    const isCurrent = website.template_type === tpl.type;
                    return (
                      <div
                        key={tpl.type}
                        className={`rounded-xl border overflow-hidden flex flex-col justify-between ${
                          isCurrent
                            ? 'border-[#315BDB] ring-2 ring-[#315BDB]/25'
                            : 'border-[#E7E5DF] dark:border-white/10'
                        }`}
                      >
                        <div>
                          <div className="aspect-[16/9] bg-[#16181C] overflow-hidden">
                            <TemplatePreviewVisual template={tpl} />
                          </div>
                          <div className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[1rem] font-semibold leading-[1.35]">{tpl.name}</span>
                              {isCurrent && (
                                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#7D9CF4]">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                              {tpl.tagline}
                            </p>
                          </div>
                        </div>
                        <div className="p-4 pt-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewTemplateModal(tpl.type)}
                            className="flex-1 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            disabled={isCurrent || saving}
                            onClick={() => setPendingSwitchTemplate(tpl.type)}
                            className="flex-1 rounded-lg bg-[#315BDB] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap disabled:opacity-40"
                          >
                            {isCurrent ? 'Selected' : 'Switch Template'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. CONTENT EDITOR */}
            {activePanel === 'content' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Content & Creator Attribution</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Edit website headline, overview description, and creator studio metadata.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDraftAll(false)}
                    className="rounded-lg bg-[#315BDB] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap shrink-0"
                  >
                    Save Content
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Website Title</label>
                    <input
                      type="text"
                      value={websiteTitle}
                      onChange={(e) => setWebsiteTitle(e.target.value)}
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Presentation Summary</label>
                    <textarea
                      rows={3}
                      value={websiteDescription}
                      onChange={(e) => setWebsiteDescription(e.target.value)}
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Studio / Brand Name</label>
                    <input
                      type="text"
                      value={brandProfile.studioName}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, studioName: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Lead Creator Name</label>
                    <input
                      type="text"
                      value={brandProfile.creatorName}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, creatorName: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Contact Email</label>
                    <input
                      type="email"
                      value={brandProfile.contactEmail}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, contactEmail: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Studio Website (https://)</label>
                    <input
                      type="url"
                      value={brandProfile.contactWebsite}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, contactWebsite: e.target.value }))
                      }
                      placeholder="https://studio.example.com"
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Location</label>
                    <input
                      type="text"
                      value={brandProfile.location}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, location: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Project Date Label</label>
                    <input
                      type="text"
                      value={brandProfile.projectDate}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, projectDate: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Creator Bio</label>
                    <textarea
                      rows={2}
                      value={brandProfile.creatorBio}
                      onChange={(e) =>
                        setBrandProfile((p) => ({ ...p, creatorBio: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 4. SECTIONS MANAGER */}
            {activePanel === 'sections' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Sections Manager</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Drag-and-drop or use arrow controls to reorder sections, toggle visibility, duplicate, or customize copy inline.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDraftAll(false)}
                    className="rounded-lg bg-[#315BDB] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] whitespace-nowrap shrink-0"
                  >
                    Save Sections Order
                  </button>
                </div>

                {/* Add Section Bar */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-3 flex flex-wrap items-center gap-2">
                  <span className="text-[0.75rem] font-medium leading-[1.35] mr-1">Add Section:</span>
                  {TEMPLATE_BLUEPRINTS[website.template_type].availableSectionTypes.map((st) => (
                    <button
                      key={st.sectionType}
                      type="button"
                      onClick={() => addSectionFromCatalog(st.sectionType)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-1 text-[0.75rem] font-medium leading-[1.35] hover:border-[#315BDB]"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{st.label}</span>
                    </button>
                  ))}
                </div>

                {/* Ordered Section Stack */}
                <div className="space-y-3">
                  {sections.map((sec, idx) => {
                    const isExpanded = expandedSectionId === sec.id;
                    return (
                      <div
                        key={sec.id}
                        draggable
                        onDragStart={() => setDragSectionId(sec.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropSection(sec.id)}
                        className={`rounded-xl border p-4 transition-colors ${
                          sec.is_visible
                            ? 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025]'
                            : 'border-[#E7E5DF] dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] opacity-65'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <GripVertical className="w-4 h-4 text-[#5B5F68] dark:text-[#9397A1] cursor-grab shrink-0" />
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSectionId(isExpanded ? null : sec.id)
                              }
                              className="text-left min-w-0"
                            >
                              <div className="text-[0.9375rem] font-semibold leading-[1.35] truncate tabular-nums">
                                {idx + 1}. {sec.section_title}
                              </div>
                              <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                                {sec.section_type}
                              </div>
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSection(idx, -1)}
                              className="p-1.5 rounded border border-[#E7E5DF] dark:border-white/15 disabled:opacity-30"
                              aria-label="Move section up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === sections.length - 1}
                              onClick={() => moveSection(idx, 1)}
                              className="p-1.5 rounded border border-[#E7E5DF] dark:border-white/15 disabled:opacity-30"
                              aria-label="Move section down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id ? { ...s, is_visible: !s.is_visible } : s
                                  )
                                )
                              }
                              className="p-1.5 rounded border border-[#E7E5DF] dark:border-white/15"
                              title={sec.is_visible ? 'Hide section' : 'Show section'}
                            >
                              {sec.is_visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateSection(sec, idx)}
                              className="p-1.5 rounded border border-[#E7E5DF] dark:border-white/15"
                              title="Duplicate section"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSections((prev) =>
                                  prev
                                    .filter((s) => s.id !== sec.id)
                                    .map((s, i) => ({ ...s, sort_order: i }))
                                )
                              }
                              className="p-1.5 rounded border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400"
                              title="Delete section"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSectionId(isExpanded ? null : sec.id)
                              }
                              className="px-2.5 py-1 rounded bg-[#F6F3ED] dark:bg-[#16181C] border border-[#E7E5DF] dark:border-white/15 text-[0.75rem] font-semibold leading-[1.2]"
                            >
                              {isExpanded ? 'Collapse' : 'Edit'}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <WebsiteSectionEditor
                            section={sec}
                            onChange={(updated) =>
                              setSections((prev) =>
                                prev.map((s) => (s.id === sec.id ? updated : s))
                              )
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 5. DESIGN CUSTOMIZATION */}
            {activePanel === 'design' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Design & Layout Customization</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Customize colors, typography pairings, spacing, gallery grids, and hero proportions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const preset = TEMPLATE_BLUEPRINTS[website.template_type];
                      setThemeSettings(preset.defaultTheme);
                      setLayoutSettings(preset.defaultLayout);
                    }}
                    className="rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap shrink-0"
                  >
                    Reset Template Defaults
                  </button>
                </div>

                {/* Color Pickers */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {[
                    { key: 'backgroundColor', label: 'Background Canvas' },
                    { key: 'surfaceColor', label: 'Surface Card' },
                    { key: 'textColor', label: 'Text Ink' },
                    { key: 'primaryColor', label: 'Primary Color' },
                    { key: 'secondaryColor', label: 'Secondary Muted' },
                    { key: 'accentColor', label: 'Accent Highlight' },
                  ].map((c) => {
                    const val = themeSettings[c.key as keyof WebsiteThemeSettings] as string;
                    return (
                      <div
                        key={c.key}
                        className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-3 space-y-2 bg-[#F6F3ED] dark:bg-[#16181C]"
                      >
                        <div className="text-[0.75rem] font-medium leading-[1.35]">{c.label}</div>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={/^#[0-9A-Fa-f]{6}$/.test(val) ? val : '#24262B'}
                            onChange={(e) =>
                              setThemeSettings((prev) => ({ ...prev, [c.key]: e.target.value }))
                            }
                            className="w-9 h-8 rounded border-0 cursor-pointer bg-transparent"
                          />
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setThemeSettings((prev) => ({ ...prev, [c.key]: e.target.value }))
                            }
                            className="w-full rounded border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2 py-1 text-[0.8125rem] font-normal leading-[1.5] tabular-nums"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Typography & Layout Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Heading Typography</label>
                    <select
                      value={themeSettings.headingFont}
                      onChange={(e) =>
                        setThemeSettings((p) => ({
                          ...p,
                          headingFont: e.target.value as WebsiteThemeSettings['headingFont'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="luxury_serif">Editorial Weighted (Source Sans 3)</option>
                      <option value="architectural">Clean Architectural (Source Sans 3)</option>
                      <option value="modern_sans">Modern Studio (Source Sans 3)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Body Typography</label>
                    <select
                      value={themeSettings.bodyFont}
                      onChange={(e) =>
                        setThemeSettings((p) => ({
                          ...p,
                          bodyFont: e.target.value as WebsiteThemeSettings['bodyFont'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="modern_sans">Standard Interface (Source Sans 3)</option>
                      <option value="editorial">Editorial Balanced (Source Sans 3)</option>
                      <option value="luxury_serif">Classic Clean (Source Sans 3)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Button Style</label>
                    <select
                      value={themeSettings.buttonStyle}
                      onChange={(e) =>
                        setThemeSettings((p) => ({
                          ...p,
                          buttonStyle: e.target.value as WebsiteThemeSettings['buttonStyle'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="solid">Solid Fill</option>
                      <option value="outline">Architectural Outline</option>
                      <option value="minimal">Minimal Underlined</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Content Width</label>
                    <select
                      value={layoutSettings.contentWidth}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          contentWidth: e.target.value as WebsiteLayoutSettings['contentWidth'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="narrow">Narrow Editorial</option>
                      <option value="standard">Standard Studio</option>
                      <option value="wide">Wide Full Showcase</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Section Spacing</label>
                    <select
                      value={layoutSettings.sectionSpacing}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          sectionSpacing: e.target.value as WebsiteLayoutSettings['sectionSpacing'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="compact">Compact</option>
                      <option value="balanced">Balanced</option>
                      <option value="airy">Airy Exhibition</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Gallery Columns</label>
                    <select
                      value={layoutSettings.columns}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          columns: Number(e.target.value) as WebsiteLayoutSettings['columns'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums"
                    >
                      <option value={2}>2 Columns</option>
                      <option value={3}>3 Columns</option>
                      <option value={4}>4 Columns</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Gallery Mode</label>
                    <select
                      value={layoutSettings.galleryLayout}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          galleryLayout: e.target.value as WebsiteLayoutSettings['galleryLayout'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="masonry">Masonry Flow</option>
                      <option value="grid">Uniform Grid</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Image Aspect Ratio</label>
                    <select
                      value={layoutSettings.imageAspectRatio}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          imageAspectRatio: e.target.value as WebsiteLayoutSettings['imageAspectRatio'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] tabular-nums"
                    >
                      <option value="auto">Original Natural Ratio</option>
                      <option value="16:9">16:9 Widescreen</option>
                      <option value="4:3">4:3 Editorial</option>
                      <option value="1:1">1:1 Square</option>
                      <option value="3:4">3:4 Portrait</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Hero Height</label>
                    <select
                      value={layoutSettings.heroHeight}
                      onChange={(e) =>
                        setLayoutSettings((p) => ({
                          ...p,
                          heroHeight: e.target.value as WebsiteLayoutSettings['heroHeight'],
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="compact">Compact Header</option>
                      <option value="tall">Tall Showcase</option>
                      <option value="fullscreen">Fullscreen Feature</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* 6. MEDIA LIBRARY */}
            {activePanel === 'media' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
                      Pictures &amp; Media Library
                    </h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Upload new pictures directly or pick from your project vault. Templates automatically fit each image&apos;s natural proportions without cropping.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {unattachedVaultCount > 0 && (
                      <button
                        type="button"
                        disabled={autoAttaching || saving}
                        onClick={handleAutoAttachAllUnlinked}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>
                          {autoAttaching ? 'Auto-Attaching...' : `Auto-Attach All (${unattachedVaultCount})`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={loadVaultFiles}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#E7E5DF]/40 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {/* Quick Framing & Direct Picture Upload Bar */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-7 rounded-xl border border-dashed border-[#315BDB]/45 bg-[#315BDB]/[0.04] dark:bg-[#315BDB]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-[0.875rem] font-semibold leading-[1.35]">
                        Upload Pictures or Reels Directly
                      </div>
                      <p className="text-[0.75rem] font-normal leading-[1.45] text-[#5B5F68] dark:text-[#9397A1]">
                        Files save bit-identical to your vault and appear in this template automatically.
                      </p>
                    </div>
                    <div className="shrink-0">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*,video/*,.pdf"
                        onChange={(e) => {
                          void handleQuickUploadFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Work</span>
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-5 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex flex-col justify-between gap-2.5">
                    <div className="text-[0.75rem] font-semibold leading-[1.35]">
                      Picture Framing
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] p-1">
                      <button
                        type="button"
                        onClick={() =>
                          setLayoutSettings((p) => ({
                            ...p,
                            imageAspectRatio: 'auto',
                          }))
                        }
                        className={`rounded-md px-2.5 py-1.5 text-[0.75rem] font-semibold leading-[1.2] transition-colors ${
                          layoutSettings.imageAspectRatio === 'auto'
                            ? 'bg-[#315BDB] text-white'
                            : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        Fit Original (No Crop)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLayoutSettings((p) => ({
                            ...p,
                            imageAspectRatio: '4:3',
                          }))
                        }
                        className={`rounded-md px-2.5 py-1.5 text-[0.75rem] font-semibold leading-[1.2] transition-colors ${
                          layoutSettings.imageAspectRatio !== 'auto'
                            ? 'bg-[#315BDB] text-white'
                            : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        Uniform Grid ({layoutSettings.imageAspectRatio === 'auto' ? '4:3' : layoutSettings.imageAspectRatio})
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Direct Upload Progress */}
                {quickUploads.length > 0 && (
                  <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-3 space-y-2">
                    <div className="flex items-center justify-between text-[0.75rem] font-semibold">
                      <span>Direct Uploads ({quickUploads.length})</span>
                      {quickUploads.every((q) => q.status === 'completed' || q.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => setQuickUploads([])}
                          className="text-[#5B5F68] hover:text-[#24262B] dark:hover:text-white"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {quickUploads.map((q) => (
                        <div key={q.localId} className="flex items-center justify-between gap-3 text-[0.75rem]">
                          <span className="truncate">{q.file.name}</span>
                          <span className="shrink-0 tabular-nums font-medium text-[#315BDB] dark:text-[#7D9CF4]">
                            {q.status === 'completed'
                              ? 'Attached'
                              : q.status === 'failed'
                                ? q.errorMessage || 'Failed'
                                : (
                                  <span className="inline-flex items-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    {q.status} ({q.uploadProgress}%)
                                  </span>
                                )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Linked Media Summary */}
                <div className="space-y-3">
                  <div className="text-[0.8125rem] font-semibold leading-[1.35] tabular-nums">
                    Active in This Website ({media.length})
                  </div>
                  {media.length === 0 ? (
                    <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      No files attached yet. Upload pictures above or click a 1-click button on any project file below.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {media.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {m.file?.preview_url && (m.file.mime_type || '').startsWith('image/') ? (
                              <div className="w-14 h-12 rounded bg-[#16181C]/5 dark:bg-white/5 border border-[#E7E5DF] dark:border-white/10 shrink-0 flex items-center justify-center overflow-hidden">
                                <img
                                  src={m.file.preview_url}
                                  alt={m.file.display_name}
                                  referrerPolicy="no-referrer"
                                  className="max-w-full max-h-full object-contain"
                                />
                              </div>
                            ) : (
                              <div className="w-14 h-12 rounded bg-[#F6F3ED] dark:bg-[#16181C] flex items-center justify-center shrink-0">
                                {(m.file?.mime_type || '').startsWith('video/') ? (
                                  <Video className="w-4 h-4 opacity-70" />
                                ) : (
                                  <FileText className="w-4 h-4 opacity-70" />
                                )}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[0.8125rem] font-semibold leading-[1.35] truncate">
                                {m.file?.display_name || m.file?.original_filename || 'File'}
                              </div>
                              <div className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#7D9CF4] capitalize">
                                {m.media_role.replace(/_/g, ' ')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveWebsiteMedia(m.id)}
                            className="p-2 rounded text-[#9A4229] dark:text-[#FAD2C5] hover:bg-[#D77B60]/15 transition-colors shrink-0"
                            title="Unlink from website"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Collapsible Advanced Attachment Target Role Selector */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C]">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedBinding((p) => !p)}
                    className="w-full px-4 py-3 flex items-center justify-between text-[0.8125rem] font-semibold"
                  >
                    <span>Custom Slot, Section &amp; Caption Options (Optional)</span>
                    {showAdvancedBinding ? (
                      <ChevronUp className="w-4 h-4 opacity-70" />
                    ) : (
                      <ChevronDown className="w-4 h-4 opacity-70" />
                    )}
                  </button>
                  {showAdvancedBinding && (
                    <div className="px-4 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#E7E5DF] dark:border-white/10">
                      <div className="space-y-1">
                        <label className="block text-[0.75rem] font-medium leading-[1.35]">Custom Role</label>
                        <select
                          value={selectedRole}
                          onChange={(e) => setSelectedRole(e.target.value as WebsiteMediaRole)}
                          className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                        >
                          {MEDIA_ROLE_OPTIONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[0.75rem] font-medium leading-[1.35]">Target Section (Optional)</label>
                        <select
                          value={selectedSectionBind}
                          onChange={(e) => setSelectedSectionBind(e.target.value)}
                          className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                        >
                          <option value="">Auto-match template slot</option>
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.section_title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[0.75rem] font-medium leading-[1.35]">Caption (Optional)</label>
                        <input
                          type="text"
                          value={attachCaption}
                          onChange={(e) => setAttachCaption(e.target.value)}
                          placeholder="Short editorial caption..."
                          className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Vault File Browser */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                      <input
                        type="text"
                        value={mediaSearch}
                        onChange={(e) => setMediaSearch(e.target.value)}
                        placeholder="Search project files..."
                        className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] pl-8 pr-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                      />
                    </div>
                    <select
                      value={mediaCategoryFilter}
                      onChange={(e) =>
                        setMediaCategoryFilter(e.target.value as 'all' | CreativeFileCategory)
                      }
                      className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="all">All File Types</option>
                      <option value="photography">Photography / Images</option>
                      <option value="videography">Videography / Reels</option>
                      <option value="graphic_design">Graphic Design</option>
                      <option value="brand_identity">Brand Identity</option>
                      <option value="web_design_dev">Web Design / Dev</option>
                      <option value="documents_archives">Documents &amp; Archives</option>
                    </select>
                    <select
                      value={mediaFolderFilter}
                      onChange={(e) => setMediaFolderFilter(e.target.value)}
                      className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="all">All Folders</option>
                      <option value="root">Root Directory</option>
                      {projectFolders.map((fol) => (
                        <option key={fol.id} value={fol.id}>
                          {fol.folder_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {loadingProjectFiles ? (
                    <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] py-6 text-center">
                      Loading project deliverables...
                    </div>
                  ) : filteredVaultFiles.length === 0 ? (
                    <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-6 text-center text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      No files match your filter inside this project vault yet. Use &ldquo;Upload Work&rdquo; above to add pictures directly.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {filteredVaultFiles.map((file) => {
                        const thumbUrl = vaultThumbnails[file.id];
                        const isAttached = media.some((m) => m.file_id === file.id);
                        const isImg =
                          (file.mime_type || '').toLowerCase().startsWith('image/') ||
                          ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(
                            (file.file_extension || '').toLowerCase()
                          );
                        const smartRole = resolveSmartMediaRole(
                          file,
                          website.template_type,
                          new Set(media.map((m) => m.media_role))
                        );

                        return (
                          <div
                            key={file.id}
                            className={`rounded-xl border p-3 flex flex-col gap-3 ${
                              isAttached
                                ? 'border-[#315BDB]/45 bg-[#315BDB]/[0.03] dark:bg-[#315BDB]/10'
                                : 'border-[#E7E5DF] dark:border-white/10'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-14 h-12 rounded-lg bg-[#F6F3ED] dark:bg-[#16181C] border border-[#E7E5DF] dark:border-white/10 shrink-0 flex items-center justify-center overflow-hidden">
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={file.display_name || file.original_filename}
                                    referrerPolicy="no-referrer"
                                    className="max-w-full max-h-full object-contain"
                                  />
                                ) : (file.mime_type || '').startsWith('video/') ? (
                                  <Video className="w-4 h-4 opacity-60" />
                                ) : isImg ? (
                                  <ImageIcon className="w-4 h-4 opacity-60" />
                                ) : (
                                  <FileText className="w-4 h-4 opacity-60" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-[0.8125rem] font-semibold leading-[1.35] truncate">
                                  {file.display_name || file.original_filename}
                                </div>
                                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                  {file.file_extension} · V{file.version_number}
                                  {isAttached ? ' · Linked' : ''}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleAttachProjectFile(
                                    file.id,
                                    showAdvancedBinding ? undefined : smartRole
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-2.5 py-1.5 text-[0.75rem] font-semibold leading-[1.2] text-white transition-colors whitespace-nowrap"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>
                                  {showAdvancedBinding
                                    ? `Attach as ${selectedRole.replace(/_/g, ' ')}`
                                    : isAttached
                                      ? `Add Again (${smartRole.replace(/_/g, ' ')})`
                                      : `Add (${smartRole.replace(/_/g, ' ')})`}
                                </span>
                              </button>
                              {isImg && !showAdvancedBinding && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleAttachProjectFile(file.id, 'hero')}
                                  className="rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-2.5 py-1.5 text-[0.75rem] font-semibold leading-[1.2] hover:border-[#315BDB] whitespace-nowrap"
                                >
                                  Set Cover
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 7. SEO & SHARING */}
            {activePanel === 'seo' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">SEO, Slug & Shareable Link</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Configure unique public URL slug, search metadata, and OpenGraph social share cards.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveDraftAll(false)}
                    className="rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Save SEO Settings
                  </button>
                </div>

                {/* Unique Shareable Slug */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
                  <label className="block text-[0.75rem] font-medium leading-[1.35]">Unique Shareable Website Slug</label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center flex-1 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] overflow-hidden">
                      <span className="px-3 py-2 text-[0.875rem] font-medium leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] border-r border-[#E7E5DF] dark:border-white/10 bg-black/[0.02]">
                        /p/
                      </span>
                      <input
                        type="text"
                        value={slug}
                        onChange={(e) => handleCheckSlug(e.target.value)}
                        className="flex-1 px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] bg-transparent focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(publicUrl);
                        setCopiedPublicUrl(true);
                        setTimeout(() => setCopiedPublicUrl(false), 1600);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-2 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#E7E5DF]/40 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{copiedPublicUrl ? 'Copied!' : 'Copy Full URL'}</span>
                    </button>
                  </div>
                  <div className="text-[0.8125rem] font-normal leading-[1.5]">
                    {slugStatus.checking ? (
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Checking slug availability...</span>
                    ) : slugStatus.available === false ? (
                      <span className="text-[#9A4229] dark:text-[#FAD2C5]">{slugStatus.reason}</span>
                    ) : slugStatus.available === true ? (
                      <span className="text-[#345040] dark:text-[#CBE0D3]">
                        Available: {publicUrl}
                      </span>
                    ) : (
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">
                        Preview URL: {publicUrl}
                      </span>
                    )}
                  </div>
                </div>

                {/* Deliverable Downloads on This Slug */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-[0.875rem] font-semibold leading-[1.35]">
                        <Download className="w-4 h-4 text-[#315BDB] dark:text-[#9BB4FF]" />
                        <span>Deliverable Downloads on /p/{slug}</span>
                      </div>
                      <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                        {deliverySettings?.downloads_enabled &&
                        deliverySettings?.default_permission_mode === 'always_available'
                          ? `Visitors opening /p/${slug} can download individual deliverables (${projectFiles.length} file${projectFiles.length === 1 ? '' : 's'}) and bulk ZIP archives directly.`
                          : !deliverySettings?.downloads_enabled ||
                              deliverySettings?.default_permission_mode === 'disabled'
                            ? `Deliverable downloads are currently paused for /p/${slug}.`
                            : `Downloads on /p/${slug} currently require ${deliverySettings.default_permission_mode.replace(/_/g, ' ')}. Unlock them below if visitors should download directly from this slug.`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!(
                        deliverySettings?.downloads_enabled &&
                        deliverySettings?.default_permission_mode === 'always_available'
                      ) ? (
                        <button
                          type="button"
                          disabled={savingDeliveryAccess}
                          onClick={() => void handleUpdatePublicDownloadPolicy('always_available', true)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315BDB] disabled:opacity-50 whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>
                            {savingDeliveryAccess ? 'Updating...' : 'Enable Direct Downloads'}
                          </span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={savingDeliveryAccess}
                            onClick={() => void handleUpdatePublicDownloadPolicy('approval_required')}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] hover:border-[#315BDB] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315BDB] disabled:opacity-50 whitespace-nowrap"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Require Approval</span>
                          </button>
                          <button
                            type="button"
                            disabled={savingDeliveryAccess}
                            onClick={() => void handleUpdatePublicDownloadPolicy('disabled')}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#D77B60]/40 bg-[#D77B60]/10 hover:bg-[#D77B60]/20 px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#9A4229] dark:text-[#FAD2C5] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315BDB] disabled:opacity-50 whitespace-nowrap"
                          >
                            <span>Pause Downloads</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {deliverySettings?.downloads_enabled && (
                    <label className="inline-flex items-center gap-2 pt-2 border-t border-[#E7E5DF] dark:border-white/10 text-[0.8125rem] font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        disabled={savingDeliveryAccess}
                        checked={deliverySettings.zip_download_enabled}
                        onChange={(e) =>
                          void handleUpdatePublicDownloadPolicy(
                            deliverySettings.default_permission_mode,
                            e.target.checked
                          )
                        }
                        className="h-4 w-4 rounded border-[#E7E5DF] text-[#315BDB] focus:ring-[#315BDB]"
                      />
                      <span>Allow visitors to download all unlocked deliverables as a bulk ZIP archive</span>
                    </label>
                  )}
                </div>

                {/* SEO Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Page Title</label>
                    <input
                      type="text"
                      value={seoSettings.pageTitle}
                      onChange={(e) =>
                        setSeoSettings((p) => ({ ...p, pageTitle: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Canonical URL (Optional)</label>
                    <input
                      type="url"
                      value={seoSettings.canonicalUrl}
                      onChange={(e) =>
                        setSeoSettings((p) => ({ ...p, canonicalUrl: e.target.value }))
                      }
                      placeholder="https://studio.com/work/project"
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Meta Description</label>
                    <textarea
                      rows={2}
                      value={seoSettings.metaDescription}
                      onChange={(e) =>
                        setSeoSettings((p) => ({ ...p, metaDescription: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Social OpenGraph Title</label>
                    <input
                      type="text"
                      value={seoSettings.ogTitle}
                      onChange={(e) =>
                        setSeoSettings((p) => ({ ...p, ogTitle: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Social Share Image (From Attached Media)</label>
                    <select
                      value={seoSettings.socialImageMediaId || ''}
                      onChange={(e) =>
                        setSeoSettings((p) => ({
                          ...p,
                          socialImageMediaId: e.target.value || null,
                        }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="">Use Project Cover / Hero</option>
                      {media
                        .filter(
                          (m) =>
                            (m.file?.mime_type || '').startsWith('image/') ||
                            m.file?.file_category === 'photography'
                        )
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.file?.display_name || m.file?.original_filename}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[0.75rem] font-medium leading-[1.35]">Social OpenGraph Description</label>
                    <textarea
                      rows={2}
                      value={seoSettings.ogDescription}
                      onChange={(e) =>
                        setSeoSettings((p) => ({ ...p, ogDescription: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                  </div>
                </div>

                {/* Live Social Share Card Mockup */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-4 space-y-2 bg-[#F6F3ED] dark:bg-[#16181C]">
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                    Social Link Card Preview
                  </div>
                  <div className="rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-4 space-y-1 max-w-md">
                    <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] truncate">{publicUrl}</div>
                    <div className="text-[1rem] font-semibold leading-[1.35] truncate">
                      {seoSettings.ogTitle || seoSettings.pageTitle || websiteTitle}
                    </div>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] line-clamp-2">
                      {seoSettings.ogDescription || seoSettings.metaDescription}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* 8. RESPONSIVE PREVIEW */}
            {activePanel === 'preview' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Live Responsive Website Preview</h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                      Inspect desktop, tablet, and mobile layouts with your latest draft edits applied live.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#E7E5DF] dark:border-white/15 p-0.5 bg-[#F6F3ED] dark:bg-[#16181C]">
                      {[
                        { id: 'desktop', label: 'Desktop', icon: Monitor },
                        { id: 'tablet', label: 'Tablet', icon: Tablet },
                        { id: 'mobile', label: 'Mobile', icon: Smartphone },
                      ].map((d) => {
                        const Icon = d.icon;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() =>
                              setPreviewDevice(d.id as 'desktop' | 'tablet' | 'mobile')
                            }
                            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[0.875rem] font-medium leading-[1.25] transition-colors whitespace-nowrap shrink-0 ${
                              previewDevice === d.id
                                ? 'bg-[#315BDB] text-white'
                                : 'text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-[#F6F3ED]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{d.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setFullscreenPreviewOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5DF] dark:border-white/15 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#E7E5DF]/40 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Fullscreen</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/15 bg-[#16181C]/5 dark:bg-black/25 p-4 flex justify-center overflow-x-auto">
                  <div
                    className={`border border-[#E7E5DF] dark:border-white/15 rounded-xl overflow-hidden shadow-lg transition-all duration-300 max-h-[680px] overflow-y-auto ${
                      previewDevice === 'mobile'
                        ? 'w-[390px]'
                        : previewDevice === 'tablet'
                          ? 'w-[768px]'
                          : 'w-full'
                    }`}
                  >
                    <ProjectWebsiteRenderer payload={livePreviewPayload} isPreview />
                  </div>
                </div>
              </div>
            )}

            {/* 9. PUBLISHING & LOGS */}
            {activePanel === 'publishing' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">Publishing & Version History</h2>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                    Publish your project website to a unique public URL, push live updates, or take the presentation offline cleanly.
                  </p>
                </div>

                {/* Pre-Publish Checklist */}
                <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-5 space-y-3">
                  <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                    Pre-Publish Readiness Checklist
                  </div>
                  <ul className="space-y-2 text-[0.8125rem] font-normal leading-[1.5]">
                    {checklist.map((item) => (
                      <li key={item.label} className="flex items-center gap-2">
                        {item.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-[#657F70] dark:text-[#CBE0D3] shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-[#D77B60] dark:text-[#FAD2C5] shrink-0" />
                        )}
                        <span className={item.ok ? 'font-medium' : 'text-[#9A4229] dark:text-[#FAD2C5]'}>
                          {item.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Release Note + Actions */}
                <div className="space-y-3">
                  <label className="block text-[0.75rem] font-medium leading-[1.35]">
                    Publication Note (Optional, recorded in history)
                  </label>
                  <input
                    type="text"
                    value={publishNotes}
                    onChange={(e) => setPublishNotes(e.target.value)}
                    placeholder="e.g., Added final color-graded stills and updated bio"
                    className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5]"
                  />

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveDraftAll(false)}
                      className="rounded-lg border border-[#E7E5DF] dark:border-white/15 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#E7E5DF]/40 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      Save Draft
                    </button>

                    <button
                      type="button"
                      disabled={saving || !readyToPublishAll}
                      onClick={handlePublish}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      <span>{isPublished ? 'Republish Updates' : 'Publish Website Now'}</span>
                    </button>

                    {isPublished && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleUnpublish}
                        className="rounded-lg border border-[#D77B60]/40 bg-[#D77B60]/10 hover:bg-[#D77B60]/20 px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2] text-[#9A4229] dark:text-[#FAD2C5] transition-colors whitespace-nowrap shrink-0"
                      >
                        Unpublish Website
                      </button>
                    )}
                  </div>
                </div>

                {/* Publication Logs */}
                <div className="space-y-3 border-t border-[#E7E5DF] dark:border-white/10 pt-5">
                  <div className="text-[1rem] font-semibold leading-[1.35]">Publication Activity Logs</div>
                  {logs.length === 0 ? (
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
                      No publication events recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {logs.map((log) => (
                        <li
                          key={log.id}
                          className="rounded-lg border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 flex items-center justify-between gap-4 text-[0.8125rem] leading-[1.5]"
                        >
                          <div>
                            <span className="font-semibold capitalize">
                              {log.publication_status}
                            </span>{' '}
                            <span className="text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                              (v{log.publication_version})
                            </span>
                            {log.notes && (
                              <div className="text-[0.75rem] font-normal leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                                {log.notes}
                              </div>
                            )}
                          </div>
                          <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] shrink-0 tabular-nums">
                            {new Date(log.published_at).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Template Preview Modal (Before Creation or Before Switching) */}
      {(previewTemplateModal || fullscreenPreviewOpen) && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Website Fullscreen Preview"
        >
          <div className="bg-[#16181C] text-[#F6F3ED] px-5 py-3 flex items-center justify-between gap-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <span className="text-[0.75rem] font-medium leading-[1.35] text-[#7D9CF4]">
                {previewTemplateModal
                  ? `Template Preview: ${TEMPLATE_BLUEPRINTS[previewTemplateModal].name}`
                  : `Live Draft Preview (${previewDevice})`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {previewTemplateModal && !website && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const tpl = previewTemplateModal;
                    setPreviewTemplateModal(null);
                    void handleInitializeWebsite(tpl);
                  }}
                  className="rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Use This Template
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPreviewTemplateModal(null);
                  setFullscreenPreviewOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close Preview</span>
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#F6F3ED]">
            <ProjectWebsiteRenderer
              payload={
                previewTemplateModal
                  ? {
                      slug,
                      template_type: previewTemplateModal,
                      website_title: project.title,
                      website_description: project.description || '',
                      theme_settings: TEMPLATE_BLUEPRINTS[previewTemplateModal].defaultTheme,
                      layout_settings: TEMPLATE_BLUEPRINTS[previewTemplateModal].defaultLayout,
                      seo_settings: seoSettings,
                      brand_profile: brandProfile,
                      published_at: null,
                      publication_version: 0,
                      studio: {
                        name: brandProfile.studioName || studioName || 'CREOVIO Studio',
                        logo_url: null,
                        contact_email: brandProfile.contactEmail || contactEmail || null,
                        website_url: brandProfile.contactWebsite || websiteUrl || null,
                      },
                      project: {
                        title: project.title,
                        description: project.description || '',
                        client_name: project.client?.full_name || null,
                        cover_image_url: project.cover_image_url || null,
                      },
                      sections: TEMPLATE_BLUEPRINTS[previewTemplateModal].createDefaultSections(
                        project.title,
                        project.description || ''
                      ),
                      media,
                    }
                  : livePreviewPayload
              }
              isPreview
            />
          </div>
        </div>
      )}

      {/* Safe Template Switch Warning Dialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingSwitchTemplate)}
        title="Switch Presentation Template?"
        description={
          pendingSwitchTemplate
            ? `Switching to "${TEMPLATE_BLUEPRINTS[pendingSwitchTemplate].name}" updates the website layout and section structure cleanly while preserving all uploaded project files, linked media, and compatible copy.`
            : ''
        }
        confirmLabel="Switch Template"
        busy={saving}
        onConfirm={handleConfirmTemplateSwitch}
        onCancel={() => setPendingSwitchTemplate(null)}
      />
    </div>
  );
}
