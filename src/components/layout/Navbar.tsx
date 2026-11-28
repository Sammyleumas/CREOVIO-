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
    <header className="sticky top-0 z-40 w-full border-b border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4]/95 dark:bg-[#171918]/95 text-[#171918] dark:text-[#F7F7F4] transition-colors">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleNavClick('/')}
          aria-label="CREOVIO Home"
          className="inline-flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#B7D96C] rounded-lg"
        >
          <BrandLogo size="md" />
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4F544F] dark:text-[#DCDDDA]">
          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#features');
            }}
            className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors whitespace-nowrap shrink-0"
          >
            Features
          </a>
          <a
            href="#templates"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#templates');
            }}
            className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors whitespace-nowrap shrink-0"
          >
            Templates
          </a>
          <a
            href="#pricing"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/', '#pricing');
            }}
            className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </a>
          <button
            type="button"
            onClick={() => handleNavClick('/guest')}
            className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors whitespace-nowrap shrink-0"
          >
            Guest Access
          </button>
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors whitespace-nowrap shrink-0"
          >
            {isAuthenticated
              ? userRole === 'client'
                ? 'Client Portal'
                : 'Workspace'
              : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#B7D96C] px-4 py-2 text-xs font-semibold text-[#171918] hover:bg-[#A6CA5A] transition-colors whitespace-nowrap shrink-0"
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
            className="inline-flex md:hidden items-center justify-center p-2 rounded-lg text-[#171918] dark:text-[#F7F7F4] hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] px-6 py-4 space-y-3 text-sm">
          <div className="flex flex-col space-y-2.5 text-[#4F544F] dark:text-[#DCDDDA]">
            <button
              type="button"
              onClick={() => handleNavClick('/', '#features')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#templates')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#delivery')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              Delivery
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/', '#pricing')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('/guest')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              Guest Access
            </button>
            <button
              type="button"
              onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
              className="text-left py-1.5 hover:text-[#171918] dark:hover:text-white"
            >
              {isAuthenticated
                ? userRole === 'client'
                  ? 'Client Portal'
                  : 'Workspace'
                : 'Sign In'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleNavClick(isAuthenticated ? authenticatedHome : '/auth')}
            className="w-full rounded-lg bg-[#B7D96C] px-4 py-2.5 text-sm font-semibold text-[#171918]"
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
