import { motion, useReducedMotion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../common/BrandLogo';
import { OSMO_MOTION } from '../../styles/tokens';
import type { AppRoute } from './Navbar';

interface FooterProps {
  onNavigate: (route: AppRoute, hash?: string) => void;
  onOpenSetupGuide: () => void;
}

const CREOVIO_DISPLAY_LETTERS = [
  { char: 'C', rotate: -24, y: 36 },
  { char: 'R', rotate: -14, y: 20 },
  { char: 'E', rotate: -6, y: 10 },
  { char: 'O', rotate: 0, y: 4 },
  { char: 'V', rotate: 6, y: 10 },
  { char: 'I', rotate: 14, y: 20 },
  { char: 'O', rotate: 24, y: 36 },
] as const;

export function Footer({ onNavigate, onOpenSetupGuide }: FooterProps) {
  const { theme, toggleTheme } = useAuth();
  const prefersReduced = useReducedMotion();

  return (
    <footer className="bg-[#151313] text-[#EAEAEA] border-t border-white/10 overflow-hidden">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 pt-16 sm:pt-20 pb-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          {/* Studio Identity */}
          <div className="md:col-span-5 space-y-5">
            <BrandLogo size="md" surface="dark" />
            <p className="font-osmo-sans text-[1rem] leading-[1.5] text-[#B8B8B8] max-w-sm">
              Create boldly. Collaborate clearly. Deliver exceptionally. Turn studio exports into
              bespoke client presentations and verified zero-loss handovers.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-2 min-h-[44px] rounded-[4px] border border-white/15 bg-[#201D1D] px-4 py-2 font-osmo-mono text-[0.75rem] uppercase tracking-[0.04em] text-[#F4F4F4] hover:border-[#4D74EA] hover:text-[#9BB4FF] osmo-transition"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{theme === 'dark' ? 'Switch to Light Canvas' : 'Switch to Dark Canvas'}</span>
              </button>
            </div>
          </div>

          {/* Navigation Columns */}
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8">
            <div className="space-y-4">
              <div className="osmo-eyebrow text-[#817F7F]">Platform</div>
              <ul className="space-y-1 font-osmo-display text-[1rem]">
                {[
                  { label: 'Workflow', hash: '#features' },
                  { label: 'Templates', hash: '#templates' },
                  { label: 'Zero-Loss Delivery', hash: '#delivery' },
                  { label: 'Pricing', hash: '#pricing' },
                ].map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={() => onNavigate('/', item.hash)}
                      className="min-h-[40px] inline-flex items-center text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-4">
              <div className="osmo-eyebrow text-[#817F7F]">Studio Access</div>
              <ul className="space-y-1 font-osmo-display text-[1rem]">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('/auth')}
                    className="min-h-[40px] inline-flex items-center text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition"
                  >
                    Creator Sign In
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('/guest')}
                    className="min-h-[40px] inline-flex items-center text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition"
                  >
                    Client Guest Link
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenSetupGuide}
                    className="min-h-[40px] inline-flex items-center text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition"
                  >
                    Infrastructure Guide
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-4 col-span-2 sm:col-span-1">
              <div className="osmo-eyebrow text-[#817F7F]">Stack</div>
              <ul className="space-y-2 font-osmo-mono text-[0.75rem] text-[#817F7F]">
                <li>Supabase Vault RLS</li>
                <li>TUS Resumable Upload</li>
                <li>SHA-256 Checksums</li>
                <li>Paystack Unlock Gates</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Legal Strip */}
        <div className="mt-14 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 font-osmo-mono text-[0.75rem] text-[#817F7F] tabular-nums">
          <span>&copy; {new Date().getFullYear()} CREOVIO STUDIO PLATFORM &middot; FOUNDED BY ABIODUN SAMUEL (SAMMY LEUMAS)</span>
          <span>RAW · PRORES · PSD · VECTOR · ZIP HANDOVER</span>
        </div>

        {/* Osmo Signature Oversized Architectural Footer Wordmark Unfold */}
        <div
          aria-hidden="true"
          className="mt-10 sm:mt-14 pt-4 select-none flex items-end justify-between w-full overflow-hidden"
        >
          {CREOVIO_DISPLAY_LETTERS.map((letter, idx) => (
            <motion.span
              key={`${letter.char}-${idx}`}
              initial={
                prefersReduced
                  ? false
                  : { rotate: letter.rotate, y: letter.y, opacity: 0.35 }
              }
              whileInView={{ rotate: 0, y: 0, opacity: 1 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: prefersReduced ? 0 : 0.85,
                ease: OSMO_MOTION.easeExpo,
                delay: idx * 0.04,
              }}
              className="font-osmo-display font-extrabold text-[clamp(3.25rem,17.5vw,16.5rem)] leading-[0.82] tracking-[-0.06em] text-[#2A2727] hover:text-[#315BDB] osmo-transition"
            >
              {letter.char}
            </motion.span>
          ))}
        </div>
      </div>
    </footer>
  );
}
