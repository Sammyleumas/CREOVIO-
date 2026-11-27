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
      className="relative w-full h-full min-h-[340px] sm:min-h-[420px] lg:min-h-[500px] flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#DCDDDA] dark:border-white/10 bg-[#F7F7F4] dark:bg-[#171918] select-none"
    >
      {/* Subtle studio ambient glow matching theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-80"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 52% 46%, rgba(183, 217, 108, 0.14), transparent 62%)'
            : 'radial-gradient(circle at 52% 46%, rgba(183, 217, 108, 0.22), transparent 64%)',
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
            <div className="w-full aspect-video rounded-xl border border-[#DCDDDA] dark:border-white/10 bg-white dark:bg-[#252925] flex flex-col items-center justify-center gap-3 p-8 text-center">
              <Camera className="w-10 h-10 text-[#171918] dark:text-[#B7D96C]" />
              <p className="text-sm font-medium text-[#4F544F] dark:text-[#DCDDDA]">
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
        className="animate-float-shadow pointer-events-none absolute bottom-6 h-5 w-56 sm:w-72 rounded-full blur-md bg-black/25 dark:bg-black/65"
      />
    </div>
  );
}
