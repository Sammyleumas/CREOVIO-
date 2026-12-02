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
import { Button, Input, StatusIndicator } from '../components/ui';
import { getStatusLabel, getStatusTone } from '../components/workspace/helpers';
import type { ProjectStatus } from '../types/database';

interface GuestWorkspacePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function GuestWorkspacePage({ onNavigate }: GuestWorkspacePageProps) {
  const { theme, toggleTheme } = useAuth();
  const [filter, setFilter] = useState<
    'all' | 'photography' | 'brand_identity' | 'videography' | 'web_design_dev'
  >('all');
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
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
            <span className="text-[#E7E5DF] dark:text-white/20">/</span>
            <BrandLogo size="sm" />
            <span className="hidden sm:inline text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] whitespace-nowrap">
              Guest Access
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2.5 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34] studio-transition"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Button size="sm" onClick={() => onNavigate('/auth')}>
              Creator Sign In
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] p-5 sm:p-8 sm:py-12 space-y-10">
        {/* Guest Overview */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-[0.75rem] font-semibold leading-[1.35] text-[#315BDB] dark:text-[#7D9CF4]">
              No Client Sign-In Required &middot; Direct Project Viewing
            </p>
            <h1 className="font-editorial text-[2rem] sm:text-[2.5rem] font-normal leading-[1.15] tracking-[-0.015em]">
              View your creative deliverables without signing in
            </h1>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
              Clients never need an account or password to check their work. Paste your studio
              project link below or explore sample presentations and SHA-256 original file
              deliveries right away.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-[10px] bg-white dark:bg-[#1E2025] border border-[#E7E5DF] dark:border-white/10 self-start">
            {[
              { id: 'all', label: 'All' },
              { id: 'photography', label: 'Photography' },
              { id: 'brand_identity', label: 'Brand Identity' },
              { id: 'videography', label: 'Videography' },
              { id: 'web_design_dev', label: 'Web Design' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setFilter(
                    tab.id as
                      | 'all'
                      | 'photography'
                      | 'brand_identity'
                      | 'videography'
                      | 'web_design_dev'
                  )
                }
                className={`px-3 py-1.5 text-[0.875rem] font-semibold leading-[1.2] rounded-[7px] studio-transition whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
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
          className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
        >
          <div className="space-y-1">
            <div className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#315BDB] dark:text-[#7D9CF4]" />
              <span>Have a private studio guest or invitation link?</span>
            </div>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
              Paste your shared guest URL, invitation URL, or project slug to open it directly.
            </p>
            {tokenInputError && (
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#9A4229] dark:text-[#F5B5A2] pt-1">
                {tokenInputError}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5 w-full md:w-auto md:min-w-[400px]">
            <Input
              type="text"
              value={tokenOrUrlInput}
              onChange={(e) => setTokenOrUrlInput(e.target.value)}
              placeholder="Paste /guest/..., /invite/..., or token"
              aria-label="Private guest or invitation URL"
            />
            <Button type="submit" variant="secondary">
              Open Link
            </Button>
          </div>
        </form>

        {/* Public Project Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {projects.map((item) => {
            const st = item.project.status as ProjectStatus;
            return (
              <div
                key={item.slug}
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-hidden flex flex-col justify-between shadow-[0_1px_2px_rgba(36,38,43,0.04)] hover:border-[#315BDB]/45 studio-transition"
              >
                <div>
                  <div className="aspect-video bg-[#24262B] overflow-hidden">
                    <img
                      src={item.project.cover_image_url}
                      alt={item.project.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] truncate">
                        {item.studio.name}
                      </span>
                      <StatusIndicator label={getStatusLabel(st)} tone={getStatusTone(st)} />
                    </div>
                    <h2 className="text-[1rem] font-semibold leading-[1.35]">
                      {item.project.title}
                    </h2>
                    <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                      {item.project.description}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-3 border-t border-[#E7E5DF] dark:border-white/10 flex items-center justify-between">
                  <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                    {item.files.length} files &middot; /p/{item.slug}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/p/${item.slug}` as AppRoute)}
                    className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap"
                  >
                    <span>Open Portal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* What Guest Access Supports */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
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
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 space-y-2.5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
              >
                <div className="w-9 h-9 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-[1rem] font-semibold leading-[1.35]">{card.title}</h3>
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                  {card.body}
                </p>
              </div>
            );
          })}
        </div>

        {/* Direct Share Link CTA */}
        <div className="rounded-2xl bg-[#24262B] dark:bg-[#1E2025] border border-[#24262B] dark:border-white/10 text-[#F6F3ED] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
              Ready to launch your own studio?
            </h2>
            <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#C5C8CE]">
              Create an account anytime to upload your own originals and publish custom share URLs.
            </p>
          </div>
          <Button size="lg" onClick={() => onNavigate('/p/lumina-editorial' as AppRoute)}>
            <span>Launch Photography Guest Portal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
        </div>
      </main>
    </div>
  );
}
