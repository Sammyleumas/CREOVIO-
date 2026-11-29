import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  maxWidthClass?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-2xl',
  footer,
  children,
}: ModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-modal-title"
    >
      <div
        className={`w-full ${maxWidthClass} rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div className="w-9 h-9 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/25 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="studio-modal-title"
                className="text-[1.3125rem] font-semibold leading-[1.3] truncate"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5B5F68] dark:text-[#9397A1] hover:bg-[#F6F3ED] dark:hover:bg-white/10 hover:text-[#24262B] dark:hover:text-[#F6F3ED] studio-transition"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/65 dark:bg-[#16181C]/60 flex items-center justify-end gap-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
