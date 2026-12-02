import { useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileCheck2,
  FolderLock,
  Layers,
  MessageSquare,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { FloatingCameraHero } from '../components/hero/FloatingCameraHero';
import type { AppRoute } from '../components/layout/Navbar';
import { Footer } from '../components/layout/Footer';
import {
  OsmoAccordionItem,
  OsmoPlayfulCard,
  OsmoRotateButton,
  OsmoSplitText,
} from '../components/motion/OsmoMotion';
import {
  RadialShowcaseDeck,
  type ShowcaseDisciplineKey,
} from '../components/landing/RadialShowcaseDeck';
import { TemplateDeckSection } from '../components/landing/TemplateDeckSection';
import { useAuth } from '../context/AuthContext';
import { MouseTracker } from '../components/common/MouseTracker';
import { OSMO_MOTION, OSMO_TYPOGRAPHY } from '../styles/tokens';

interface LandingPageProps {
  onNavigate: (route: AppRoute, hash?: string) => void;
  onOpenSetupGuide: () => void;
  isAuthenticated: boolean;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Build Presentation',
    body: 'Pick one of five specialized creative templates, tune palette and typography tokens, and publish a branded client URL.',
    icon: Layers,
  },
  {
    num: '02',
    title: 'Upload Lossless Vault',
    body: 'Stream RAW, ProRes, PSD, or ZIP archives straight to private Supabase storage via TUS resumable chunks with SHA-256 verification.',
    icon: UploadCloud,
  },
  {
    num: '03',
    title: 'Pin Notes & Revisions',
    body: 'Clients drop spatial canvas pins or time-coded film notes directly on deliverables across cleanly tracked V1–V3 rounds.',
    icon: MessageSquare,
  },
  {
    num: '04',
    title: 'Approve, Pay & Unlock',
    body: 'Enforce client sign-off and verified Paystack invoice locks on the backend before issuing signed original download links.',
    icon: ShieldCheck,
  },
] as const;

const STUDIO_PILLARS = [
  {
    index: '01',
    title: 'Original binaries untouched bit-for-bit',
    body: 'Most portals silently compress JPEGs or throttle video bitrates. CREOVIO separates lightweight previews from the private creovio-files vault so downloads match your export byte-for-byte.',
  },
  {
    index: '02',
    title: 'Zero client friction on every handover link',
    body: 'Only creators sign up for a studio seat. Clients open their passcode-protected presentation or guest link directly to review, comment, and download approved masters.',
  },
  {
    index: '03',
    title: 'Server-enforced approval & Paystack locks',
    body: 'Choose whether originals release immediately, after formal approval, after verified Paystack payment, or only when both conditions pass database verification.',
  },
  {
    index: '04',
    title: 'Interactive 3D emblem & device stages',
    body: 'Elevate identity books and web builds with WebGL showcase frames that gracefully fall back to static crisp media whenever reduced motion is enabled.',
  },
] as const;

const TESTIMONIALS = [
  {
    quote:
      'Moving commercial lookbooks off generic drive links cut our client sign-off turnaround from nine days to under 48 hours while keeping every 16-bit TIFF master intact.',
    name: 'Elena Vance',
    role: 'Founder & Lead Photographer, Vance Architectural Studio',
  },
  {
    quote:
      'Time-coded film notes paired with Paystack-gated ProRes exports eliminated unpaid final asset chases across fourteen agency retainer clients.',
    name: 'Marcus Okafor',
    role: 'Executive Producer, Northlight Film Collective',
  },
  {
    quote:
      'Clients think we custom-coded an agency showcase microsite for every sprint—when in reality it takes three minutes inside CREOVIO.',
    name: 'Tunde Adebayo',
    role: 'Design Director, Kora Brand Systems',
  },
] as const;

const PRICING_TIERS = [
  {
    name: 'Starter',
    audience: 'For solo creatives validating client delivery workflows',
    monthly: 0,
    annual: 0,
    tone: 'gray' as const,
    cta: 'Start for Free',
    limits: [
      '5 GB zero-loss vault storage',
      'Up to 3 active projects',
      '1 workspace seat',
      'All 5 presentation templates',
      'Approval-locked original downloads',
    ],
  },
  {
    name: 'Pro',
    audience: 'For photographers, directors & independent studios',
    monthly: 999,
    annual: 799,
    tone: 'purple' as const,
    cta: 'Choose Pro Plan',
    limits: [
      '100 GB zero-loss vault storage',
      'Up to 25 active projects',
      '5 team collaborators',
      'Custom studio logo, palette & branding',
      'Paystack client locks & multi-file ZIP exports',
    ],
  },
  {
    name: 'Agency',
    audience: 'For multi-disciplinary creative teams at scale',
    monthly: 4999,
    annual: 3999,
    tone: 'light' as const,
    cta: 'Choose Agency Plan',
    limits: [
      '1 TB zero-loss vault storage',
      'Unlimited active projects',
      '25 team seats with project permissions',
      'Custom presentation domains',
      'Full client portal & studio analytics',
    ],
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Are uploaded original files compressed or resized?',
    a: 'Never. CREOVIO stores your original binary untouched in a private Supabase Storage vault (creovio-files) with its exact filename, MIME type, byte size, and SHA-256 checksum. Optimized web previews live separately and never substitute an original download.',
  },
  {
    q: 'How do download locks after approval or payment work?',
    a: 'Every project enforces its download policy on the backend API. When you require client approval, verified Paystack payment, or both, signed original download URLs are only generated after PostgreSQL verifies those conditions.',
  },
  {
    q: 'Do clients have to sign up or sign in to check their work?',
    a: 'No. Only creators create a CREOVIO studio account. Clients simply open their shared project or passcode guest link directly to inspect work, leave feedback, and download authorized originals without signing in.',
  },
  {
    q: 'Can one workspace run multiple creative disciplines?',
    a: 'Yes. Photography, Videography, Graphic Design, Brand Identity, and Web Design & Development share one unified workspace while letting every project render in its own tailored presentation template.',
  },
] as const;

const CREATOR_SIGNALS = [
  'RAW & DNG',
  '16-BIT TIFF',
  '4K PRORES',
  'LAYERED PSD',
  'AI VECTOR',
  'SVG KIT',
  'SOURCE ZIP',
  'SHA-256',
] as const;

function CreovioShutterMark() {
  const prefersReduced = useReducedMotion();

  return (
    <motion.span
      initial={prefersReduced ? false : { rotate: -270, scale: 0.3, opacity: 0 }}
      animate={{ rotate: 0, scale: 1, opacity: 1 }}
      transition={{ duration: prefersReduced ? 0 : 1.15, ease: OSMO_MOTION.easeExpo }}
      className="inline-flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 lg:w-20 lg:h-20 text-[var(--osmo-accent)] shrink-0"
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
        <path
          d="M54.118 32.952L71.819 15.251L64.747 8.179L47.046 25.88C46.292 26.637 44.999 26.101 44.999 25.032V0H34.999V30.2C34.999 32.851 32.85 35 30.199 35H0V45H25.031C26.1 45 26.636 46.293 25.879 47.048L8.181 64.749L15.253 71.821L32.954 54.12C33.708 53.365 35.002 53.899 35.002 54.968V80H45.001V49.8C45.001 47.149 47.15 45 49.801 45H80V35H54.969C53.9 35 53.364 33.707 54.121 32.952H54.118Z"
          fill="currentColor"
        />
      </svg>
    </motion.span>
  );
}

export function LandingPage({ onNavigate, onOpenSetupGuide, isAuthenticated }: LandingPageProps) {
  const { theme } = useAuth();
  const prefersReduced = useReducedMotion();
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<ShowcaseDisciplineKey>('photography');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [testimonialIdx, setTestimonialIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [ctaMode, setCtaMode] = useState<'creator' | 'client'>('creator');

  const handleJumpToTemplate = (discipline: ShowcaseDisciplineKey) => {
    setActiveTemplate(discipline);
    document.getElementById('templates')?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  const activeTestimonial = TESTIMONIALS[testimonialIdx] ?? TESTIMONIALS[0];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[var(--osmo-bg)] text-[var(--osmo-text)] osmo-transition overflow-x-clip">
        {/* 1. OSMO-INSPIRED HERO SECTION (LIGHT CANVAS + SPLIT MEGA HEADLINE + RADIAL SHOWCASE DECK) */}
        <section
          ref={heroSectionRef}
          className="relative overflow-hidden bg-[var(--osmo-bg)] text-[var(--osmo-text)] pt-28 sm:pt-32 lg:pt-36 pb-8 sm:pb-12 border-b border-[var(--osmo-border)] osmo-transition"
        >
          {/* Multi-Color Smoky Pointer Trail (Hero-Only) */}
          <MouseTracker containerRef={heroSectionRef} />

          {/* Subtle Architectural Center Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-[var(--osmo-border)] opacity-70"
          />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-8 flex flex-col items-center text-center">
            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReduced ? 0 : 0.7, ease: OSMO_MOTION.easeExpo }}
              className="osmo-eyebrow text-[var(--osmo-text-dim)] mb-5 sm:mb-7"
            >
              Create boldly &middot; Collaborate clearly &middot; Deliver exceptionally
            </motion.p>

            {/* Split Headline Flanking Rotating Geometric Emblem */}
            <div className="flex flex-col md:flex-row items-center justify-center gap-3 sm:gap-5 lg:gap-7 max-w-6xl">
              <OsmoSplitText
                as="h1"
                text="Showcase"
                trigger="mount"
                className={OSMO_TYPOGRAPHY.heroDisplay}
              />
              <CreovioShutterMark />
              <OsmoSplitText
                as="span"
                text="Deliver"
                trigger="mount"
                delay={0.12}
                className={OSMO_TYPOGRAPHY.heroDisplay}
              />
            </div>

            {/* Descriptor Paragraph with Osmo Inline Surface Highlights */}
            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReduced ? 0 : 0.9,
                ease: OSMO_MOTION.easeExpo,
                delay: 0.2,
              }}
              className="mt-7 sm:mt-8 max-w-2xl font-osmo-display text-[1.125rem] sm:text-[1.375rem] leading-[1.4] tracking-[-0.02em] text-[var(--osmo-text)]"
            >
              Studio platform for{' '}
              <span className="inline-block rounded-full bg-[var(--osmo-surface-subtle)] px-3 py-0.5 mx-0.5 border border-[var(--osmo-border)]">
                bespoke client sites
              </span>
              , pinned{' '}
              <span className="inline-block rounded-[4px] bg-[var(--osmo-surface-subtle)] px-2.5 py-0.5 mx-0.5 border border-[var(--osmo-border)]">
                revisions
              </span>
              , Paystack gates and{' '}
              <span className="inline-block rounded-full bg-[#315BDB] text-white px-3 py-0.5 mx-0.5">
                zero-loss originals
              </span>
              .
            </motion.p>

            {/* Hero Primary & Secondary Actions */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReduced ? 0 : 0.9,
                ease: OSMO_MOTION.easeExpo,
                delay: 0.28,
              }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-4"
            >
              <OsmoRotateButton
                variant="cobalt"
                size="lg"
                label={isAuthenticated ? 'Open Studio Workspace' : 'Start Free Studio'}
                icon={<ArrowRight className="w-4 h-4" />}
                onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
              />
              <OsmoRotateButton
                variant="light"
                size="lg"
                label="Client Guest Access"
                onClick={() => onNavigate('/guest')}
              />
            </motion.div>

            {/* Secondary Quick Links */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 osmo-eyebrow text-[var(--osmo-text-dim)]">
              <a
                href="#pricing"
                className="min-h-[44px] inline-flex items-center px-1 hover:text-[var(--osmo-accent)] osmo-transition"
              >
                View Plans
              </a>
              <span aria-hidden="true">&middot;</span>
              <button
                type="button"
                onClick={onOpenSetupGuide}
                className="min-h-[44px] inline-flex items-center px-1 hover:text-[var(--osmo-accent)] osmo-transition"
              >
                Infrastructure Setup Guide
              </button>
            </div>

            {/* Semicircular Orbiting Deliverable Deck */}
            <div className="w-full mt-8 sm:mt-10">
              <RadialShowcaseDeck onSelectDiscipline={handleJumpToTemplate} />
            </div>
          </div>
        </section>

        {/* 2. ARCHITECTURAL STUDIO STAGE & HARDWARE HERO CARRIER */}
        <section className="relative bg-[var(--osmo-bg)] text-[var(--osmo-text)] py-20 lg:py-28 border-b border-[var(--osmo-border)] overflow-hidden">
          {/* Crosshair hairlines matching Osmo .reel geometry */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[var(--osmo-border)] opacity-70"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-[var(--osmo-border)] opacity-70"
          />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-8">
            <div className="max-w-3xl mx-auto text-center space-y-5 mb-12 sm:mb-14">
              <div className="osmo-eyebrow text-[var(--osmo-text-dim)]">
                Studio Hardware &amp; Binary Integrity
              </div>
              <OsmoSplitText
                as="h2"
                text="Your original files stay untouched from export to final download"
                className={OSMO_TYPOGRAPHY.sectionDisplay}
              />
            </div>

            <div className="relative mx-auto max-w-[920px]">
              {/* Cobalt micro editorial callout */}
              <div className="hidden lg:flex items-center gap-2 absolute -top-9 right-4 font-osmo-mono text-[0.75rem] text-[var(--osmo-accent)]">
                <span>&crarr;</span>
                <span>Zero compression. Bit-identical.</span>
              </div>

              <div className="rounded-[16px] border border-[var(--osmo-border)] bg-[var(--osmo-surface)] p-2 sm:p-3 shadow-[var(--osmo-shadow-soft)]">
                <FloatingCameraHero theme={theme} />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 px-1 osmo-eyebrow text-[var(--osmo-text-dim)]">
                <span>Private Vault &middot; creovio-files</span>
                <span>SHA-256 Checksum &middot; Signed URL Release</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. ASYMMETRIC WORKFLOW INTRO + PLAYFUL STAGGERED CARDS + UNIFIED WORKSPACE FRAME */}
        <section
          id="features"
          className="bg-[var(--osmo-bg)] text-[var(--osmo-text)] py-20 lg:py-28"
        >
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div className="osmo-eyebrow text-[var(--osmo-accent)]">
                  Workflow Architecture
                </div>
                <OsmoSplitText
                  as="h2"
                  text="From raw studio export to signed handover"
                  className={OSMO_TYPOGRAPHY.sectionDisplay}
                />
                <p className={`${OSMO_TYPOGRAPHY.leadParagraph} text-[var(--osmo-text-muted)]`}>
                  Replace scattered cloud folders, compressed email attachments, and disconnected
                  payment links with one linear delivery pipeline.
                </p>
                <div className="pt-2">
                  <OsmoRotateButton
                    variant="dark"
                    size="md"
                    label={isAuthenticated ? 'Enter Studio' : 'Create Studio Account'}
                    icon={<ArrowRight className="w-4 h-4" />}
                    onClick={() => onNavigate(isAuthenticated ? '/workspace' : '/auth')}
                  />
                </div>
              </div>

              {/* 4 Playful Angled Settling Cards */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                {WORKFLOW_STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  return (
                    <OsmoPlayfulCard key={step.num} index={idx}>
                      <div className="h-full rounded-[16px] border border-[var(--osmo-border)] bg-[var(--osmo-surface)] p-6 sm:p-7 flex flex-col justify-between gap-6 hover:border-[#315BDB] osmo-transition">
                        <div className="flex items-center justify-between">
                          <span className="osmo-eyebrow text-[var(--osmo-text-dim)] tabular-nums">
                            {step.num}
                          </span>
                          <span className="w-9 h-9 rounded-[4px] bg-[#315BDB]/12 dark:bg-[#4D74EA]/20 text-[var(--osmo-accent)] flex items-center justify-center">
                            <Icon className="w-4 h-4" />
                          </span>
                        </div>
                        <div className="space-y-2.5">
                          <h3 className={OSMO_TYPOGRAPHY.cardHeading}>{step.title}</h3>
                          <p className="font-osmo-sans text-[0.9375rem] leading-[1.5] text-[var(--osmo-text-muted)]">
                            {step.body}
                          </p>
                        </div>
                      </div>
                    </OsmoPlayfulCard>
                  );
                })}
              </div>
            </div>

            {/* Dark Vault Architecture Window */}
            <div className="mt-14 lg:mt-20 rounded-[16px] bg-[#201D1D] text-[#F4F4F4] border border-white/12 p-6 sm:p-10 lg:p-12 shadow-[var(--osmo-shadow-soft)]">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-6 space-y-4">
                  <div className="inline-flex items-center gap-2 osmo-eyebrow text-[#9BB4FF]">
                    <FileCheck2 className="w-4 h-4" />
                    <span>Dual-Stream Vault Architecture</span>
                  </div>
                  <h3 className="font-osmo-display font-medium text-[clamp(1.625rem,2.8vw,2.5rem)] leading-[1.06] tracking-[-0.03em]">
                    Lightweight web previews. Untouched masters in reserve.
                  </h3>
                  <p className="font-osmo-sans text-[1rem] leading-[1.55] text-[#B8B8B8] max-w-xl">
                    CREOVIO stores fast web proxies under a dedicated derivatives prefix while
                    preserving your raw files intact inside private PostgreSQL-RLS storage.
                  </p>
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-[10px] bg-[#312E2E] border border-white/10 p-5 space-y-2">
                    <div className="osmo-eyebrow text-[#9BB4FF]">SHA-256 Verified</div>
                    <div className="font-osmo-display font-medium text-[1.125rem] text-[#F4F4F4]">
                      Checksum Per Cut
                    </div>
                    <p className="font-osmo-sans text-[0.875rem] leading-[1.5] text-[#B8B8B8]">
                      Every upload version computes and persists a cryptographic digest.
                    </p>
                  </div>
                  <div className="rounded-[10px] bg-[#312E2E] border border-white/10 p-5 space-y-2">
                    <div className="osmo-eyebrow text-[#9BB4FF]">Policy Enforced</div>
                    <div className="font-osmo-display font-medium text-[1.125rem] text-[#F4F4F4]">
                      Time-Limited Signed URLs
                    </div>
                    <p className="font-osmo-sans text-[0.875rem] leading-[1.5] text-[#B8B8B8]">
                      Issued only after client approval and Paystack settlement checks pass.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. 5-TEMPLATE INTERACTIVE STACKED DECK */}
        <TemplateDeckSection
          activeTemplate={activeTemplate}
          onSelectTemplate={setActiveTemplate}
          onUseTemplate={() => onNavigate('/auth')}
        />

        {/* 5. WHY CREOVIO HAIRLINE ROWS + STUDIO COBALT PROOF CARD + OBSIDIAN CIRCLE */}
        <section
          id="delivery"
          className="bg-[var(--osmo-bg)] text-[var(--osmo-text)] py-20 lg:py-28"
        >
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8 space-y-20 lg:space-y-24">
            {/* Editorial Two-Column Hairline List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div className="lg:col-span-4 space-y-4">
                <div className="osmo-eyebrow text-[var(--osmo-accent)]">Why CREOVIO?</div>
                <OsmoSplitText
                  as="h2"
                  text="Built for creatives who care how work lands"
                  className={OSMO_TYPOGRAPHY.sectionDisplay}
                />
                <p className="font-osmo-sans text-[0.9375rem] leading-[1.55] text-[var(--osmo-text-muted)]">
                  No account hurdles for your clients. No silent compression on your exports.
                </p>
              </div>

              <div className="lg:col-span-8 divide-y divide-[var(--osmo-border)] border-y border-[var(--osmo-border)]">
                {STUDIO_PILLARS.map((pillar) => (
                  <div
                    key={pillar.index}
                    className="py-7 sm:py-8 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start"
                  >
                    <div className="md:col-span-5 flex items-baseline gap-3">
                      <span className="osmo-eyebrow text-[var(--osmo-accent)] tabular-nums shrink-0">
                        {pillar.index}
                      </span>
                      <h3 className="font-osmo-display font-medium text-[1.25rem] leading-[1.25] tracking-[-0.02em] text-[var(--osmo-text)]">
                        {pillar.title}
                      </h3>
                    </div>
                    <p className="md:col-span-7 font-osmo-sans text-[0.9375rem] sm:text-[1rem] leading-[1.55] text-[var(--osmo-text-muted)]">
                      {pillar.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Studio Cobalt Testimonial Card + Obsidian Circular Reach Stage */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left: Studio Cobalt #315BDB Testimonial Carousel */}
              <div className="lg:col-span-7 rounded-[16px] bg-[#315BDB] text-white p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-10">
                <div className="flex items-center justify-between gap-4">
                  <span className="osmo-eyebrow text-[#DCE5F8]">Studio Proof</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTestimonialIdx(
                          (prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length
                        )
                      }
                      aria-label="Previous testimonial"
                      className="w-10 h-10 rounded-[4px] border border-white/25 hover:bg-white/15 flex items-center justify-center osmo-transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTestimonialIdx((prev) => (prev + 1) % TESTIMONIALS.length)
                      }
                      aria-label="Next testimonial"
                      className="w-10 h-10 rounded-[4px] border border-white/25 hover:bg-white/15 flex items-center justify-center osmo-transition"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  <motion.blockquote
                    key={activeTestimonial.name}
                    initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -12 }}
                    transition={{ duration: prefersReduced ? 0 : 0.35, ease: OSMO_MOTION.ease }}
                    className="space-y-8"
                  >
                    <p className="font-osmo-display font-medium text-[clamp(1.375rem,2.4vw,2.125rem)] leading-[1.22] tracking-[-0.025em]">
                      “{activeTestimonial.quote}”
                    </p>
                    <footer className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-white/20">
                      <div>
                        <div className="font-osmo-display font-semibold text-[1rem]">
                          {activeTestimonial.name}
                        </div>
                        <div className="font-osmo-sans text-[0.875rem] text-[#DCE5F8] mt-0.5">
                          {activeTestimonial.role}
                        </div>
                      </div>
                      <span className="osmo-eyebrow text-[#DCE5F8] tabular-nums">
                        0{testimonialIdx + 1} / 0{TESTIMONIALS.length}
                      </span>
                    </footer>
                  </motion.blockquote>
                </AnimatePresence>
              </div>

              {/* Right: Obsidian #201D1D Circular Capabilities Sphere */}
              <div className="lg:col-span-5 flex items-center justify-center">
                <div className="w-full max-w-[460px] aspect-square rounded-full bg-[#201D1D] text-[#F4F4F4] border border-white/12 p-8 sm:p-10 flex flex-col items-center justify-between text-center relative overflow-hidden">
                  {/* Subtle concentric geometric ring */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-6 rounded-full border border-dashed border-white/15"
                  />

                  <div className="relative z-10 osmo-eyebrow text-[#9BB4FF] pt-2">
                    Format Coverage
                  </div>

                  <div className="relative z-10 space-y-3 max-w-[260px]">
                    <div className="font-osmo-display font-semibold text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.02] tracking-[-0.04em]">
                      5 Disciplines Unified
                    </div>
                    <p className="font-osmo-sans text-[0.875rem] leading-[1.45] text-[#B8B8B8]">
                      Client portals, guest passcodes, and Paystack release gates out of the box.
                    </p>
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 max-w-[280px] pb-2">
                    {CREATOR_SIGNALS.map((fmt) => (
                      <span
                        key={fmt}
                        className="font-osmo-mono text-[0.6875rem] uppercase tracking-[0.04em] text-[#D8D8D8]"
                      >
                        {fmt}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. HIGH-CONTRAST DARK PRICING SECTION (#201D1D CANVAS + STUDIO COBALT FEATURED CARD) */}
        <section
          id="pricing"
          className="bg-[#201D1D] text-[#F4F4F4] py-20 lg:py-28 border-y border-white/10"
        >
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
            <div className="max-w-3xl mx-auto text-center space-y-5">
              <div className="osmo-eyebrow text-[#9BB4FF]">Studio Membership</div>
              <OsmoSplitText
                as="h2"
                text="Everything your studio needs in one plan"
                className={OSMO_TYPOGRAPHY.sectionDisplayLarge}
              />
              <p className="font-osmo-sans text-[1rem] sm:text-[1.125rem] leading-[1.5] text-[#B8B8B8] max-w-xl mx-auto">
                Billed securely through Paystack. Manage workspace storage and collect client
                project payments from a single studio console.
              </p>

              {/* Billing Cycle Toggle */}
              <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3 relative">
                <div
                  role="group"
                  aria-label="Billing interval"
                  className="inline-flex items-center p-1 rounded-[6px] bg-[#312E2E] border border-white/12"
                >
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`min-h-[42px] px-5 py-2 rounded-[4px] font-osmo-display font-medium text-[0.875rem] osmo-transition ${
                      billingCycle === 'monthly'
                        ? 'bg-[#315BDB] text-white'
                        : 'text-[#B8B8B8] hover:text-[#F4F4F4]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`min-h-[42px] px-5 py-2 rounded-[4px] font-osmo-display font-medium text-[0.875rem] osmo-transition ${
                      billingCycle === 'annual'
                        ? 'bg-[#315BDB] text-white'
                        : 'text-[#B8B8B8] hover:text-[#F4F4F4]'
                    }`}
                  >
                    Annual
                  </button>
                </div>
                <span className="font-osmo-mono text-[0.75rem] uppercase tracking-[0.04em] text-[#9BB4FF]">
                  Save 20% annually
                </span>
              </div>
            </div>

            {/* 3 Bold Contrast Pricing Cards */}
            <div className="mt-14 grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              {PRICING_TIERS.map((plan) => {
                const price = billingCycle === 'monthly' ? plan.monthly : plan.annual;
                const isFeatured = plan.tone === 'purple';
                const isLight = plan.tone === 'light';

                const cardClasses = isFeatured
                  ? 'bg-[#315BDB] text-white border-white/15'
                  : isLight
                  ? 'bg-[#F4F4F4] text-[#201D1D] border-transparent'
                  : 'bg-[#312E2E] text-[#F4F4F4] border-white/10';

                return (
                  <div
                    key={plan.name}
                    className={`rounded-[16px] border p-7 sm:p-9 lg:p-10 flex flex-col justify-between gap-10 ${cardClasses}`}
                  >
                    <div className="space-y-6">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-osmo-display font-semibold text-[clamp(2rem,3vw,2.75rem)] leading-none tracking-[-0.04em]">
                          {plan.name}
                        </h3>
                        {isFeatured && (
                          <span className="osmo-eyebrow text-[#DCE5F8]">
                            Most Popular
                          </span>
                        )}
                      </div>

                      <p
                        className={`font-osmo-sans text-[0.9375rem] leading-[1.5] ${
                          isLight ? 'text-[#4F4C4C]' : 'text-[#EAEAEA]/90'
                        }`}
                      >
                        {plan.audience}
                      </p>

                      <div className="pt-2 pb-4 border-b border-current/15 flex items-baseline gap-2">
                        <span className="font-osmo-display font-semibold text-[2.5rem] sm:text-[2.875rem] leading-none tracking-[-0.03em] tabular-nums">
                          &#8358;{price.toLocaleString('en-NG')}
                        </span>
                        <span
                          className={`font-osmo-mono text-[0.75rem] uppercase tracking-[0.04em] ${
                            isLight ? 'text-[#4F4C4C]' : 'text-[#EAEAEA]/75'
                          }`}
                        >
                          / month
                        </span>
                      </div>

                      <ul className="space-y-3.5 font-osmo-sans text-[0.9375rem] leading-[1.45]">
                        {plan.limits.map((limit) => (
                          <li key={limit} className="flex items-start gap-3">
                            <Check
                              className={`w-4 h-4 mt-0.5 shrink-0 ${
                                isFeatured
                                  ? 'text-[#DCE5F8]'
                                  : isLight
                                  ? 'text-[#315BDB]'
                                  : 'text-[#9BB4FF]'
                              }`}
                            />
                            <span>{limit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <OsmoRotateButton
                      variant={isFeatured ? 'powder' : isLight ? 'cobalt' : 'light'}
                      size="lg"
                      fullWidth
                      label={plan.cta}
                      icon={<ArrowRight className="w-4 h-4" />}
                      onClick={() => onNavigate('/auth')}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. FAQ ACCORDION & DARK DEMO CALLOUT STAGE */}
        <section id="faq" className="bg-[var(--osmo-bg)] text-[var(--osmo-text)] py-20 lg:py-28">
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8 space-y-20 lg:space-y-24">
            {/* FAQ Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
              <div className="lg:col-span-4 space-y-4">
                <div className="osmo-eyebrow text-[var(--osmo-text-dim)]">
                  Technical &amp; Billing FAQ
                </div>
                <OsmoSplitText
                  as="h2"
                  text="Common questions"
                  className={OSMO_TYPOGRAPHY.sectionDisplay}
                />
              </div>

              <div className="lg:col-span-8 border-t border-[var(--osmo-border)]">
                {FAQ_ITEMS.map((item, idx) => (
                  <OsmoAccordionItem
                    key={item.q}
                    question={item.q}
                    answer={item.a}
                    isOpen={openFaqIdx === idx}
                    onToggle={() => setOpenFaqIdx((prev) => (prev === idx ? null : idx))}
                  />
                ))}
              </div>
            </div>

            {/* Osmo .try-vault Dark Rounded Bottom Callout Card */}
            <div className="rounded-[16px] bg-[#201D1D] text-[#F4F4F4] border border-white/12 p-7 sm:p-10 lg:p-14 overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCtaMode('creator')}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-[4px] osmo-eyebrow osmo-transition ${
                        ctaMode === 'creator'
                          ? 'bg-[#315BDB] text-white'
                          : 'bg-[#312E2E] text-[#B8B8B8] hover:text-[#F4F4F4]'
                      }`}
                    >
                      Creator Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => setCtaMode('client')}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-[4px] osmo-eyebrow osmo-transition ${
                        ctaMode === 'client'
                          ? 'bg-[#315BDB] text-white'
                          : 'bg-[#312E2E] text-[#B8B8B8] hover:text-[#F4F4F4]'
                      }`}
                    >
                      Client Guest View
                    </button>
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={ctaMode}
                      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
                      transition={{ duration: prefersReduced ? 0 : 0.3, ease: OSMO_MOTION.ease }}
                      className="space-y-4"
                    >
                      <h2 className="font-osmo-display font-medium text-[clamp(2rem,4vw,3.375rem)] leading-[1.02] tracking-[-0.04em]">
                        {ctaMode === 'creator'
                          ? 'Build your next client handover in three minutes'
                          : 'Clients review & download without creating an account'}
                      </h2>
                      <p className="font-osmo-sans text-[1rem] leading-[1.55] text-[#B8B8B8] max-w-xl">
                        {ctaMode === 'creator'
                          ? 'Upload raw deliverables, pick a template, configure Paystack unlock rules, and publish a shareable showcase URL.'
                          : 'Share a token link or passcode URL. Clients approve revisions cleanly while untouched originals stay protected until unlocked.'}
                      </p>
                    </motion.div>
                  </AnimatePresence>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <OsmoRotateButton
                      variant="cobalt"
                      size="lg"
                      label={
                        ctaMode === 'client'
                          ? 'Open Guest Access'
                          : isAuthenticated
                          ? 'Enter Studio Workspace'
                          : 'Create Free Workspace'
                      }
                      icon={<ArrowRight className="w-4 h-4" />}
                      onClick={() =>
                        onNavigate(
                          ctaMode === 'client'
                            ? '/guest'
                            : isAuthenticated
                            ? '/workspace'
                            : '/auth'
                        )
                      }
                    />
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="rounded-[12px] bg-[#312E2E] border border-white/10 p-6 space-y-5">
                    <div className="flex items-center justify-between osmo-eyebrow text-[#B8B8B8]">
                      <span>Policy Verification</span>
                      <span className="text-[#9BB4FF]">Active</span>
                    </div>
                    <div className="space-y-3 font-osmo-mono text-[0.8125rem] text-[#EAEAEA]">
                      <div className="flex items-center justify-between py-2.5 border-b border-white/10">
                        <span className="flex items-center gap-2">
                          <FolderLock className="w-4 h-4 text-[#9BB4FF]" />
                          <span>Client Sign-In Required</span>
                        </span>
                        <span className="text-[#9BB4FF]">NO</span>
                      </div>
                      <div className="flex items-center justify-between py-2.5 border-b border-white/10">
                        <span>Master File Resampling</span>
                        <span className="text-[#9BB4FF]">NONE</span>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <span>Original Release Gate</span>
                        <span className="text-[#EAEAEA]">APPROVAL + PAYSTACK</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <Footer onNavigate={onNavigate} onOpenSetupGuide={onOpenSetupGuide} />
      </div>
    </MotionConfig>
  );
}
