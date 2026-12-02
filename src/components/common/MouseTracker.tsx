import { useEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from 'motion/react';

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  growth: number;
  alpha: number;
  decay: number;
  seed: number;
  r: number;
  g: number;
  b: number;
}

interface MouseTrackerProps {
  containerRef: RefObject<HTMLElement | null>;
}

const MAX_PUFFS = 150;

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) {
    r1 = c;
    g1 = x;
  } else if (hue < 120) {
    r1 = x;
    g1 = c;
  } else if (hue < 180) {
    g1 = c;
    b1 = x;
  } else if (hue < 240) {
    g1 = x;
    b1 = c;
  } else if (hue < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

export function MouseTracker({ containerRef }: MouseTrackerProps) {
  const prefersReduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const puffsRef = useRef<SmokePuff[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const hueRef = useRef<number>(224); // Starts near Studio Cobalt (#315BDB)

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReduced) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!mq.matches) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    if (!container || !canvas || !ctx) return;

    const sizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    sizeCanvas();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(sizeCanvas);
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', sizeCanvas, { passive: true });
    }

    const spawnPuff = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      hueOffset = 0,
      boost = 1
    ) => {
      const list = puffsRef.current;
      if (list.length >= MAX_PUFFS) {
        list.shift();
      }
      const isDark = document.documentElement.classList.contains('dark');
      const hue = (hueRef.current + hueOffset + (Math.random() - 0.5) * 24) % 360;
      const [r, g, b] = hslToRgb(hue, isDark ? 0.88 : 0.84, isDark ? 0.62 : 0.54);

      list.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: vx * 0.2 + (Math.random() - 0.5) * 0.55,
        vy: vy * 0.2 - 0.28 - Math.random() * 0.45,
        radius: (18 + Math.random() * 18) * boost,
        growth: (0.58 + Math.random() * 0.52) * boost,
        alpha: Math.min(0.28, (0.14 + Math.random() * 0.09) * boost),
        decay: 0.0026 + Math.random() * 0.0022,
        seed: Math.random() * Math.PI * 2,
        r,
        g,
        b,
      });
    };

    const drawFrame = (time: number) => {
      rafRef.current = null;
      const rect = container.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);

      const list = puffsRef.current;
      if (list.length === 0) return;

      for (let i = list.length - 1; i >= 0; i -= 1) {
        const p = list[i];
        const swirl = Math.sin(time * 0.0025 + p.seed) * 0.055;
        p.vx = p.vx * 0.985 + swirl;
        p.vy = p.vy * 0.985 - 0.008;
        p.x += p.vx;
        p.y += p.vy;
        p.radius += p.growth;
        p.alpha -= p.decay;

        if (p.alpha <= 0.003) {
          list.splice(i, 1);
          continue;
        }

        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius);
        grad.addColorStop(0, `rgba(${p.r}, ${p.g}, ${p.b}, ${p.alpha.toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(${p.r}, ${p.g}, ${p.b}, ${(p.alpha * 0.46).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${p.r}, ${p.g}, ${p.b}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (list.length > 0) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    const ensureLoop = () => {
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

      const prev = lastPosRef.current;
      if (prev) {
        const dx = x - prev.x;
        const dy = y - prev.y;
        const dist = Math.hypot(dx, dy);
        hueRef.current = (hueRef.current + Math.max(1.2, dist * 0.55)) % 360;
        const steps = Math.min(6, Math.max(1, Math.floor(dist / 12)));

        for (let s = 0; s < steps; s += 1) {
          const t = steps === 1 ? 1 : (s + 1) / steps;
          const px = prev.x + dx * t;
          const py = prev.y + dy * t;
          spawnPuff(px, py, dx / Math.max(1, steps), dy / Math.max(1, steps), 0, 1);
          if (s % 2 === 0) {
            // Layered complementary color wisp for rich multi-color blending
            spawnPuff(px, py, dx / Math.max(1, steps), dy / Math.max(1, steps), 48, 0.92);
          }
        }
      } else {
        spawnPuff(x, y, 0, 0, 0, 1.05);
        spawnPuff(x, y, 0, 0, 52, 0.95);
      }

      lastPosRef.current = { x, y };
      ensureLoop();
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      for (let i = 0; i < 12; i += 1) {
        const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.35;
        const speed = 1.6 + Math.random() * 2.4;
        spawnPuff(
          x,
          y,
          Math.cos(angle) * speed * 3,
          Math.sin(angle) * speed * 3,
          i * 30,
          1.25
        );
      }
      ensureLoop();
    };

    const handlePointerLeave = () => {
      lastPosRef.current = null;
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerdown', handlePointerDown, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', sizeCanvas);
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerdown', handlePointerDown);
      container.removeEventListener('pointerleave', handlePointerLeave);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [containerRef, prefersReduced]);

  if (prefersReduced) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[2] w-full h-full"
    />
  );
}
