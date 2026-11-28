import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  FolderKanban,
  KeyRound,
  Layers,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { PUBLIC_SHOWCASES } from '../data/publicShowcases';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/BrandLogo';
import type { AppRoute } from '../components/layout/Navbar';

interface GuestWorkspacePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function GuestWorkspacePage({ onNavigate }: GuestWorkspacePageProps) {
  const { theme, toggleTheme } = useAuth();
  const [filter, setFilter] = useState<'all' | 'photography' | 'brand_identity' | 'videography'>(
    'all'
  );
  const [tokenOrUrlInput, setTokenOrUrlInput] = useState('');
  const [tokenInputError, setTokenInputError] = useState<string | null>(null);

  const handleOpenPrivateLink = (e: FormEvent) => {
    e.preventDefault();
    setTokenInputError(null);
    const raw = tokenOrUrlInput.trim();
    if (!raw) return;

    const guestMatch = raw.match(/\/guest\/([a-f0-9]{16,128})/i);
    if (guestMatch) {
      onNavigate(`/guest/${guestMatch[1]}` as AppRoute);
      return;
    }
    const inviteMatch = raw.match(/\/invite\/([a-f0-9]{16,128})/i);
    if (inviteMatch) {
      onNavigate(`/invite/${inviteMatch[1]}` as AppRoute);
      return;
    }
    const slugMatch = raw.match(/\/p\/([a-z0-9-]+)/i);
    if (slugMatch) {
      onNavigate(`/p/${slugMatch[1]}` as AppRoute);
      return;
    }
    if (/^[a-f0-9]{32,128}$/i.test(raw)) {
      onNavigate(`/guest/${raw}` as AppRoute);
      return;
    }
    setTokenInputError(
      'Paste a full /guest/..., /invite/..., or /p/... link (or a valid hex guest token).'
    );
  };

  const projects = Object.values(PUBLIC_SHOWCASES).filter(
    (item) => filter === 'all' || item.project.template_category === filter
  );

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* Top Bar */}
      <header className="border-b border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1C1F1D]">
        <div className="mx-auto max-w-[1320px] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
            <span className="text-[#DCDDDA] dark:text-white/20">/</span>
            <BrandLogo size="sm" />
            <span className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
              Guest Access
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#252925]"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/auth')}
              className="rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] whitespace-nowrap"
            >
              Sign In / Create Studio
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-6 py-12 space-y-10">
        {/* Guest Overview */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-[#6C706C] dark:text-[#B7D96C]">
              No Account Required &middot; Public Client Presentations
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
              Explore live client delivery portals as a guest
            </h1>
            <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
              Open any shared creative project below to test photography proofing, brand identity
              delivery, cinema review notes, and zero-loss SHA-256 original file verification
              without signing in.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-white dark:bg-[#252925] border border-[#DCDDDA] dark:border-white/10 self-start">
            {[
              { id: 'all', label: 'All' },
              { id: 'photography', label: 'Photography' },
              { id: 'brand_identity', label: 'Brand Identity' },
              { id: 'videography', label: 'Videography' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setFilter(tab.id as 'all' | 'photography' | 'brand_identity' | 'videography')
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Private Tokenized Guest / Invite Link Entry */}
        <form
          onSubmit={handleOpenPrivateLink}
          className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-0.5">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#567617] dark:text-[#B7D96C]" />
              <span>Have a private studio guest or invitation link?</span>
            </div>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
              Paste your shared guest URL, invitation URL, or project slug to open it directly.
            </p>
            {tokenInputError && (
              <p className="text-xs text-red-700 dark:text-red-300 pt-1">{tokenInputError}</p>
            )}
          </div>
          <div className="flex items-center gap-2 w-full md:w-auto md:min-w-[380px]">
            <input
              type="text"
              value={tokenOrUrlInput}
              onChange={(e) => setTokenOrUrlInput(e.target.value)}
              placeholder="Paste /guest/..., /invite/..., or token"
              aria-label="Private guest or invitation URL"
              className="flex-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#171918] px-3.5 py-2 text-xs focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#171918] dark:bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#F7F7F4] dark:text-[#171918] whitespace-nowrap"
            >
              Open Link
            </button>
          </div>
        </form>

        {/* Public Project Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {projects.map((item) => (
            <div
              key={item.slug}
              className="rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-video bg-[#171918] overflow-hidden">
                  <img
                    src={item.project.cover_image_url}
                    alt={item.project.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-3">
                  <div className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                    {item.studio.name} &middot; {item.project.status.replace(/_/g, ' ')}
                  </div>
                  <h2 className="font-display text-lg font-bold leading-snug">
                    {item.project.title}
                  </h2>
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                    {item.project.description}
                  </p>
                </div>
              </div>

              <div className="px-6 pb-6 pt-3 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between text-xs">
                <span className="font-mono text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                  {item.files.length} files &middot; /p/{item.slug}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(`/p/${item.slug}` as AppRoute)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline whitespace-nowrap"
                >
                  <span>Open Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* What Guest Access Supports */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
          {[
            {
              icon: Layers,
              title: 'Zero-Login Client Review',
              body: 'Clients open private share URLs (/p/project-slug) directly in any browser without creating an account.',
            },
            {
              icon: FolderKanban,
              title: 'Optional Passcode & Expiry',
              body: 'Creators can protect any public share link with a server-verified passcode and automatic expiration date.',
            },
            {
              icon: ShieldCheck,
              title: 'Policy-Enforced Originals',
              body: 'Even on public links, original downloads remain locked until approval and/or Paystack payment clears.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 space-y-2.5"
              >
                <Icon className="w-5 h-5 text-[#171918] dark:text-[#B7D96C]" />
                <h3 className="font-display font-semibold text-base">{card.title}</h3>
                <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                  {card.body}
                </p>
              </div>
            );
          })}
        </div>

        {/* Direct Share Link Tester */}
        <div className="rounded-2xl bg-[#171918] dark:bg-[#252925] text-[#F7F7F4] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold">Ready to launch your own studio?</h2>
            <p className="text-sm text-[#DCDDDA]">
              Create an account anytime to upload your own originals and publish custom share URLs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/p/lumina-editorial' as AppRoute)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-5 py-3 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] whitespace-nowrap"
          >
            <span>Launch Photography Guest Portal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </main>
    </div>
  );
}
