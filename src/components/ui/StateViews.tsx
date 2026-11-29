import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export function EmptyState({
  icon,
  title,
  description,
  action,
  visual,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  visual?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-8 sm:p-12 text-center space-y-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
      {visual && <div className="max-w-xs mx-auto">{visual}</div>}
      {!visual && icon && (
        <div className="w-11 h-11 rounded-xl bg-[#DCE5F8] dark:bg-[#315BDB]/20 text-[#315BDB] dark:text-[#B8CBFF] flex items-center justify-center mx-auto">
          {icon}
        </div>
      )}
      <div className="space-y-1.5 max-w-md mx-auto">
        <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
          {title}
        </h3>
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          {description}
        </p>
      </div>
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading content">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white/80 dark:bg-[#1E2025]"
          />
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="h-20 rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white/80 dark:bg-[#1E2025]"
          />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load section',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-[#D77B60]/40 bg-[#D77B60]/10 dark:bg-[#D77B60]/15 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#9A4229] dark:text-[#F5B5A2] shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[1rem] font-semibold leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]">
            {title}
          </h3>
          <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE] mt-0.5">
            {message}
          </p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-4 py-2 text-[0.875rem] font-semibold leading-[1.2] text-[#24262B] dark:text-[#F6F3ED] hover:bg-[#F6F3ED] dark:hover:bg-white/10 shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function NotificationBanner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'info' | 'success' | 'error';
  message: string;
  onDismiss?: () => void;
}) {
  const toneClasses =
    tone === 'success'
      ? 'border-[#657F70]/35 bg-[#657F70]/12 text-[#24262B] dark:bg-[#657F70]/25 dark:text-[#F6F3ED]'
      : tone === 'error'
        ? 'border-[#D77B60]/45 bg-[#D77B60]/14 text-[#7F301B] dark:bg-[#D77B60]/20 dark:text-[#FAD2C5]'
        : 'border-[#B8CAEE] bg-[#DCE5F8]/75 text-[#1D3E9E] dark:border-[#315BDB]/40 dark:bg-[#315BDB]/20 dark:text-[#DCE5F8]';

  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;

  return (
    <div
      className={`rounded-xl border px-4 py-3 text-[0.8125rem] font-normal leading-[1.5] flex items-center justify-between gap-3 ${toneClasses}`}
      role="status"
    >
      <div className="flex items-center gap-2.5">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
