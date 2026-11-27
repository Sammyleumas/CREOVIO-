import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../common/BrandLogo';
import type { AppRoute } from './Navbar';

interface FooterProps {
  onNavigate: (route: AppRoute, hash?: string) => void;
  onOpenSetupGuide: () => void;
}

export function Footer({ onNavigate, onOpenSetupGuide }: FooterProps) {
  const { theme, toggleTheme } = useAuth();

  return (
    <footer className="border-t border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#171918] text-[#4F544F] dark:text-[#DCDDDA] transition-colors">
      <div className="mx-auto max-w-[1320px] px-6 py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-3">
            <BrandLogo size="md" />
            <p className="text-sm text-[#6C706C] dark:text-[#9CA19C] leading-relaxed max-w-xs">
              Editorial project presentation, zero-loss original file delivery, and structured
              client approvals in one multi-tenant studio workspace.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">Platform</div>
            <ul className="space-y-2 text-[#6C706C] dark:text-[#9CA19C]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#features')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Features
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#templates')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Creative Templates
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#delivery')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Original File Delivery
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#pricing')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Pricing
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">Access</div>
            <ul className="space-y-2 text-[#6C706C] dark:text-[#9CA19C]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Creator Sign In
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Create Studio Account
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="hover:text-[#171918] dark:hover:text-[#F7F7F4] transition-colors"
                >
                  Supabase &amp; Storage Guide
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3 text-sm">
            <div className="font-semibold text-[#171918] dark:text-[#F7F7F4]">Appearance</div>
            <p className="text-xs text-[#6C706C] dark:text-[#9CA19C] leading-relaxed">
              Built on Supabase Auth, PostgreSQL RLS, Supabase Storage lossless vault, and Paystack.
            </p>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 rounded-lg border border-[#DCDDDA] dark:border-white/15 bg-[#F7F7F4] dark:bg-[#252925] px-3 py-1.5 text-xs font-medium text-[#171918] dark:text-[#F7F7F4] hover:opacity-90 transition-opacity"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </button>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-[#DCDDDA] dark:border-white/10 pt-6 text-xs text-[#6C706C] dark:text-[#8E938E]">
          <span>&copy; {new Date().getFullYear()} CREOVIO. All rights reserved.</span>
          <span>Obsidian &middot; Ivory &middot; Zero-Loss Delivery</span>
        </div>
      </div>
    </footer>
  );
}
