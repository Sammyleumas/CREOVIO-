import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const BASE_FIELD_CLASS =
  'w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3.5 py-2.5 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] placeholder:text-[#727680] dark:placeholder:text-[#9397A1] focus:border-[#315BDB] dark:focus:border-[#4D74EA] focus:bg-white dark:focus:bg-[#1E2025] focus:outline-none studio-transition disabled:opacity-60 disabled:cursor-not-allowed';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className = '',
}: FormFieldProps) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        htmlFor={htmlFor}
        className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-[#9A4229] dark:text-[#FAD2C5]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          {hint}
        </p>
      )}
      {error && (
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${BASE_FIELD_CLASS} ${className}`} {...props} />;
}

export function Textarea({
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${BASE_FIELD_CLASS} ${className}`} {...props} />;
}

export function Select({
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${BASE_FIELD_CLASS} ${className}`} {...props}>
      {children}
    </select>
  );
}
