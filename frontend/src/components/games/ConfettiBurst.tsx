import React, { useEffect, useRef } from 'react';

interface ConfettiBurstProps {
  /** Change this value to a truthy string/number to fire a celebratory burst */
  triggerKey: string | number | null | undefined;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  rotation: number;
  vRot: number;
  alpha: number;
  drag: number;
  gravity: number;
  wobblePhase: number;
  wobbleSpeed: number;
}

// Refined mineral-luxe confetti palette (zero purple or neon)
const CONFETTI_PALETTE = [
  '#F2F5F8', // Alabaster
  '#E8C468', // Warm champagne gold
  '#34D399', // Crisp emerald
  '#8FA3B8', // Mineral silver slate
  '#D9823B', // Warm amber
  '#C7D5E4', // Cool frost
];

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({ triggerKey }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastFiredKeyRef = useRef<string | number | null>(null);

  useEffect(() => {
    if (!triggerKey || lastFiredKeyRef.current === triggerKey) return;
    lastFiredKeyRef.current = triggerKey;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: Particle[] = [];
    const spawnBurst = (originX: number, originY: number, spreadAngle: number, baseAngle: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spreadAngle;
        const speed = 5.5 + Math.random() * 9.5;
        particles.push({
          x: originX + (Math.random() - 0.5) * 32,
          y: originY + (Math.random() - 0.5) * 16,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.5,
          size: 5 + Math.random() * 5,
          aspect: 0.45 + Math.random() * 0.4,
          color: CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.22,
          alpha: 1,
          drag: 0.986 + Math.random() * 0.008,
          gravity: 0.16 + Math.random() * 0.08,
          wobblePhase: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.08 + Math.random() * 0.09,
        });
      }
    };

    // Dual subtle celebratory cannons + gentle center fountain
    spawnBurst(width * 0.28, height * 0.42, 0.95, -Math.PI * 0.36, 36);
    spawnBurst(width * 0.72, height * 0.42, 0.95, -Math.PI * 0.64, 36);
    spawnBurst(width * 0.5, height * 0.36, 1.4, -Math.PI * 0.5, 34);

    let animId = 0;
    const startTime = performance.now();
    const maxDurationMs = 3400;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      let alive = 0;
      for (const p of particles) {
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.wobblePhase += p.wobbleSpeed;
        p.x += p.vx + Math.sin(p.wobblePhase) * 0.6;
        p.y += p.vy;
        p.rotation += p.vRot;

        if (elapsed > maxDurationMs - 1100) {
          p.alpha = Math.max(0, p.alpha - 0.022);
        }

        if (p.alpha > 0.02 && p.y < height + 40) {
          alive += 1;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          const tiltScale = Math.max(0.25, Math.abs(Math.cos(p.wobblePhase)));
          ctx.fillStyle = p.color;
          ctx.fillRect(
            -p.size * 0.5,
            -p.size * p.aspect * 0.5 * tiltScale,
            p.size,
            p.size * p.aspect * tiltScale
          );
          ctx.restore();
        }
      }

      if (alive > 0 && elapsed < maxDurationMs + 300) {
        animId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [triggerKey]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[70] pointer-events-none"
    />
  );
};
