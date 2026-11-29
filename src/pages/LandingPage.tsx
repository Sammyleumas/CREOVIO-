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
      <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center bg-[#EFECE5] dark:bg-[#24262B] text-[#24262B] dark:text-[#F6F3ED] p-8 text-center">
        <Layers className="w-8 h-8 text-[#315BDB] dark:text-[#B8CBFF] mb-2" />
        <p className="text-[0.8125rem] font-normal leading-[1.5]">{alt}</p>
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
    <div className="min-h-screen bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      {/* 1. HERO SECTION */}
      <section className="bg-[#F6F3ED] dark:bg-[#16181C] text-[#24262B] dark:text-[#F6F3ED] border-b border-[#E7E5DF] dark:border-white/10 studio-transition">
        <div className="mx-auto max-w-[1440px] px-6 py-12 lg:py-20">
          {/* Sub-header Utility Row: Brand Statement + Theme Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-8">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#B8CBFF]">
              Create boldly. Collaborate clearly. Deliver exceptionally.
            </p>

            <div
              className="inline-flex items-center p-1 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025]"
              role="group"
              aria-label="Color theme"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[0.875rem] font-semibold leading-[1.2] studio-transition whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-[#24262B] text-[#F6F3ED]'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[0.875rem] font-semibold leading-[1.2] studio-transition whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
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
                className="font-editorial text-[2.25rem] sm:text-[3rem] font-normal tracking-[-0.015em] text-[#24262B] dark:text-[#F6F3ED] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Showcase. Present.{' '}
                <span className="text-[#315BDB] dark:text-[#B8CBFF]">Deliver.</span>
              </h1>

              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] max-w-xl">
                Turn raw deliverables into bespoke client presentation websites. Collect pinned
                feedback, manage revision rounds, verify Paystack payments, and release untouched
                originals from one digital creative studio.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#315BDB] px-6 py-3 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(36,38,43,0.12)]"
                >
                  <span>{isAuthenticated ? 'Go to Workspace' : 'Start for Free'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/guest')}
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-5 py-3 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#DCE5F8]/50 dark:hover:bg-white/5 studio-transition whitespace-nowrap shrink-0"
                >
                  <span>Explore as Guest</span>
                </button>
                <a
                  href="#pricing"
                  className="text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#315BDB] dark:hover:text-[#F6F3ED] underline underline-offset-4 px-2 py-2 whitespace-nowrap shrink-0"
                >
                  View Pricing
                </a>
              </div>

              <div className="pt-4 border-t border-[#E7E5DF] dark:border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                <span>Photographers &middot; Filmmakers &middot; Brand Studios &middot; Web Agencies</span>
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline"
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

      {/* 2. PRODUCT INTRODUCTION & HOW IT WORKS */}
      <section id="features" className="mx-auto max-w-[1440px] px-6 py-20 lg:py-24">
        <div className="max-w-2xl space-y-3">
          <p className="text-[0.75rem] font-medium leading-[1.35] text-[#D77B60]">
            Workflow Architecture
          </p>
          <h2
            className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]"
            style={{ textWrap: 'balance' }}
          >
            From studio export to verified client sign-off
          </h2>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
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
              body: 'Stream RAW, ProRes, PSD, or ZIP archives to private storage via TUS resumable chunks with SHA-256 verification.',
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
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 flex flex-col justify-between gap-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1] tabular-nums">
                      {step.num}
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                    {step.title}
                  </h3>
                  <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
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
        className="border-y border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1A1C21] studio-transition"
      >
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:py-24">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF]">
                Unified Multi-Discipline Engine
              </p>
              <h2
                className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]"
                style={{ textWrap: 'balance' }}
              >
                One workspace, five specialized presentation templates
              </h2>
            </div>

            {/* Interactive Template Filter Controls */}
            <div
              className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#F6F3ED] dark:bg-[#16181C] border border-[#E7E5DF] dark:border-white/10"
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
                    className={`px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] rounded-[8px] studio-transition whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#315BDB] text-white'
                        : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
                    }`}
                  >
                    {TEMPLATE_SHOWCASE[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-[#E7E5DF] dark:border-white/10 bg-[#24262B] min-h-[300px] lg:min-h-[420px]">
              <ResilientShowcaseImage
                src={selectedTemplate.image}
                alt={selectedTemplate.imageAlt}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#24262B] p-8 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <p className="text-[0.75rem] font-medium leading-[1.35] text-[#657F70] dark:text-[#CBE0D3]">
                  {selectedTemplate.formats}
                </p>
                <h3 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
                  {selectedTemplate.headline}
                </h3>
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                  {selectedTemplate.summary}
                </p>

                <ul className="space-y-3 pt-2">
                  {selectedTemplate.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-[0.8125rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED]"
                    >
                      <Check className="w-4 h-4 text-[#315BDB] dark:text-[#B8CBFF] mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-[#E7E5DF] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                  Customizable layout, palette &amp; domain
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="inline-flex items-center gap-1.5 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#B8CBFF] hover:underline whitespace-nowrap shrink-0"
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
      <section id="delivery" className="mx-auto max-w-[1440px] px-6 py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-2xl bg-[#24262B] border border-[#24262B] dark:border-white/10 text-[#F6F3ED] p-8 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#DCE5F8]">
                <FileCheck2 className="w-4 h-4 text-[#DCE5F8]" />
                <span>Zero-Loss Delivery Guarantee</span>
              </div>
              <h2
                className="text-[1.3125rem] font-semibold leading-[1.3]"
                style={{ textWrap: 'balance' }}
              >
                Original binaries preserved bit-for-bit
              </h2>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#C5C8CE]">
                Most client portals silently re-encode images or cap video bitrates. CREOVIO
                streams your raw upload directly to a private storage vault (<code className="font-mono text-[0.8125rem]">creovio-files</code>) and keeps lightweight web previews
                in a separate derivatives prefix—never substituting a preview for an original download.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10">
              <div className="space-y-1">
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#DCE5F8]">SHA-256 integrity</div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE]">Checksum computed and stored per file version</div>
              </div>
              <div className="space-y-1">
                <div className="text-[0.75rem] font-medium leading-[1.35] text-[#DCE5F8]">Signed storage URLs</div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#C5C8CE]">Time-limited download links issued after policy check</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 sm:p-10 flex flex-col justify-between gap-8 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#657F70] dark:text-[#CBE0D3]">
                <FolderLock className="w-4 h-4" />
                <span>Server-Enforced Permissions</span>
              </div>
              <h2
                className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]"
                style={{ textWrap: 'balance' }}
              >
                Collaborate, approve, and unlock on your terms
              </h2>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                Real-time project messaging, pinned canvas annotations, and chronological activity
                timelines keep feedback structured. Choose whether downloads unlock immediately,
                after approval, after verified Paystack payment, or only when both are complete.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E7E5DF] dark:border-white/10">
              <div>
                <div className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                  Guest or Portal Access
                </div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                  Passcode-protected links or multi-project client accounts
                </div>
              </div>
              <div>
                <div className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
                  3D Brand &amp; Device Stage
                </div>
                <div className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                  Interactive Three.js showcases with reduced-motion fallback
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. PRICING SECTION */}
      <section
        id="pricing"
        className="border-y border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1A1C21] studio-transition"
      >
        <div className="mx-auto max-w-[1440px] px-6 py-20 lg:py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="max-w-xl space-y-3">
              <p className="text-[0.75rem] font-medium leading-[1.35] text-[#315BDB] dark:text-[#B8CBFF]">
                Transparent Plans
              </p>
              <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
                Built to scale with your studio
              </h2>
              <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
                Billed securely through Paystack. Upgrade, downgrade, or collect client project
                payments inside your workspace.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-[10px] bg-[#F6F3ED] dark:bg-[#16181C] border border-[#E7E5DF] dark:border-white/10 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] rounded-[8px] studio-transition whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3.5 py-1.5 text-[0.875rem] font-semibold leading-[1.2] rounded-[8px] studio-transition whitespace-nowrap ${
                  billingCycle === 'annual'
                    ? 'bg-[#315BDB] text-white'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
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
                      ? 'bg-[#24262B] text-[#F6F3ED] border-[#24262B] dark:border-[#315BDB]/50 shadow-[0_12px_32px_rgba(36,38,43,0.12)]'
                      : 'bg-[#F6F3ED] dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] border-[#E7E5DF] dark:border-white/10'
                  }`}
                >
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[1rem] font-semibold leading-[1.35]">{plan.name}</h3>
                      {plan.featured && (
                        <span className="text-[0.75rem] font-medium leading-[1.35] text-[#DCE5F8]">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[0.8125rem] font-normal leading-[1.5] ${
                        plan.featured ? 'text-[#C5C8CE]' : 'text-[#5B5F68] dark:text-[#C5C8CE]'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <div className="flex items-baseline gap-1">
                      <span className="text-[1.875rem] font-semibold leading-[1.2] tabular-nums">
                        &#8358;{price.toLocaleString('en-NG')}
                      </span>
                      <span
                        className={`text-[0.8125rem] font-normal leading-[1.5] ${
                          plan.featured ? 'text-[#9397A1]' : 'text-[#727680] dark:text-[#9397A1]'
                        }`}
                      >
                        / month
                      </span>
                    </div>

                    <ul className="space-y-3 pt-2 text-[0.8125rem] font-normal leading-[1.5]">
                      {plan.limits.map((limit) => (
                        <li key={limit} className="flex items-start gap-2.5">
                          <Check
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              plan.featured ? 'text-[#DCE5F8]' : 'text-[#315BDB] dark:text-[#B8CBFF]'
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
                    className={`w-full rounded-[10px] py-3 px-4 text-[0.875rem] font-semibold leading-[1.2] studio-transition ${
                      plan.featured
                        ? 'bg-[#315BDB] text-white hover:bg-[#274BB8]'
                        : 'bg-[#24262B] dark:bg-white/10 text-[#F6F3ED] hover:bg-[#32353C] dark:hover:bg-white/15'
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
      <section className="mx-auto max-w-[1440px] px-6 py-20 lg:py-24 space-y-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-3">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#657F70] dark:text-[#CBE0D3]">Studio Proof</p>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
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
                className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-6 flex flex-col justify-between gap-6 shadow-[0_1px_2px_rgba(36,38,43,0.04)]"
              >
                <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#24262B] dark:text-[#F6F3ED]">
                  “{t.quote}”
                </p>
                <footer className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
                  <div className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">{t.name}</div>
                  <div className="font-normal mt-0.5">{t.role}</div>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>

        {/* FAQ Accordion */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-10 border-t border-[#E7E5DF] dark:border-white/10">
          <div className="lg:col-span-4 space-y-3">
            <p className="text-[0.75rem] font-medium leading-[1.35] text-[#727680] dark:text-[#9397A1]">
              Technical &amp; Billing FAQ
            </p>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3] text-[#24262B] dark:text-[#F6F3ED]">
              Common questions
            </h2>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#E7E5DF] dark:divide-white/10 border-y border-[#E7E5DF] dark:border-white/10">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED] py-1"
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[#5B5F68] studio-transition ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE]">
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
      <section className="mx-auto max-w-[1440px] px-6 pb-20">
        <div className="rounded-2xl bg-[#24262B] border border-[#24262B] dark:border-white/10 text-[#F6F3ED] px-8 py-14 sm:px-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="max-w-xl space-y-3">
            <div className="flex items-center gap-2 text-[0.75rem] font-medium leading-[1.35] text-[#D77B60]">
              <Sparkles className="w-4 h-4" />
              <span>Ready for Studio Setup</span>
            </div>
            <h2
              className="font-editorial text-[1.625rem] sm:text-[2rem] font-normal leading-[1.2]"
              style={{ textWrap: 'balance' }}
            >
              Built for creatives who care how work is presented and delivered
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#315BDB] px-6 py-3.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition whitespace-nowrap"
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
