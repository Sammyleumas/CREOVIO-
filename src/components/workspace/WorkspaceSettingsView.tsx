import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Palette,
  Save,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { CREATIVE_PROFESSIONS, type CreativeProfession, type Profile, type Workspace } from '../../types/database';
import { updateWorkspaceSettings } from '../../lib/workspaceApi';
import { processProfileOrLogoFile } from '../../lib/imageUploadHelper';

interface WorkspaceSettingsViewProps {
  accessToken: string;
  userId: string;
  profile: Profile | null;
  workspace: Workspace | null;
  onSaved: () => Promise<void>;
}

const BRAND_PALETTE_PRESETS = [
  { name: 'CREOVIO Studio', primary: '#171918', accent: '#B7D96C', background: '#F7F7F4' },
  { name: 'Warm Editorial', primary: '#1E1B18', accent: '#D4A373', background: '#FAF8F5' },
  { name: 'Gallery Slate', primary: '#0F172A', accent: '#38BDF8', background: '#F8FAFC' },
  { name: 'Monochrome Print', primary: '#111111', accent: '#52525B', background: '#FFFFFF' },
];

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
  const [primaryColor, setPrimaryColor] = useState(workspace?.primary_color || '#171918');
  const [accentColor, setAccentColor] = useState(workspace?.accent_color || '#B7D96C');
  const [backgroundColor, setBackgroundColor] = useState(workspace?.background_color || '#F7F7F4');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url || null);
  const [logoUrl, setLogoUrl] = useState<string | null>(workspace?.logo_url || null);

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

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Workspace Management</h1>
          <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] mt-1">
            Configure your studio identity, contact channels, creative discipline, and client-facing
            brand palette.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-5 py-2.5 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving Changes...' : 'Save Workspace'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-800 dark:text-red-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Workspace Identity & Description */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-6">
        <div className="flex items-center gap-2 font-display text-base font-semibold">
          <Building2 className="w-4 h-4" />
          <h2>Studio Identity & Contact Information</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label htmlFor="ws-studio-name" className="block text-xs font-medium">
              Workspace / Studio Name
            </label>
            <input
              id="ws-studio-name"
              type="text"
              required
              value={studioName}
              onChange={(e) => setStudioName(e.target.value)}
              placeholder="Atelier Kola Studio"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-slug" className="block text-xs font-medium">
              Workspace Handle (URL Slug)
            </label>
            <input
              id="ws-slug"
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="atelier-kola"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm font-mono focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-full-name" className="block text-xs font-medium">
              Creator Full Name
            </label>
            <input
              id="ws-full-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Tunde Adeyemi"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-tagline" className="block text-xs font-medium">
              Identity Tagline
            </label>
            <input
              id="ws-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Editorial photography & spatial brand systems"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-email" className="block text-xs font-medium">
              Contact Email
            </label>
            <input
              id="ws-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="studio@example.com"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ws-phone" className="block text-xs font-medium">
              Phone Number
            </label>
            <input
              id="ws-phone"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+234 800 000 0000"
              className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ws-website" className="block text-xs font-medium">
            Website URL
          </label>
          <input
            id="ws-website"
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://yourstudio.com"
            className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ws-description" className="block text-xs font-medium">
            Business Description
          </label>
          <textarea
            id="ws-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your creative practice, typical deliverables, and client handover standards."
            className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
          />
        </div>
      </div>

      {/* Creative Profession */}
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold">Primary Creative Profession</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CREATIVE_PROFESSIONS.map((item) => {
            const active = profession === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setProfession(item.value)}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  active
                    ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] hover:border-[#171918]/40 dark:hover:border-white/30'
                }`}
              >
                <div className="text-xs font-semibold">{item.label}</div>
                <div
                  className={`text-[11px] mt-1 leading-relaxed ${
                    active ? 'text-[#DCDDDA] dark:text-[#252925]' : 'text-[#6C706C] dark:text-[#9CA19C]'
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
      <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-6">
        <div className="flex items-center gap-2 font-display text-base font-semibold">
          <Palette className="w-4 h-4" />
          <h2>Business Logo, Profile Image & Brand Colors</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Business Logo</span>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl(null)}
                  className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 cursor-pointer hover:border-[#171918] dark:hover:border-[#B7D96C]">
              <div className="w-14 h-14 rounded-lg bg-white dark:bg-[#252925] border border-[#DCDDDA] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                {logoUrl ? (
                  <img src={logoUrl} alt="Business logo" className="w-full h-full object-contain p-1.5" />
                ) : (
                  <Building2 className="w-5 h-5 text-[#6C706C]" />
                )}
              </div>
              <div className="text-xs">
                <div className="font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload business logo</span>
                </div>
                <div className="text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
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
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Profile Image</span>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 cursor-pointer hover:border-[#171918] dark:hover:border-[#B7D96C]">
              <div className="w-14 h-14 rounded-full bg-white dark:bg-[#252925] border border-[#DCDDDA] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Profile avatar" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-5 h-5 text-[#6C706C]" />
                )}
              </div>
              <div className="text-xs">
                <div className="font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload profile photo</span>
                </div>
                <div className="text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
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
          <div className="text-xs font-medium">Brand Palette Presets</div>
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
                className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-1.5 text-xs font-medium hover:border-[#171918] dark:hover:border-[#B7D96C]"
              >
                <span className="flex items-center gap-1">
                  <span
                    className="w-3 h-3 rounded-full border border-black/10"
                    style={{ backgroundColor: preset.primary }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/10"
                    style={{ backgroundColor: preset.accent }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/10"
                    style={{ backgroundColor: preset.background }}
                  />
                </span>
                <span>{preset.name}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <label className="flex items-center justify-between rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs">
              <span>Primary</span>
              <span className="flex items-center gap-2 font-mono">
                {primaryColor}
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-6 h-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
            </label>
            <label className="flex items-center justify-between rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs">
              <span>Accent</span>
              <span className="flex items-center gap-2 font-mono">
                {accentColor}
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-6 h-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
            </label>
            <label className="flex items-center justify-between rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3 py-2 text-xs">
              <span>Portal Surface</span>
              <span className="flex items-center gap-2 font-mono">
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
          <div className="text-xs font-medium">Client Portal Branding Preview</div>
          <div
            className="rounded-xl border border-[#DCDDDA] dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-4"
            style={{ backgroundColor, color: primaryColor }}
          >
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img src={logoUrl} alt="Logo preview" className="h-8 w-auto object-contain" />
              ) : (
                <span className="font-display font-bold text-base">
                  {studioName || 'Your Studio'}
                </span>
              )}
              <span className="text-xs opacity-70">{tagline || 'Client Presentation'}</span>
            </div>
            <span
              className="rounded-lg px-3.5 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: accentColor, color: primaryColor }}
            >
              Approve Deliverables
            </span>
          </div>
        </div>
      </div>
    </form>
  );
}
