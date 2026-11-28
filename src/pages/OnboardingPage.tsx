import { useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Building2, Moon, Palette, Sun, Upload, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { processProfileOrLogoFile } from '../lib/imageUploadHelper';
import { CREATIVE_PROFESSIONS, type CreativeProfession } from '../types/database';
import { BrandLogo } from '../components/common/BrandLogo';
import type { AppRoute } from '../components/layout/Navbar';

interface OnboardingPageProps {
  onNavigate: (route: AppRoute) => void;
}

const BRAND_PALETTE_PRESETS = [
  { name: 'CREOVIO Studio', primary: '#171918', accent: '#B7D96C', background: '#F7F7F4' },
  { name: 'Warm Editorial', primary: '#1E1B18', accent: '#D4A373', background: '#FAF8F5' },
  { name: 'Gallery Slate', primary: '#0F172A', accent: '#38BDF8', background: '#F8FAFC' },
  { name: 'Monochrome Print', primary: '#111111', accent: '#52525B', background: '#FFFFFF' },
];

export function OnboardingPage({ onNavigate }: OnboardingPageProps) {
  const { user, session, profile, workspace, theme, toggleTheme, refreshWorkspace } = useAuth();

  const [fullName, setFullName] = useState(
    profile?.full_name || (user?.user_metadata?.full_name as string) || ''
  );
  const [studioName, setStudioName] = useState(workspace?.studio_name || '');
  const [profession, setProfession] = useState<CreativeProfession>(
    workspace?.profession || profile?.creative_profession || 'photographer'
  );
  const [contactEmail, setContactEmail] = useState(
    workspace?.contact_email || user?.email || ''
  );
  const [phone, setPhone] = useState(workspace?.contact_phone || profile?.phone || '');
  const [websiteUrl, setWebsiteUrl] = useState(workspace?.website_url || '');
  const [primaryColor, setPrimaryColor] = useState(workspace?.primary_color || '#171918');
  const [accentColor, setAccentColor] = useState(workspace?.accent_color || '#B7D96C');
  const [backgroundColor, setBackgroundColor] = useState(workspace?.background_color || '#F7F7F4');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(profile?.avatar_url || null);
  const [logoPreview, setLogoPreview] = useState<string | null>(workspace?.logo_url || null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImageSelect = async (
    e: ChangeEvent<HTMLInputElement>,
    setter: (val: string | null) => void,
    allowSvg = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const res = await processProfileOrLogoFile(file, { allowSvg });
    if (res.error || !res.dataUrl) {
      setErrorMsg(res.error || 'Image upload failed.');
      return;
    }
    setter(res.dataUrl);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!session || !user) {
      setErrorMsg('You must be signed in to complete creator onboarding.');
      return;
    }
    setSaving(true);

    try {
      const response = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          fullName,
          studioName,
          profession,
          contactEmail,
          phone,
          websiteUrl,
          primaryColor,
          accentColor,
          backgroundColor,
          avatarUrl: avatarPreview,
          logoUrl: logoPreview,
        }),
      });

      if (response.ok) {
        await refreshWorkspace();
        onNavigate('/workspace');
        return;
      }

      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      const supabaseClient = getSupabaseClient();
      if (response.status === 503 && supabaseClient) {
        const { error: pErr } = await supabaseClient.from('profiles').upsert({
          id: user.id,
          email: user.email ?? contactEmail,
          full_name: fullName.trim(),
          role: 'creator',
          creative_profession: profession,
          phone: phone.trim() || null,
          avatar_url: avatarPreview,
          onboarding_completed: true,
        });
        if (pErr) {
          setErrorMsg(pErr.message);
          return;
        }

        const slug = `${studioName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 36)}-${Math.random().toString(36).slice(2, 6)}`;

        const { error: wErr } = await supabaseClient.from('workspaces').insert({
          owner_id: user.id,
          studio_name: studioName.trim(),
          slug,
          profession,
          contact_email: contactEmail.trim(),
          contact_phone: phone.trim() || null,
          website_url: websiteUrl.trim().startsWith('https://') ? websiteUrl.trim() : null,
          primary_color: primaryColor,
          accent_color: accentColor,
          background_color: backgroundColor,
          logo_url: logoPreview,
        });
        if (wErr) {
          setErrorMsg(wErr.message);
          return;
        }

        await refreshWorkspace();
        onNavigate('/workspace');
        return;
      }

      setErrorMsg(errData.error || 'Failed to save onboarding details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] px-6 py-12 transition-colors">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex items-center justify-between border-b border-[#DCDDDA] dark:border-white/10 pb-6">
          <div>
            <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
              Creator Onboarding
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight mt-1">
              Configure your studio identity
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925] hover:opacity-90 transition-opacity"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <BrandLogo size="sm" />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-800 dark:text-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Identity & Studio */}
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 sm:p-8 space-y-6">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              <span>01. Studio Profile & Contact</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label htmlFor="onb-name" className="block text-xs font-medium">
                  Full Name
                </label>
                <input
                  id="onb-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Elena Vance"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onb-studio" className="block text-xs font-medium">
                  Business or Studio Name
                </label>
                <input
                  id="onb-studio"
                  type="text"
                  required
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder="Vance Architectural Studio"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onb-email" className="block text-xs font-medium">
                  Public Studio Email
                </label>
                <input
                  id="onb-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="hello@vancestudio.com"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onb-phone" className="block text-xs font-medium">
                  Contact Phone (Optional)
                </label>
                <input
                  id="onb-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 019-2834"
                  className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="onb-web" className="block text-xs font-medium">
                Studio Website (Optional, https://)
              </label>
              <input
                id="onb-web"
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://vancestudio.com"
                className="w-full rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2.5 text-sm focus:border-[#171918] dark:focus:border-[#B7D96C] focus:outline-none"
              />
            </div>
          </div>

          {/* Primary Creative Profession */}
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="font-display text-lg font-semibold">02. Primary Creative Discipline</h2>
              <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
                Sets your default project template. You can still use all 5 presentation templates
                inside your workspace.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CREATIVE_PROFESSIONS.map((item) => {
                const selected = profession === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setProfession(item.value)}
                    className={`text-left rounded-xl border p-4 transition-colors ${
                      selected
                        ? 'border-[#171918] dark:border-[#B7D96C] bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                        : 'border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] hover:border-[#171918]/50 dark:hover:border-white/30'
                    }`}
                  >
                    <div className="text-sm font-semibold">{item.label}</div>
                    <div
                      className={`text-xs mt-1 leading-relaxed ${
                        selected
                          ? 'text-[#DCDDDA] dark:text-[#252925]'
                          : 'text-[#4F544F] dark:text-[#9CA19C]'
                      }`}
                    >
                      {item.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visual Assets & Brand Palette */}
          <div className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 sm:p-8 space-y-6">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Palette className="w-4 h-4" />
              <span>03. Profile Picture, Business Logo & Brand Colors</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <span className="block text-xs font-medium">Profile Picture</span>
                <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 cursor-pointer hover:border-[#171918] dark:hover:border-[#B7D96C]">
                  <div className="w-12 h-12 rounded-full bg-white dark:bg-[#252925] border border-[#DCDDDA] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar preview" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-5 h-5 text-[#6C706C]" />
                    )}
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload portrait</span>
                    </div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                      PNG, JPG or WebP up to 5 MB
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleImageSelect(e, setAvatarPreview, false)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium">Business Logo</span>
                <label className="flex items-center gap-4 rounded-xl border border-dashed border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] p-4 cursor-pointer hover:border-[#171918] dark:hover:border-[#B7D96C]">
                  <div className="w-12 h-12 rounded-lg bg-white dark:bg-[#252925] border border-[#DCDDDA] dark:border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Studio logo preview" className="w-full h-full object-contain p-1" />
                    ) : (
                      <Building2 className="w-5 h-5 text-[#6C706C]" />
                    )}
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload studio mark</span>
                    </div>
                    <div className="text-[#6C706C] dark:text-[#9CA19C] mt-0.5">
                      PNG, SVG, JPG or WebP up to 5 MB
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    onChange={(e) => void handleImageSelect(e, setLogoPreview, true)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <div className="text-xs font-medium">Preferred Client Presentation Palette</div>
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
                  <span>Surface</span>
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
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-sm text-[#4F544F] dark:text-[#B8BCB8] hover:text-[#171918] dark:hover:text-white"
            >
              Return to Landing Page
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-6 py-3 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors disabled:opacity-50"
            >
              <span>{saving ? 'Saving Workspace...' : 'Save & Enter Workspace'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
