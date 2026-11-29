import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  tone?: 'white' | 'canvas' | 'ink' | 'powder';
  interactive?: boolean;
}

const PADDING_MAP = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

const TONE_MAP = {
  white:
    'bg-white dark:bg-[#1E2025] border-[#E7E5DF] dark:border-white/10 text-[#24262B] dark:text-[#F6F3ED]',
  canvas:
    'bg-[#F6F3ED] dark:bg-[#16181C] border-[#E7E5DF] dark:border-white/10 text-[#24262B] dark:text-[#F6F3ED]',
  ink: 'bg-[#24262B] dark:bg-[#24262B] border-[#24262B] dark:border-white/10 text-[#F6F3ED]',
  powder:
    'bg-[#DCE5F8]/55 dark:bg-[#315BDB]/15 border-[#B8CAEE] dark:border-[#315BDB]/30 text-[#24262B] dark:text-[#F6F3ED]',
};

export function Card({
  children,
  padding = 'md',
  tone = 'white',
  interactive = false,
  className = '',
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-2xl border shadow-[0_1px_2px_rgba(36,38,43,0.04)] ${TONE_MAP[tone]} ${PADDING_MAP[padding]} ${
        interactive
          ? 'hover:border-[#315BDB]/55 dark:hover:border-[#4D74EA]/55 studio-transition'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
