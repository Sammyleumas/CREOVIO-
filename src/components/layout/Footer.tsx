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
    <footer className="border-t border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#16181C] text-[#5B5F68] dark:text-[#C5C8CE] studio-transition">
      <div className="mx-auto max-w-[1440px] px-6 py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-3">
            <BrandLogo size="md" />
            <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#9397A1] leading-[1.5] max-w-xs">
              Create boldly. Collaborate clearly. Deliver exceptionally. Bespoke client project
              websites and zero-loss file delivery in one studio workspace.
            </p>
          </div>

          <div className="space-y-2.5 text-[0.875rem]">
            <div className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">Platform</div>
            <ul className="space-y-2 font-medium text-[#5B5F68] dark:text-[#9397A1]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#features')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Features
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#templates')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Creative Templates
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#delivery')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Original File Delivery
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/', '#pricing')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Pricing
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-[0.875rem]">
            <div className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">Access</div>
            <ul className="space-y-2 font-medium text-[#5B5F68] dark:text-[#9397A1]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Creator Sign In
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Create Studio Account
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="hover:text-[#315BDB] dark:hover:text-[#F6F3ED] studio-transition"
                >
                  Supabase &amp; Storage Guide
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3 text-[0.875rem]">
            <div className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">Appearance</div>
            <p className="text-[0.8125rem] font-normal text-[#5B5F68] dark:text-[#9397A1] leading-[1.5]">
              Built on Supabase Auth, PostgreSQL RLS, private lossless storage, and Paystack.
            </p>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#24262B] px-3.5 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:border-[#315BDB]/50 studio-transition"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </button>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-[#E7E5DF] dark:border-white/10 pt-6 text-[0.75rem] font-medium text-[#727680] dark:text-[#9397A1] tabular-nums">
          <span>&copy; {new Date().getFullYear()} CREOVIO. All rights reserved.</span>
          <span>Create boldly &middot; Collaborate clearly &middot; Deliver exceptionally</span>
        </div>
      </div>
    </footer>
  );
}
