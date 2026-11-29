import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

const VARIANT_MAP: Record<ButtonVariant, string> = {
  primary:
    'bg-[#315BDB] text-white hover:bg-[#274BB8] border border-transparent shadow-[0_1px_2px_rgba(36,38,43,0.12)]',
  secondary:
    'bg-[#24262B] text-[#F6F3ED] hover:bg-[#32353C] dark:bg-[#F6F3ED] dark:text-[#24262B] dark:hover:bg-[#E7E5DF] border border-transparent',
  outline:
    'bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] border border-[#E7E5DF] dark:border-white/15 hover:bg-[#F6F3ED] dark:hover:bg-[#2A2D34]',
  ghost:
    'bg-transparent text-[#5B5F68] dark:text-[#C5C8CE] border border-transparent hover:bg-[#24262B]/6 dark:hover:bg-white/8 hover:text-[#24262B] dark:hover:text-[#F6F3ED]',
  danger:
    'bg-red-600 text-white hover:bg-red-700 border border-transparent',
};

const SIZE_MAP: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 min-h-[34px] text-[0.875rem] rounded-[8px]',
  md: 'px-4 py-2.5 min-h-[40px] text-[0.875rem] rounded-[10px]',
  lg: 'px-5 py-3 min-h-[44px] text-[0.875rem] rounded-[10px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold leading-[1.2] whitespace-nowrap studio-transition disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_MAP[variant]} ${SIZE_MAP[size]} ${className}`}
      {...props}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}
