import { useEffect, useState } from 'react';
import { CREOVIO_LOGO_SRC } from './BrandLogo';

interface PreloaderProps {
  durationMs?: number;
  authReady: boolean;
  onFinish: () => void;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function Preloader({ durationMs = 4000, authReady, onFinish }: PreloaderProps) {
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const linear = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(linear) * 100;
      setProgress(linear >= 1 ? 100 : eased);

      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [durationMs]);

  useEffect(() => {
    if (progress < 100 || !authReady) return;
    setFadingOut(true);
    const timer = window.setTimeout(() => {
      onFinish();
    }, 380);
    return () => window.clearTimeout(timer);
  }, [progress, authReady, onFinish]);

  const clipRight = Math.max(0, 100 - progress);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#171918] px-6 transition-opacity duration-380 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="status"
      aria-label="Loading CREOVIO"
    >
      <div className="relative flex items-center justify-center">
        {/* Subtle ambient lime aura behind the logo mark */}
        <div
          aria-hidden="true"
          className="animate-logo-glow pointer-events-none absolute -inset-x-10 -inset-y-8 rounded-full bg-[#B7D96C]/12 blur-3xl"
        />

        {/* Animated CREOVIO logo reveal */}
        <div className="animate-logo-preloader relative inline-block select-none">
          {/* Dimmed base silhouette */}
          <img
            src={CREOVIO_LOGO_SRC}
            alt="CREOVIO"
            referrerPolicy="no-referrer"
            className="h-14 sm:h-18 w-auto object-contain opacity-20 grayscale"
          />

          {/* Full-luminance progressive logo fill */}
          <img
            src={CREOVIO_LOGO_SRC}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            style={{ clipPath: `inset(0 ${clipRight}% 0 0)` }}
            className="absolute inset-0 h-14 sm:h-18 w-auto object-contain drop-shadow-[0_0_24px_rgba(183,217,108,0.22)]"
          />
        </div>
      </div>
    </div>
  );
}
