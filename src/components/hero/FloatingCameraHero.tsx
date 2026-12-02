import { useRef, useState, type PointerEvent } from 'react';
import { Camera } from 'lucide-react';
import type { ThemeMode } from '../../context/AuthContext';

interface FloatingCameraHeroProps {
  theme: ThemeMode;
}

const DARK_CAMERA_SRC = '/src/assets/images/hero_real_camera_dark_1795779658225.jpg';
const LIGHT_CAMERA_SRC = '/src/assets/images/hero_real_camera_light_1795779660077.jpg';

export function FloatingCameraHero({ theme }: FloatingCameraHeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [darkFailed, setDarkFailed] = useState(false);
  const [lightFailed, setLightFailed] = useState(false);

  const isDark = theme === 'dark';
  const failed = isDark ? darkFailed : lightFailed;

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({
      rx: Number((-ny * 4.5).toFixed(2)),
      ry: Number((nx * 6).toFixed(2)),
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      data-cursor="Tilt Stage"
      className="relative w-full h-full min-h-[340px] sm:min-h-[420px] lg:min-h-[500px] flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] select-none shadow-[0_12px_32px_rgba(36,38,43,0.06)]"
    >
      {/* Subtle studio ambient glow matching theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-85"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 52% 46%, rgba(49, 91, 219, 0.22), transparent 64%)'
            : 'radial-gradient(circle at 52% 46%, rgba(220, 229, 248, 0.72), transparent 66%)',
        }}
      />

      {/* Interactive tilted + continuously floating real camera */}
      <div
        className="relative z-10 w-full h-full flex items-center justify-center p-4 sm:p-6 transition-transform duration-300 ease-out"
        style={{
          transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        <div className="animate-float-camera w-full max-w-[600px] flex items-center justify-center">
          {failed ? (
            <div className="w-full aspect-video rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#24262B] flex flex-col items-center justify-center gap-3 p-8 text-center">
              <Camera className="w-10 h-10 text-[#315BDB] dark:text-[#B8CBFF]" />
              <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#C5C8CE]">
                Full-Frame Cinema Camera Stage
              </p>
            </div>
          ) : (
            <img
              src={isDark ? DARK_CAMERA_SRC : LIGHT_CAMERA_SRC}
              alt="Floating full-frame mirrorless cinema camera in studio lighting"
              referrerPolicy="no-referrer"
              onError={() => (isDark ? setDarkFailed(true) : setLightFailed(true))}
              className="w-full h-auto max-h-[410px] object-contain rounded-xl pointer-events-none"
            />
          )}
        </div>
      </div>

      {/* Ground contact shadow breathing synchronously with float animation */}
      <div
        aria-hidden="true"
        className="animate-float-shadow pointer-events-none absolute bottom-6 h-5 w-56 sm:w-72 rounded-full blur-md bg-[#24262B]/20 dark:bg-black/65"
      />
    </div>
  );
}
