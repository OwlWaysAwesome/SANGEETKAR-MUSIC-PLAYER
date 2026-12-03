import React from 'react';
import type { LiquidGlassController } from './LiquidGlassStage';
import { useGlassSlab } from './useGlassSlab';

interface AcousticGlassPrismProps {
  controllerRef: React.MutableRefObject<LiquidGlassController | null>;
  webglReady: boolean;
}

const VISUALIZER_BARS = [
  { h: 0.28, delay: 0.0, dur: 2.3 },
  { h: 0.44, delay: 0.16, dur: 1.9 },
  { h: 0.68, delay: 0.34, dur: 2.5 },
  { h: 0.52, delay: 0.52, dur: 2.0 },
  { h: 0.84, delay: 0.7, dur: 2.7 },
  { h: 0.96, delay: 0.88, dur: 2.1 },
  { h: 0.62, delay: 1.06, dur: 2.4 },
  { h: 0.78, delay: 0.24, dur: 2.2 },
  { h: 1.0, delay: 0.42, dur: 2.6 },
  { h: 0.72, delay: 0.6, dur: 1.95 },
  { h: 0.88, delay: 0.78, dur: 2.35 },
  { h: 0.56, delay: 0.96, dur: 2.15 },
  { h: 0.82, delay: 0.12, dur: 2.55 },
  { h: 0.64, delay: 0.38, dur: 2.05 },
  { h: 0.46, delay: 0.64, dur: 2.45 },
  { h: 0.34, delay: 0.86, dur: 2.2 },
];

/**
 * Floating sculptural Pure Optical Crystal lens positioned over the luminous
 * painterly heart of the darkroom artwork stage.
 */
const AcousticGlassPrism: React.FC<AcousticGlassPrismProps> = ({
  controllerRef,
  webglReady,
}) => {
  const slab = useGlassSlab<HTMLDivElement>({
    id: 'acoustic-crystal-lens',
    controllerRef,
    style: 'crystal',
    radius: 36,
    order: 8,
  });

  return (
    <div
      ref={slab.ref}
      id="lobby-acoustic-prism"
      {...slab.bindHover}
      onClick={(e) => {
        controllerRef.current?.triggerRipple(e.clientX, e.clientY, 0.88);
      }}
      className={`lobby-reveal-prism relative w-full lg:max-w-[304px] xl:max-w-[336px] h-[126px] sm:h-[144px] lg:h-[clamp(300px,46vh,416px)] rounded-[28px] lg:rounded-[36px] px-5 py-4 lg:px-7 lg:py-6 flex flex-row lg:flex-col items-center lg:items-stretch justify-between gap-4 overflow-hidden ${
        webglReady ? 'bg-transparent' : 'lobby-fallback-crystal'
      }`}
      aria-label="Live synchronized acoustic chamber"
    >
      {/* Top Acoustic Metadata */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 shrink-0">
        <div className="inline-flex items-center gap-2">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="lobby-live-pulse absolute inline-flex h-full w-full rounded-full bg-white/80" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
          </span>
          <span className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-[0.22em] text-white/92 lobby-copy-shadow">
            SYNCED AUDIO
          </span>
        </div>
      </div>

      {/* Center Delicate Rotating Hairline Vinyl Groove Ring (Unobstructed Open Crystal) */}
      <div
        className="relative z-10 flex-1 min-h-0 flex items-center justify-center pointer-events-none"
        aria-hidden="true"
      >
        <div className="relative w-[84px] h-[84px] sm:w-[96px] sm:h-[96px] lg:w-[clamp(136px,22vh,194px)] lg:h-[clamp(136px,22vh,194px)] flex items-center justify-center">
          <svg
            viewBox="0 0 200 200"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full lobby-vinyl-spin"
          >
            {/* Outer precision platter hairline */}
            <circle cx="100" cy="100" r="92" stroke="rgba(255,255,255,0.28)" strokeWidth="0.75" />
            <circle cx="100" cy="100" r="82" stroke="rgba(255,255,255,0.16)" strokeWidth="0.6" />
            <circle cx="100" cy="100" r="72" stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" />
            <circle cx="100" cy="100" r="62" stroke="rgba(255,255,255,0.18)" strokeWidth="0.65" />
            <circle cx="100" cy="100" r="52" stroke="rgba(255,255,255,0.13)" strokeWidth="0.6" />
            <circle cx="100" cy="100" r="42" stroke="rgba(255,255,255,0.15)" strokeWidth="0.6" />

            {/* Subtle opposing specular groove sheen arcs */}
            <path
              d="M 35 45 A 85 85 0 0 1 118 17"
              stroke="rgba(255,255,255,0.68)"
              strokeWidth="1.05"
              strokeLinecap="round"
            />
            <path
              d="M 48 56 A 70 70 0 0 1 112 31"
              stroke="rgba(255,255,255,0.38)"
              strokeWidth="0.8"
              strokeLinecap="round"
            />
            <path
              d="M 165 155 A 85 85 0 0 1 82 183"
              stroke="rgba(255,255,255,0.44)"
              strokeWidth="0.95"
              strokeLinecap="round"
            />

            {/* Minimal acoustic label ring & luminous center spindle */}
            <circle cx="100" cy="100" r="24" stroke="rgba(255,255,255,0.36)" strokeWidth="0.85" />
            <circle cx="100" cy="100" r="3.2" fill="rgba(255,255,255,0.9)" />
          </svg>
        </div>
      </div>

      {/* Bottom Restrained Live Frequency Visualizer */}
      <div
        className="relative z-10 flex items-end justify-center gap-[3.5px] lg:gap-[5px] h-[24px] lg:h-[28px] lg:pb-1 shrink-0"
        aria-hidden="true"
      >
        {VISUALIZER_BARS.map((bar, i) => (
          <span
            key={i}
            className="lobby-spectrum-bar w-[2px] rounded-full bg-white/88 shadow-[0_0_8px_rgba(255,255,255,0.35)]"
            style={{
              height: `${Math.round(bar.h * 100)}%`,
              animationDelay: `${bar.delay}s`,
              animationDuration: `${bar.dur}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
};

export default AcousticGlassPrism;
