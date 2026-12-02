import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { OsmoRotateButton } from '../motion/OsmoMotion';
import { useAuth } from '../../context/AuthContext';
import { OSMO_MOTION } from '../../styles/tokens';
import type { UserRole } from '../../types/database';

export type AppRoute =
  | '/'
  | '/auth'
  | '/onboarding'
  | '/workspace'
  | '/client'
  | `/client/projects/${string}`
  | '/guest'
  | `/guest/${string}`
  | `/invite/${string}`
  | `/team-invite/${string}`
  | `/p/${string}`;

interface NavbarProps {
  onNavigate: (route: AppRoute, hash?: string) => void;
  isAuthenticated: boolean;
  userRole?: UserRole | null;
}

export function Navbar({ onNavigate, isAuthenticated, userRole }: NavbarProps) {
  const { theme, toggleTheme } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const prefersReduced = useReducedMotion();

  const authenticatedHome: AppRoute = userRole === 'client' ? '/client' : '/workspace';

  const handleNavClick = (route: AppRoute, hash?: string) => {
    setMenuOpen(false);
    onNavigate(route, hash);
  };

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const primaryCtaLabel = isAuthenticated
    ? userRole === 'client'
      ? 'Open Portal'
      : 'Open Studio'
    : 'Get Started';

  return (
    <>
      {/* Backdrop when floating command drawer is expanded */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.25 }}
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 z-40 bg-[#151313]/45 backdrop-blur-[2px]"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Osmo-inspired Centered Floating Capsule Navbar */}
      <div className="fixed top-0 inset-x-0 z-50 pointer-events-none px-3 sm:px-5 pt-3 sm:pt-5 flex justify-center">
        <motion.header
          initial={prefersReduced ? false : { y: -96, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{
            duration: prefersReduced ? 0 : 0.85,
            ease: OSMO_MOTION.easeExpo,
            delay: 0.1,
          }}
          className={`pointer-events-auto w-full max-w-[40rem] rounded-[6px] bg-[#201D1D]/96 text-[#F4F4F4] border border-white/14 backdrop-blur-md osmo-transition ${
            scrolled || menuOpen
              ? 'shadow-[0_18px_48px_rgba(21,19,19,0.28)]'
              : 'shadow-[0_8px_24px_rgba(21,19,19,0.12)]'
          }`}
        >
          {/* Top 3-Zone Bar */}
          <div className="relative flex h-[54px] items-center justify-between px-1.5 sm:px-2.5 gap-1.5 sm:gap-2">
            {/* Zone 1: Morphing Hamburger + Menu Trigger */}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="creovio-floating-menu"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex items-center gap-2 min-h-[44px] px-2.5 sm:px-3 rounded-[4px] hover:bg-white/8 text-[#F4F4F4] osmo-transition shrink-0"
            >
              <span className="relative flex flex-col items-center justify-center w-4 sm:w-5 h-3.5" aria-hidden="true">
                <span
                  className="absolute w-4 sm:w-5 h-[1.5px] bg-current osmo-transition"
                  style={{
                    transform: menuOpen
                      ? 'translateY(0px) rotate(-45deg) scaleX(0.8)'
                      : 'translateY(-3.5px) rotate(0deg) scaleX(1)',
                  }}
                />
                <span
                  className="absolute w-4 sm:w-5 h-[1.5px] bg-current osmo-transition"
                  style={{
                    transform: menuOpen
                      ? 'translateY(0px) rotate(45deg) scaleX(0.8)'
                      : 'translateY(3.5px) rotate(0deg) scaleX(1)',
                  }}
                />
              </span>
              <span className="font-osmo-display font-medium text-[0.875rem] sm:text-[0.9375rem] tracking-[-0.02em] leading-none">
                {menuOpen ? 'Close' : 'Menu'}
              </span>
            </button>

            {/* Zone 2: Centered Brand Wordmark */}
            <button
              type="button"
              onClick={() => handleNavClick('/')}
              aria-label="CREOVIO Home"
              className="inline-flex items-center justify-center min-h-[44px] px-1.5 sm:px-2 rounded-[4px] shrink-0"
            >
              <BrandLogo size="md" surface="dark" />
            </button>

            {/* Zone 3: Studio Cobalt Primary Action */}
            <div className="flex items-center shrink-0">
              <OsmoRotateButton
                variant="cobalt"
                size="sm"
                label={primaryCtaLabel}
                onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
                className="min-h-[44px] px-3 sm:px-4 text-[0.8125rem] sm:text-[0.875rem]"
              />
            </div>
          </div>

          {/* Expandable Navigation Drawer */}
          <AnimatePresence initial={false}>
            {menuOpen && (
              <motion.nav
                id="creovio-floating-menu"
                aria-label="Primary navigation"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{
                  duration: prefersReduced ? 0 : 0.42,
                  ease: OSMO_MOTION.ease,
                }}
                className="overflow-hidden border-t border-white/10"
              >
                <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
                  {/* Column 1: Platform Sections */}
                  <div className="space-y-3">
                    <div className="osmo-eyebrow text-[#817F7F]">Platform</div>
                    <ul className="space-y-1">
                      {[
                        { label: 'Workflow', route: '/' as AppRoute, hash: '#features' },
                        { label: '5 Templates', route: '/' as AppRoute, hash: '#templates' },
                        { label: 'Zero-Loss Vault', route: '/' as AppRoute, hash: '#delivery' },
                        { label: 'Pricing', route: '/' as AppRoute, hash: '#pricing' },
                        { label: 'Common Questions', route: '/' as AppRoute, hash: '#faq' },
                      ].map((item) => (
                        <li key={item.label}>
                          <button
                            type="button"
                            onClick={() => handleNavClick(item.route, item.hash)}
                            className="w-full min-h-[44px] flex items-center justify-between py-1.5 text-left font-osmo-display font-medium text-[1.25rem] tracking-[-0.025em] text-[#F4F4F4] hover:text-[#9BB4FF] osmo-transition group"
                          >
                            <span>{item.label}</span>
                            <ArrowRight className="w-4 h-4 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 osmo-transition" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Column 2: Studio Access & Appearance */}
                  <div className="flex flex-col justify-between gap-6">
                    <div className="space-y-3">
                      <div className="osmo-eyebrow text-[#817F7F]">Studio Access</div>
                      <ul className="space-y-1">
                        <li>
                          <button
                            type="button"
                            onClick={() => handleNavClick('/guest')}
                            className="w-full min-h-[44px] flex items-center justify-between py-1.5 text-left font-osmo-display font-medium text-[1.125rem] tracking-[-0.02em] text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition group"
                          >
                            <span>Client Guest Access</span>
                            <ArrowRight className="w-4 h-4 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 osmo-transition" />
                          </button>
                        </li>
                        <li>
                          <button
                            type="button"
                            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
                            className="w-full min-h-[44px] flex items-center justify-between py-1.5 text-left font-osmo-display font-medium text-[1.125rem] tracking-[-0.02em] text-[#EAEAEA] hover:text-[#9BB4FF] osmo-transition group"
                          >
                            <span>
                              {isAuthenticated
                                ? userRole === 'client'
                                  ? 'Client Portal'
                                  : 'Creator Workspace'
                                : 'Creator Sign In'}
                            </span>
                            <ArrowRight className="w-4 h-4 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 osmo-transition" />
                          </button>
                        </li>
                      </ul>
                    </div>

                    <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                      <span className="osmo-eyebrow text-[#817F7F]">Canvas Theme</span>
                      <button
                        type="button"
                        onClick={toggleTheme}
                        className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-[4px] border border-white/15 bg-white/5 hover:bg-white/12 text-[0.8125rem] font-osmo-mono text-[#F4F4F4] osmo-transition"
                      >
                        {theme === 'dark' ? (
                          <>
                            <Sun className="w-3.5 h-3.5 text-[#9BB4FF]" />
                            <span>Light</span>
                          </>
                        ) : (
                          <>
                            <Moon className="w-3.5 h-3.5 text-[#B8B8B8]" />
                            <span>Dark</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </motion.nav>
            )}
          </AnimatePresence>
        </motion.header>
      </div>
    </>
  );
}
