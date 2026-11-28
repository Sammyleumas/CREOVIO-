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
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#171918] px-6 transition-opacity duration-380 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="status"
      aria-label="Loading CREOVIO"
    >
      <div className="relative flex flex-col items-center justify-center gap-7">
        {/* Crisp ambient lime aura behind the enlarged logo mark */}
        <div
          aria-hidden="true"
          className="animate-logo-glow pointer-events-none absolute -inset-x-14 -inset-y-10 rounded-full bg-[#B7D96C]/20 blur-3xl"
        />

        {/* Large, high-visibility animated CREOVIO logo reveal */}
        <div className="animate-logo-preloader relative inline-block select-none">
          {/* Visible full-color base layer so brand mark is immediately clear */}
          <img
            src={CREOVIO_LOGO_SRC}
            alt="CREOVIO"
            referrerPolicy="no-referrer"
            className="w-[260px] sm:w-[380px] md:w-[460px] max-w-[84vw] h-auto object-contain opacity-45 brightness-110"
          />

          {/* Full-luminance progressive logo sweep */}
          <img
            src={CREOVIO_LOGO_SRC}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            style={{ clipPath: `inset(0 ${clipRight}% 0 0)` }}
            className="absolute inset-0 w-[260px] sm:w-[380px] md:w-[460px] max-w-[84vw] h-auto object-contain brightness-110 drop-shadow-[0_0_32px_rgba(183,217,108,0.42)]"
          />
        </div>

        {/* Clean minimal progress hairline matching logo width */}
        <div className="relative w-44 sm:w-56 h-[2px] rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-[#B7D96C] transition-[width] duration-75 ease-out"
            style={{ width: `${Math.round(progress)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
