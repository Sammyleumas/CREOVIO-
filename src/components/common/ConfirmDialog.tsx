import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10">
          <div className="flex items-center gap-2.5">
            {destructive && (
              <AlertTriangle className="w-4 h-4 text-[#D77B60] shrink-0" />
            )}
            <h2 id="confirm-dialog-title" className="text-[1rem] font-semibold leading-[1.35]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="p-1.5 rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 text-[0.9375rem] font-normal text-[#5B5F68] dark:text-[#C5C8CE] leading-[1.6]">
          {description}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/65 dark:bg-[#16181C]/60">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] hover:bg-[#F6F3ED] dark:hover:bg-white/10 studio-transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-[10px] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] studio-transition disabled:opacity-50 ${
              destructive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-[#315BDB] text-white hover:bg-[#274BB8]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
