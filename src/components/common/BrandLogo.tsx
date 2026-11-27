import { useState } from 'react';

export const CREOVIO_LOGO_SRC =
  '/assets/aistudio/file_00000000995481f49a643df405b2507f_2963ba7f.png';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  surface?: 'auto' | 'dark';
  className?: string;
}

export function BrandLogo({ size = 'md', surface = 'auto', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  const heightClass =
    size === 'sm' ? 'h-6' : size === 'lg' ? 'h-14 sm:h-16' : 'h-7';

  if (failed) {
    return (
      <span className={`font-display text-lg font-bold tracking-tight ${className}`}>
        CREOVIO
      </span>
    );
  }

  const lightModeFrame =
    surface === 'dark'
      ? ''
      : 'rounded-lg bg-[#171918] px-2.5 py-1 dark:bg-transparent dark:px-0 dark:py-0';

  return (
    <span className={`inline-flex items-center shrink-0 ${lightModeFrame} ${className}`}>
      <img
        src={CREOVIO_LOGO_SRC}
        alt="CREOVIO"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${heightClass} w-auto object-contain select-none`}
      />
    </span>
  );
}
