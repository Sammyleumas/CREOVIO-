import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Building2,
  FolderKanban,
  Palette,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  CREATIVE_PROFESSIONS,
  PROJECT_CATEGORIES,
  PROJECT_VISIBILITIES,
  type CreativeProfession,
  type DefaultProjectSettings,
  type DownloadPermissionModeSetting,
  type Profile,
  type ProjectVisibility,
  type TeamGovernanceSettings,
  type TemplateCategory,
  type Workspace,
} from '../../types/database';
import { updateWorkspaceSettings } from '../../lib/workspaceApi';
import { processProfileOrLogoFile } from '../../lib/imageUploadHelper';
import { BRAND_PALETTE_PRESETS } from '../../styles/tokens';
import { Button, NotificationBanner } from '../ui';

interface WorkspaceSettingsViewProps {
  accessToken: string;
  userId: string;
  profile: Profile | null;
  workspace: Workspace | null;
  onSaved: () => Promise<void>;
}

function isLightHexColor(hex: string): boolean {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.56;
}

export function WorkspaceSettingsView({
  accessToken,
  userId,
  profile,
  workspace,
  onSaved,
}: WorkspaceSettingsViewProps) {
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [studioName, setStudioName] = useState(workspace?.studio_name || '');
  const [slug, setSlug] = useState(workspace?.slug || '');
  const [tagline, setTagline] = useState(workspace?.tagline || '');
  const [description, setDescription] = useState(workspace?.description || '');
  const [profession, setProfession] = useState<CreativeProfession>(
    workspace?.profession || profile?.creative_profession || 'photographer'
  );
  const [contactEmail, setContactEmail] = useState(workspace?.contact_email || profile?.email || '');
  const [contactPhone, setContactPhone] = useState(
    workspace?.contact_phone || profile?.phone || ''
  );
  const [websiteUrl, setWebsiteUrl] = useState(workspace?.website_url || '');
  const [primaryColor, setPrimaryColor] = useState(workspace?.primary_color || '#24262B');
  const [accentColor, setAccentColor] = useState(workspace?.accent_color || '#315BDB');
  const [backgroundColor, setBackgroundColor] = useState(workspace?.background_color || '#F6F3ED');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url || null);
  const [logoUrl, setLogoUrl] = useState<string | null>(workspace?.logo_url || null);

  const [defaultVisibility, setDefaultVisibility] = useState<ProjectVisibility>(
    workspace?.default_project_settings?.default_visibility || 'private'
  );
  const [defaultRevisionLimit, setDefaultRevisionLimit] = useState<number>(
    workspace?.default_project_settings?.default_revision_limit ?? 3
  );
  const [defaultDownloadMode, setDefaultDownloadMode] = useState<DownloadPermissionModeSetting>(
    workspace?.default_project_settings?.default_download_permission_mode || 'approval_required'
  );
  const [defaultTemplateCategory, setDefaultTemplateCategory] = useState<TemplateCategory>(
    workspace?.default_project_settings?.default_template_category || 'photography'
  );
  const [notifyClientOnShare, setNotifyClientOnShare] = useState<boolean>(
    workspace?.default_project_settings?.notify_client_on_share ?? true
  );

  const [requireAssignmentForMembers, setRequireAssignmentForMembers] = useState<boolean>(
    workspace?.team_settings?.require_assignment_for_members ?? true
  );
  const [allowManagersInviteClients, setAllowManagersInviteClients] = useState<boolean>(
    workspace?.team_settings?.allow_managers_to_invite_clients ?? true
  );
  const [allowEditorsPublishWebsites, setAllowEditorsPublishWebsites] = useState<boolean>(
    workspace?.team_settings?.allow_editors_to_publish_websites ?? true
  );
  const [invitationExpiryDays, setInvitationExpiryDays] = useState<number>(
    workspace?.team_settings?.invitation_expiry_days ?? 7
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    setter: (val: string | null) => void,
    allowSvg = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await processProfileOrLogoFile(file, { allowSvg });
    if (res.error || !res.dataUrl) {
      setErrorMsg(res.error || 'Please select an image under 5 MB.');
      return;
    }
    setter(res.dataUrl);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!workspace) {
      setErrorMsg('Workspace record is not available yet.');
      return;
    }
    if (studioName.trim().length < 2) {
      setErrorMsg('Workspace name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      const defaultProjectSettings: DefaultProjectSettings = {
        default_visibility: defaultVisibility,
        default_revision_limit: Math.max(0, Math.min(50, defaultRevisionLimit)),
        default_download_permission_mode: defaultDownloadMode,
        default_template_category: defaultTemplateCategory,
        notify_client_on_share: notifyClientOnShare,
      };
      const teamSettings: TeamGovernanceSettings = {
        require_assignment_for_members: requireAssignmentForMembers,
        allow_managers_to_invite_clients: allowManagersInviteClients,
        allow_editors_to_publish_websites: allowEditorsPublishWebsites,
        invitation_expiry_days: Math.max(1, Math.min(60, invitationExpiryDays)),
      };

      const res = await updateWorkspaceSettings(accessToken, userId, workspace.id, {
        fullName,
        avatarUrl,
        studioName,
        slug,
        tagline,
        description,
        profession,
        contactEmail,
        contactPhone,
        websiteUrl,
        primaryColor,
        accentColor,
        backgroundColor,
        logoUrl,
        defaultProjectSettings,
        teamSettings,
      });

      if (res.error) {
        setErrorMsg(res.error);
        return;
      }

      await onSaved();
      setSuccessMsg('Workspace settings and brand identity saved to Supabase.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:border-[#315BDB] focus:outline-none studio-transition';

  const previewButtonInk = isLightHexColor(accentColor) ? '#24262B' : '#FFFFFF';

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
            Workspace Management
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
            Configure your studio identity, contact channels, creative discipline, and client-facing
            brand palette.
          </p>
        </div>

        <Button
          type="submit"
          disabled={saving}
          icon={<Save className="w-4 h-4" />}
          className="self-start sm:self-auto"
        >
          {saving ? 'Saving Changes...' : 'Save Workspace'}
        </Button>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {successMsg && (
        <NotificationBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />
      )}

      {/* Workspace Identity & Description */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
          <Building2 className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Studio Identity &amp; Contact Information
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label htmlFor="ws-studio-name" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Workspace / Studio Name
            </label>
            <input
              id="ws-studio-name"
              type="text"
              required
              value={studioName}
              onChange={(e) => setStudioName(e.target.value)}
              placeholder="Atelier Kola Studio"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-slug" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Workspace Handle (URL Slug)
            </label>
            <input
              id="ws-slug"
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="atelier-kola"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-full-name" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Creator Full Name
            </label>
            <input
              id="ws-full-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Tunde Adeyemi"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-tagline" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Identity Tagline
            </label>
            <input
              id="ws-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Editorial photography & spatial brand systems"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-email" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Contact Email
            </label>
            <input
              id="ws-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="studio@example.com"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-phone" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Phone Number
            </label>
            <input
              id="ws-phone"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+234 800 000 0000"
              className={inputClass}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ws-website" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Website URL
          </label>
          <input
            id="ws-website"
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://yourstudio.com"
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ws-description" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Business Description
          </label>
          <textarea
            id="ws-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your creative practice, typical deliverables, and client handover standards."
            className={inputClass}
          />
        </div>
      </div>

      {/* Creative Profession */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
          Primary Creative Profession
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CREATIVE_PROFESSIONS.map((item) => {
            const active = profession === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setProfession(item.value)}
                className={`text-left rounded-xl border p-3.5 studio-transition ${
                  active
                    ? 'border-[#315BDB] bg-[#DCE5F8]/55 dark:border-[#315BDB] dark:bg-[#315BDB]/20 text-[#24262B] dark:text-[#F6F3ED]'
                    : 'border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB]/50'
                }`}
              >
                <div className="text-[1rem] font-semibold leading-[1.35]">{item.label}</div>
                <div
                  className={`text-[0.8125rem] font-normal leading-[1.5] mt-1 ${
                    active ? 'text-[#1D3E9E] dark:text-[#B8CBFF]' : 'text-[#5B5F68] dark:text-[#9397A1]'
                  }`}
                >
                  {item.summary}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Media Assets & Brand Colors */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
          <Palette className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Business Logo, Profile Image &amp; Brand Colors
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              <span>Business Logo</span>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl(null)}
                  className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-red-600 dark:text-red-400 hover:underline whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer hover:border-[#315BDB] studio-transition">
              <div className="w-14 h-14 rounded-lg bg-white dark:bg-[#2A2D34] border border-[#E7E5DF] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                {logoUrl ? (
                  <img src={logoUrl} alt="Business logo" referrerPolicy="no-referrer" className="w-full h-full object-contain p-1.5" />
                ) : (
                  <Building2 className="w-5 h-5 text-[#727680] dark:text-[#9397A1]" />
                )}
              </div>
              <div>
                <div className="text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <span>Upload business logo</span>
                </div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] mt-0.5">
                  PNG, SVG, JPG or WebP up to 5 MB
                </div>
              </div>
              <input
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                onChange={(e) => void handleImageUpload(e, setLogoUrl, true)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              <span>Profile Image</span>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-red-600 dark:text-red-400 hover:underline whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer hover:border-[#315BDB] studio-transition">
              <div className="w-14 h-14 rounded-full bg-white dark:bg-[#2A2D34] border border-[#E7E5DF] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Profile avatar" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-5 h-5 text-[#727680] dark:text-[#9397A1]" />
                )}
              </div>
              <div>
                <div className="text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#315BDB] dark:text-[#7D9CF4]" />
                  <span>Upload profile photo</span>
                </div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#727680] dark:text-[#9397A1] mt-0.5">
                  PNG, JPG or WebP up to 5 MB
                </div>
              </div>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleImageUpload(e, setAvatarUrl, false)}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Brand Palette Presets
          </div>
          <div className="flex flex-wrap gap-2">
            {BRAND_PALETTE_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setPrimaryColor(preset.primary);
                  setAccentColor(preset.accent);
                  setBackgroundColor(preset.background);
                }}
                className="inline-flex items-center gap-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB] whitespace-nowrap studio-transition"
              >
                <span className="flex items-center gap-1">
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: preset.primary }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: preset.accent }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: preset.background }}
                  />
                </span>
                <span>{preset.name}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <label className="flex items-center justify-between rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.8125rem] font-normal leading-[1.5]">
              <span>Primary</span>
              <span className="flex items-center gap-2 text-[0.75rem] font-medium tabular-nums">
                {primaryColor}
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-6 h-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
            </label>
            <label className="flex items-center justify-between rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.8125rem] font-normal leading-[1.5]">
              <span>Accent</span>
              <span className="flex items-center gap-2 text-[0.75rem] font-medium tabular-nums">
                {accentColor}
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-6 h-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
            </label>
            <label className="flex items-center justify-between rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.8125rem] font-normal leading-[1.5]">
              <span>Portal Surface</span>
              <span className="flex items-center gap-2 text-[0.75rem] font-medium tabular-nums">
                {backgroundColor}
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                  className="w-6 h-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
            </label>
          </div>
        </div>

        {/* Live Client Portal Header Preview */}
        <div className="space-y-2 pt-2">
          <div className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Client Portal Branding Preview
          </div>
          <div
            className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-4"
            style={{ backgroundColor, color: primaryColor }}
          >
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img src={logoUrl} alt="Logo preview" referrerPolicy="no-referrer" className="h-8 w-auto object-contain" />
              ) : (
                <span className="text-[1rem] font-semibold leading-[1.35]">
                  {studioName || 'Your Studio'}
                </span>
              )}
              <span className="text-[0.8125rem] font-normal opacity-75">
                {tagline || 'Client Presentation'}
              </span>
            </div>
            <span
              className="rounded-[10px] px-3.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: previewButtonInk }}
            >
              Approve Deliverables
            </span>
          </div>
        </div>
      </div>

      {/* Default Project Preferences */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
          <FolderKanban className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Default Project Preferences
          </h2>
        </div>
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          Pre-populate newly created studio projects with consistent visibility, revision limits, presentation layout, and original download rules.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label htmlFor="ws-default-visibility" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Default Project Visibility
            </label>
            <select
              id="ws-default-visibility"
              value={defaultVisibility}
              onChange={(e) => setDefaultVisibility(e.target.value as ProjectVisibility)}
              className={inputClass}
            >
              {PROJECT_VISIBILITIES.map((vis) => (
                <option key={vis.value} value={vis.value}>
                  {vis.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-default-category" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Default Presentation Template
            </label>
            <select
              id="ws-default-category"
              value={defaultTemplateCategory}
              onChange={(e) => setDefaultTemplateCategory(e.target.value as TemplateCategory)}
              className={inputClass}
            >
              {PROJECT_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-default-download-mode" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Default Download Permission Mode
            </label>
            <select
              id="ws-default-download-mode"
              value={defaultDownloadMode}
              onChange={(e) => setDefaultDownloadMode(e.target.value as DownloadPermissionModeSetting)}
              className={inputClass}
            >
              <option value="free">Immediate Downloads Unlocked</option>
              <option value="approval_required">Require Client Approval</option>
              <option value="payment_required">Require Payment Verification</option>
              <option value="approval_and_payment">Require Approval &amp; Payment</option>
              <option value="disabled">Preview Only (Downloads Locked)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-default-revisions" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
              Default Revision Allowance (Rounds)
            </label>
            <input
              id="ws-default-revisions"
              type="number"
              min={0}
              max={50}
              value={defaultRevisionLimit}
              onChange={(e) => setDefaultRevisionLimit(Math.max(0, Number(e.target.value) || 0))}
              className={`${inputClass} tabular-nums`}
            />
          </div>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
          <input
            type="checkbox"
            checked={notifyClientOnShare}
            onChange={(e) => setNotifyClientOnShare(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#315BDB]"
          />
          <div>
            <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
              Automatically alert clients when deliverables are published or shared
            </div>
            <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
              Triggers portal and email notifications (subject to client preference settings) when a project moves into client review.
            </div>
          </div>
        </label>
      </div>

      {/* Team Governance Policies */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex items-center gap-2 text-[#24262B] dark:text-[#F6F3ED]">
          <ShieldCheck className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Team Governance &amp; Access Policies
          </h2>
        </div>
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          Enforce server-side role boundaries across project managers, editors, and viewers inside this workspace.
        </p>

        <div className="space-y-3">
          <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={requireAssignmentForMembers}
              onChange={(e) => setRequireAssignmentForMembers(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#315BDB]"
            />
            <div>
              <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                Restrict Editors &amp; Viewers to explicitly assigned projects
              </div>
              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                When enabled, non-admin team members only view and edit projects listed in their Project Team Assignments.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={allowManagersInviteClients}
              onChange={(e) => setAllowManagersInviteClients(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#315BDB]"
            />
            <div>
              <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                Allow Project Managers to invite &amp; manage clients
              </div>
              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                Grants Project Managers permission to send client portal invitations for their assigned deliverables.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={allowEditorsPublishWebsites}
              onChange={(e) => setAllowEditorsPublishWebsites(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#315BDB]"
            />
            <div>
              <div className="text-[0.875rem] font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                Allow Editors to publish project presentation websites
              </div>
              <div className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                If unchecked, only Owners, Admins, and Project Managers may push live showcase website updates.
              </div>
            </div>
          </label>
        </div>

        <div className="max-w-xs space-y-1.5">
          <label htmlFor="ws-invite-expiry" className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#C5C8CE]">
            Team Invitation Expiry (Days)
          </label>
          <input
            id="ws-invite-expiry"
            type="number"
            min={1}
            max={60}
            value={invitationExpiryDays}
            onChange={(e) => setInvitationExpiryDays(Math.max(1, Math.min(60, Number(e.target.value) || 7)))}
            className={`${inputClass} tabular-nums`}
          />
        </div>
      </div>
    </form>
  );
}
