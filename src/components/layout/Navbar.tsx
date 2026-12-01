import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';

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
  const [mobileOpen, setMobileOpen] = useState(false);
  const authenticatedHome: AppRoute = userRole === 'client' ? '/client' : '/workspace';

  const handleNavClick = (route: AppRoute, hash?: string) => {
    setMobileOpen(false);
    onNavigate(route, hash);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/95 dark:bg-[#16181C]/95 backdrop-blur-sm text-[#24262B] dark:text-[#F6F3ED] studio-transition">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-8 px-6">
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleNavClick('/')}
          aria-label="CREOVIO Home"
          className="inline-flex items-center shrink-0 rounded-lg"
        >
          <BrandLogo size="md" />
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-[0.875rem] font-medium leading-[1.25] text-[#5B5F68] dark:text-[#C5C8CE]">
          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#features');
            }}
            className="hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition whitespace-nowrap shrink-0"
          >
            Features
          </a>
          <a
            href="#templates"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#templates');
            }}
            className="hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition whitespace-nowrap shrink-0"
          >
            Templates
          </a>
          <a
            href="#pricing"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#pricing');
            }}
            className="hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition whitespace-nowrap shrink-0"
          >
            Pricing
          </a>
          <button
            type="button"
            onClick={() => handleNavClick('/guest')}
            className="hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition whitespace-nowrap shrink-0"
          >
            Client Access
          </button>
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition whitespace-nowrap shrink-0"
          >
            {isAuthenticated
              ? userRole === 'client'
                ? 'Client Portal'
                : 'Workspace'
              : 'Creator Sign In'}
          </button>
        </nav>

        {/* Zone 3: Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="hidden sm:inline-flex items-center justify-center rounded-[10px] bg-[#315BDB] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8] studio-transition whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(36,38,43,0.12)]"
          >
            {isAuthenticated
              ? userRole === 'client'
                ? 'Open Portal'
                : 'Open Studio'
              : 'Get Started'}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex md:hidden items-center justify-center p-2 rounded-lg text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#24262B]/6 dark:hover:bg-white/10"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] px-6 py-4 space-y-3 text-[0.875rem] font-medium">
          <div className="flex flex-col space-y-2 text-[#5B5F68] dark:text-[#C5C8CE]">
            <button
              type="button"
              onClick={() => handleNavClick('/', '#features')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#templates')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#delivery')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              Delivery
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#pricing')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/guest')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              Client Access
            </button>
            <button
              type="button"
              onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
              className="text-left py-2 hover:text-[#24262B] dark:hover:text-white"
            >
              {isAuthenticated
                ? userRole === 'client'
                  ? 'Client Portal'
                  : 'Workspace'
                : 'Creator Sign In'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="w-full rounded-[10px] bg-[#315BDB] px-4 py-2.5 text-[0.875rem] font-semibold leading-[1.2] text-white hover:bg-[#274BB8]"
          >
            {isAuthenticated
              ? userRole === 'client'
                ? 'Open Portal'
                : 'Open Studio'
              : 'Get Started'}
          </button>
        </div>
      )}
    </header>
  );
}
