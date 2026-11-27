import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FileCheck2,
  FolderLock,
  Layers,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UploadCloud,
} from 'lucide-react';
import { FloatingCameraHero } from '../components/hero/FloatingCameraHero';
import type { AppRoute } from '../components/layout/Navbar';
import { Footer } from '../components/layout/Footer';
import { useAuth } from '../context/AuthContext';

interface LandingPageProps {
  onNavigate: (route: AppRoute, hash?: string) => void;
  onOpenSetupGuide: () => void;
  isAuthenticated: boolean;
}

type TemplateKey = 'photography' | 'videography' | 'graphic_design' | 'brand_identity' | 'web_design_dev';

const TEMPLATE_SHOWCASE: Record<
  TemplateKey,
  {
    label: string;
    headline: string;
    summary: string;
    formats: string;
    image: string;
    imageAlt: string;
    highlights: string[];
  }
> = {
  photography: {
    label: 'Photography',
    headline: 'Editorial proof galleries with lossless RAW & TIFF handover',
    summary:
      'Present full shoots in curated masonry collections with EXIF specs, client favorite selections, and untouched original downloads.',
    formats: 'JPG · PNG · TIFF · RAW (DNG / CR3 / NEF / ARW)',
    image: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
    imageAlt: 'High-contrast architectural editorial photography gallery showcase',
    highlights: [
      'Full-bleed photographic hero & multi-album curation',
      'Client proofing selection & fullscreen lightbox',
      'Byte-identical original binary downloads via signed URLs',
    ],
  },
  videography: {
    label: 'Videography',
    headline: 'Cinema screening room with frame-accurate timestamp notes',
    summary:
      'Deliver graded cuts inside a cinema theater presentation where clients leave time-coded feedback and download uncompressed masters.',
    formats: 'MP4 · MOV (ProRes) · MKV · WebM',
    image: '/src/assets/images/showcase_videography_cinema_1795779083400.jpg',
    imageAlt: 'Cinema studio camera rig and atmospheric film screening room',
    highlights: [
      'Separate streaming preview proxy vs. untouched master file',
      'Click-to-comment timestamp markers on every cut version',
      'Unlock ProRes/4K masters only after approval and payment',
    ],
  },
  graphic_design: {
    label: 'Graphic Design',
    headline: 'Pinned canvas annotations & side-by-side version diffs',
    summary:
      'Collect exact spatial feedback directly on posters, packaging, and social campaigns without ambiguous email threads.',
    formats: 'PSD · AI · PDF · SVG · PNG · JPEG',
    image: '/src/assets/images/showcase_graphic_poster_1795779084859.jpg',
    imageAlt: 'Swiss editorial graphic design poster exhibition showcase',
    highlights: [
      'Version-locked X/Y annotation pins across V1, V2, V3',
      'Before-and-after revision comparison slider',
      'Enforce revision round limits cleanly on the backend',
    ],
  },
  brand_identity: {
    label: 'Brand Identity',
    headline: 'Interactive 3D emblem stage, color specs & guidelines PDF',
    summary:
      'Turn brand handovers into an executive digital brand book featuring clear-space construction grids, HEX/CMYK palettes, and vector packs.',
    formats: 'AI · EPS · SVG · PDF · PSD',
    image: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
    imageAlt: 'Luxury matte obsidian and ivory brand stationery presentation',
    highlights: [
      'Interactive 3D logo & packaging preview stage',
      'Primary/secondary logo lockups & copyable HEX palettes',
      'One-click brand kit archive unlocked upon sign-off',
    ],
  },
  web_design_dev: {
    label: 'Web Design & Dev',
    headline: 'Desktop, tablet & mobile staging frames with source handover',
    summary:
      'Showcase responsive builds in interactive device frames alongside live staging links, design tokens, and SHA-256 verified source ZIPs.',
    formats: 'ZIP · HTML · CSS · JS · PDF Documentation',
    image: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
    imageAlt: 'Minimalist web design and architectural digital layout preview',
    highlights: [
      'Synchronized desktop, tablet, and mobile viewport mockups',
      'Interactive staging URL preview & technical handover notes',
      'Paystack final invoice gate before source archive release',
    ],
  },
};

const FAQ_ITEMS = [
  {
    q: 'Are uploaded original files compressed or resized?',
    a: 'Never. CREOVIO stores your original binary untouched in a private Supabase Storage vault (creovio-files) with its exact filename, MIME type, byte size, and SHA-256 checksum. Optimized web previews are stored separately and never overwrite or substitute an original download.',
  },
  {
    q: 'How do download locks after approval or payment work?',
    a: 'Every project enforces its download policy on the backend API. When you require client approval, verified Paystack payment, or both, signed original download URLs are only generated after the database verifies those conditions.',
  },
  {
    q: 'Do clients have to create an account to review work?',
    a: 'No. You can share a unique project link with optional passcode protection and expiry for frictionless guest review, or invite returning clients into the dedicated Client Portal to manage all past projects and downloads.',
  },
  {
    q: 'Can one studio manage multiple creative disciplines?',
    a: 'Yes. Every CREOVIO workspace is unified across Photography, Videography, Graphic Design, Brand Identity, and Web Design & Development using customizable presentation templates.',
  },
];

function ResilientShowcaseImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center bg-[#EAEAE4] dark:bg-[#252925] text-[#171918] dark:text-[#DCDDDA] p-8 text-center">
        <Layers className="w-8 h-8 text-[#171918] dark:text-[#B7D96C] mb-2" />
        <p className="text-sm font-medium">{alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover"
    />
  );
}

export function LandingPage({ onNavigate, onOpenSetupGuide, isAuthenticated }: LandingPageProps) {
  const { theme, setTheme } = useAuth();
  const [activeTemplate, setActiveTemplate] = useState<TemplateKey>('photography');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const selectedTemplate = TEMPLATE_SHOWCASE[activeTemplate];

  return (
    <div className="min-h-screen bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] transition-colors">
      {/* 1. HERO SECTION (Dual-Theme: Obsidian in Dark Mode, Soft Ivory in Light Mode + Floating Real Camera) */}
      <section className="bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] border-b border-[#DCDDDA] dark:border-white/10 transition-colors">
        <div className="mx-auto max-w-[1320px] px-6 py-12 lg:py-20">
          {/* Sub-header Utility Row: Kicker + Theme Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-8">
            <p className="text-xs font-medium tracking-wide text-[#4F544F] dark:text-[#B7D96C]">
              Creative Project Delivery &middot; Zero-Loss File Distribution
            </p>

            <div
              className="inline-flex items-center p-1 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-[#252925]"
              role="group"
              aria-label="Color theme"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-[#171918] text-[#F7F7F4]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#B7D96C] text-[#171918]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1
                className="font-display font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4] leading-[1.06]"
                style={{ fontSize: 'clamp(2.5rem, 4.5vw, 4rem)', textWrap: 'balance' }}
              >
                Showcase. Present.{' '}
                <span className="text-[#567617] dark:text-[#B7D96C]">Deliver.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#4F544F] dark:text-[#DCDDDA] leading-relaxed max-w-xl">
                Turn raw deliverables into bespoke client presentation websites. Collect pinned
                feedback, manage revision rounds, verify Paystack payments, and release untouched
                originals from one studio workspace.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-6 py-3 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{isAuthenticated ? 'Go to Workspace' : 'Start for Free'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/guest')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-white dark:bg-transparent px-5 py-3 text-sm font-medium text-[#171918] dark:text-[#F7F7F4] hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Explore as Guest</span>
                </button>
                <a
                  href="#pricing"
                  className="text-sm font-medium text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-[#F7F7F4] underline underline-offset-4 px-2 py-2 whitespace-nowrap shrink-0"
                >
                  View Pricing
                </a>
              </div>

              <div className="pt-4 border-t border-[#DCDDDA] dark:border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#6C706C] dark:text-[#9CA19C]">
                <span>Photographers &middot; Filmmakers &middot; Brand Studios &middot; Web Agencies</span>
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="font-medium text-[#171918] dark:text-[#B7D96C] hover:underline"
                >
                  Infrastructure Setup Guide
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <FloatingCameraHero theme={theme} />
            </div>
          </div>
        </div>
      </section>

      {/* 2. PRODUCT INTRODUCTION & HOW IT WORKS (4-step editorial flow) */}
      <section id="features" className="mx-auto max-w-[1320px] px-6 py-20 lg:py-24">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
            Workflow Architecture
          </p>
          <h2
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]"
            style={{ textWrap: 'balance' }}
          >
            From studio export to verified client sign-off
          </h2>
          <p className="text-base text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
            Replace scattered cloud folders, compressed email attachments, and disconnected invoice
            links with a single linear delivery pipeline.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              num: '01.',
              title: 'Build Presentation Page',
              body: 'Select a specialized creative template, customize colors and sections, and publish a branded client URL.',
              icon: Layers,
            },
            {
              num: '02.',
              title: 'Upload Lossless Originals',
              body: 'Stream RAW, ProRes, PSD, or ZIP archives to Supabase Storage via TUS resumable chunks with SHA-256 verification.',
              icon: UploadCloud,
            },
            {
              num: '03.',
              title: 'Review & Revisions',
              body: 'Clients pin annotations on frames, leave video timestamp notes, and track V1–V3 revision rounds.',
              icon: MessageSquare,
            },
            {
              num: '04.',
              title: 'Approve, Pay & Unlock',
              body: 'Enforce approval and Paystack payment locks on the server before issuing signed original downloads.',
              icon: ShieldCheck,
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-medium text-[#6C706C] dark:text-[#9CA19C] tabular-nums">
                      {step.num}
                    </span>
                    <Icon className="w-5 h-5 text-[#171918] dark:text-[#B7D96C]" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#171918] dark:text-[#F7F7F4]">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. SUPPORTED CREATIVE PROFESSIONS & INTERACTIVE 5-TEMPLATE SHOWCASE */}
      <section
        id="templates"
        className="border-y border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1C1F1D] transition-colors"
      >
        <div className="mx-auto max-w-[1320px] px-6 py-20 lg:py-24">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
                Unified Multi-Discipline Engine
              </p>
              <h2
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]"
                style={{ textWrap: 'balance' }}
              >
                One workspace, five specialized presentation templates
              </h2>
            </div>

            {/* Interactive Template Filter Controls */}
            <div
              className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#F7F7F4] dark:bg-[#171918] border border-[#DCDDDA] dark:border-white/10"
              role="tablist"
              aria-label="Creative project templates"
            >
              {(Object.keys(TEMPLATE_SHOWCASE) as TemplateKey[]).map((key) => {
                const isActive = activeTemplate === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTemplate(key)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                        : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                    }`}
                  >
                    {TEMPLATE_SHOWCASE[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-[#DCDDDA] dark:border-white/10 bg-[#171918] min-h-[300px] lg:min-h-[420px]">
              <ResilientShowcaseImage
                src={selectedTemplate.image}
                alt={selectedTemplate.imageAlt}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#252925] p-8 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <p className="font-mono text-xs text-[#6C706C] dark:text-[#B7D96C]">
                  {selectedTemplate.formats}
                </p>
                <h3 className="font-display text-2xl font-bold text-[#171918] dark:text-[#F7F7F4] leading-snug">
                  {selectedTemplate.headline}
                </h3>
                <p className="text-sm text-[#4F544F] dark:text-[#DCDDDA] leading-relaxed">
                  {selectedTemplate.summary}
                </p>

                <ul className="space-y-3 pt-2">
                  {selectedTemplate.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-sm text-[#171918] dark:text-[#F7F7F4]"
                    >
                      <Check className="w-4 h-4 text-[#171918] dark:text-[#B7D96C] mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-[#DCDDDA] dark:border-white/10 flex items-center justify-between">
                <span className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                  Customizable layout, palette & domain
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#171918] dark:text-[#B7D96C] hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Use Template</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. ORIGINAL-QUALITY FILE DELIVERY & CLIENT COLLABORATION */}
      <section id="delivery" className="mx-auto max-w-[1320px] px-6 py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-2xl bg-[#171918] dark:bg-[#252925] border border-transparent dark:border-white/10 text-[#F7F7F4] p-8 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#B7D96C]">
                <FileCheck2 className="w-4 h-4" />
                <span>Zero-Loss Delivery Guarantee</span>
              </div>
              <h2
                className="font-display text-3xl font-bold tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Original binaries preserved bit-for-bit
              </h2>
              <p className="text-sm text-[#DCDDDA] leading-relaxed">
                Most client portals silently re-encode images or cap video bitrates. CREOVIO
                streams your raw upload directly to a private Supabase Storage bucket (<code className="font-mono text-xs">creovio-files</code>) and keeps lightweight web previews
                in a separate derivatives prefix—never substituting a preview for an original download.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10 text-xs">
              <div className="space-y-1">
                <div className="font-mono text-[#B7D96C]">SHA-256 INTEGRITY</div>
                <div className="text-[#DCDDDA]">Checksum computed and stored per file version</div>
              </div>
              <div className="space-y-1">
                <div className="font-mono text-[#B7D96C]">SIGNED STORAGE URLS</div>
                <div className="text-[#DCDDDA]">Time-limited download links issued after policy check</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-8 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
                <FolderLock className="w-4 h-4 text-[#171918] dark:text-[#B7D96C]" />
                <span>Server-Enforced Permissions</span>
              </div>
              <h2
                className="font-display text-3xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]"
                style={{ textWrap: 'balance' }}
              >
                Collaborate, approve, and unlock on your terms
              </h2>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                Real-time project messaging, pinned canvas annotations, and chronological activity
                timelines keep feedback structured. Choose whether downloads unlock immediately,
                after approval, after verified Paystack payment, or only when both are complete.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#DCDDDA] dark:border-white/10 text-sm">
              <div>
                <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">
                  Guest or Portal Access
                </div>
                <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
                  Passcode-protected links or multi-project client accounts
                </div>
              </div>
              <div>
                <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">
                  3D Brand & Device Stage
                </div>
                <div className="text-xs text-[#6C706C] dark:text-[#9CA19C] mt-1">
                  Interactive Three.js showcases with reduced-motion fallback
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. PRICING SECTION (Paystack-ready plans with Monthly / Annual toggle) */}
      <section
        id="pricing"
        className="border-y border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1C1F1D] transition-colors"
      >
        <div className="mx-auto max-w-[1320px] px-6 py-20 lg:py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="max-w-xl space-y-3">
              <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
                Transparent Plans
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]">
                Built to scale with your studio
              </h2>
              <p className="text-sm text-[#4F544F] dark:text-[#B8BCB8]">
                Billed securely through Paystack. Upgrade, downgrade, or collect client project
                payments inside your workspace.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-[#F7F7F4] dark:bg-[#171918] border border-[#DCDDDA] dark:border-white/10 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  billingCycle === 'annual'
                    ? 'bg-[#171918] dark:bg-[#B7D96C] text-[#F7F7F4] dark:text-[#171918]'
                    : 'text-[#4F544F] dark:text-[#DCDDDA] hover:text-[#171918] dark:hover:text-white'
                }`}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {[
              {
                name: 'Starter',
                audience: 'For solo creators evaluating workflows',
                monthly: 0,
                annual: 0,
                featured: false,
                cta: 'Start for Free',
                limits: [
                  '5 GB zero-loss vault storage',
                  'Up to 3 active projects',
                  '1 workspace seat',
                  'All 5 presentation templates',
                  'Approval-locked downloads',
                ],
              },
              {
                name: 'Pro',
                audience: 'For independent photographers, directors & designers',
                monthly: 999,
                annual: 799,
                featured: true,
                cta: 'Choose Pro Plan',
                limits: [
                  '100 GB zero-loss vault storage',
                  'Up to 25 active projects',
                  '5 team collaborators',
                  'Custom studio logo, palette & branding',
                  'Paystack client payment locks & ZIP exports',
                ],
              },
              {
                name: 'Agency',
                audience: 'For multi-disciplinary creative studios & teams',
                monthly: 4999,
                annual: 3999,
                featured: false,
                cta: 'Choose Agency Plan',
                limits: [
                  '1 TB zero-loss vault storage',
                  'Unlimited active projects',
                  '25 team seats with project-level permissions',
                  'Custom presentation domains',
                  'Full client portal & studio analytics',
                ],
              },
            ].map((plan) => {
              const price = billingCycle === 'monthly' ? plan.monthly : plan.annual;
              return (
                <div
                  key={plan.name}
                  className={`rounded-2xl p-8 flex flex-col justify-between gap-8 border ${
                    plan.featured
                      ? 'bg-[#171918] dark:bg-[#252925] text-[#F7F7F4] border-[#171918] dark:border-[#B7D96C]/40'
                      : 'bg-[#F7F7F4] dark:bg-[#171918] text-[#171918] dark:text-[#F7F7F4] border-[#DCDDDA] dark:border-white/10'
                  }`}
                >
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-xl font-bold">{plan.name}</h3>
                      {plan.featured && (
                        <span className="text-xs font-semibold text-[#B7D96C]">Recommended</span>
                      )}
                    </div>
                    <p
                      className={`text-sm ${
                        plan.featured ? 'text-[#DCDDDA]' : 'text-[#4F544F] dark:text-[#B8BCB8]'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <div className="flex items-baseline gap-1 font-display">
                      <span className="text-4xl font-bold tabular-nums">
                        &#8358;{price.toLocaleString('en-NG')}
                      </span>
                      <span
                        className={`text-sm ${
                          plan.featured ? 'text-[#9CA19C]' : 'text-[#6C706C] dark:text-[#9CA19C]'
                        }`}
                      >
                        / month
                      </span>
                    </div>

                    <ul className="space-y-3 pt-2 text-sm">
                      {plan.limits.map((limit) => (
                        <li key={limit} className="flex items-start gap-2.5">
                          <Check
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              plan.featured ? 'text-[#B7D96C]' : 'text-[#171918] dark:text-[#B7D96C]'
                            }`}
                          />
                          <span>{limit}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('/auth')}
                    className={`w-full rounded-lg py-3 px-4 text-sm font-semibold transition-colors ${
                      plan.featured
                        ? 'bg-[#B7D96C] text-[#171918] hover:bg-[#A6CA5A]'
                        : 'bg-[#171918] dark:bg-white/10 text-[#F7F7F4] hover:bg-[#252925] dark:hover:bg-white/15'
                    }`}
                  >
                    {plan.cta}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. TESTIMONIALS & FAQ */}
      <section className="mx-auto max-w-[1320px] px-6 py-20 lg:py-24 space-y-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">Studio Proof</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]">
              How creative teams ship faster
            </h2>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              {
                quote:
                  'Moving commercial lookbooks off generic file-sharing links cut our client sign-off turnaround from 9 days to 48 hours while preserving 16-bit TIFF masters.',
                name: 'Elena Vance',
                role: 'Founder & Lead Photographer, Vance Architectural Studio',
              },
              {
                quote:
                  'Time-coded film notes paired with Paystack-gated ProRes exports eliminated unpaid final asset chases across 14 agency retainer clients.',
                name: 'Marcus Okafor',
                role: 'Executive Producer, Northlight Film Collective',
              },
            ].map((t) => (
              <blockquote
                key={t.name}
                className="rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#1E211F] p-6 flex flex-col justify-between gap-6"
              >
                <p className="text-sm text-[#171918] dark:text-[#F7F7F4] leading-relaxed">
                  “{t.quote}”
                </p>
                <footer className="text-xs text-[#6C706C] dark:text-[#9CA19C]">
                  <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">{t.name}</div>
                  <div>{t.role}</div>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>

        {/* FAQ Accordion */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-10 border-t border-[#DCDDDA] dark:border-white/10">
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-medium text-[#6C706C] dark:text-[#9CA19C]">
              Technical & Billing FAQ
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#171918] dark:text-[#F7F7F4]">
              Common questions
            </h2>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#DCDDDA] dark:divide-white/10 border-y border-[#DCDDDA] dark:border-white/10">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left font-medium text-[#171918] dark:text-[#F7F7F4] py-1"
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-[#4F544F] dark:text-[#B8BCB8] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. FINAL CALL TO ACTION */}
      <section className="mx-auto max-w-[1320px] px-6 pb-20">
        <div className="rounded-2xl bg-[#171918] dark:bg-[#252925] border border-transparent dark:border-white/10 text-[#F7F7F4] px-8 py-14 sm:px-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="max-w-xl space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#B7D96C]">
              <Sparkles className="w-4 h-4" />
              <span>Ready for Studio Setup</span>
            </div>
            <h2
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Built for creatives who care how work is presented and delivered
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#B7D96C] px-6 py-3.5 text-sm font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors whitespace-nowrap"
            >
              <span>{isAuthenticated ? 'Enter Studio Workspace' : 'Create Free Workspace'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      <Footer onNavigate={onNavigate} onOpenSetupGuide={onOpenSetupGuide} />
    </div>
  );
}
