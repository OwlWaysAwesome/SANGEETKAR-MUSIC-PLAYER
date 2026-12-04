import React from 'react';

interface SculpturalVinylHeroProps {
  className?: string;
  bokeh?: boolean;
}

const GROOVE_RADII = [
  184, 178, 172, 166, 160, 154, 148, 142, 134, 128, 122, 116, 110, 102, 96, 90, 84,
];

/**
 * Pure static SVG sculptural 180g obsidian vinyl disc (zero WebGL, zero heavy blur filters).
 * Renders crisp concentric micro-grooves, LP track gaps, cool-silver studio specular sheen,
 * brushed-pearl center label, and machined spindle collar at full sharpness on every display.
 */
const VinylDiscArtwork: React.FC<{ idSuffix: string }> = React.memo(({ idSuffix }) => (
  <svg
    viewBox="0 0 400 400"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-full block"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id={`vinyl-body-${idSuffix}`} cx="36%" cy="28%" r="74%">
        <stop offset="0%" stopColor="#26303C" />
        <stop offset="30%" stopColor="#171E27" />
        <stop offset="68%" stopColor="#0F141B" />
        <stop offset="100%" stopColor="#090D12" />
      </radialGradient>

      <linearGradient id={`vinyl-rim-${idSuffix}`} x1="10%" y1="8%" x2="90%" y2="92%">
        <stop offset="0%" stopColor="rgba(232,242,252,0.74)" />
        <stop offset="32%" stopColor="rgba(182,200,218,0.34)" />
        <stop offset="68%" stopColor="rgba(124,142,162,0.14)" />
        <stop offset="100%" stopColor="rgba(218,230,242,0.38)" />
      </linearGradient>

      <linearGradient id={`sheen-a-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="rgba(226,238,250,0.28)" />
        <stop offset="46%" stopColor="rgba(186,204,222,0.08)" />
        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
      </linearGradient>

      <linearGradient id={`sheen-b-${idSuffix}`} x1="100%" y1="100%" x2="10%" y2="10%">
        <stop offset="0%" stopColor="rgba(196,214,232,0.22)" />
        <stop offset="50%" stopColor="rgba(196,214,232,0.045)" />
        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
      </linearGradient>

      <radialGradient id={`pearl-label-${idSuffix}`} cx="34%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#EDF2F7" />
        <stop offset="45%" stopColor="#D4DEE8" />
        <stop offset="82%" stopColor="#B6C3D0" />
        <stop offset="100%" stopColor="#94A4B4" />
      </radialGradient>

      <linearGradient id={`spindle-collar-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#F5F8FC" />
        <stop offset="50%" stopColor="#B8C7D6" />
        <stop offset="100%" stopColor="#7C8E9F" />
      </linearGradient>
    </defs>

    {/* Outer subtle cool-silver bevel edge */}
    <circle cx="200" cy="200" r="196" fill="rgba(206,222,238,0.08)" />

    {/* Main smoked obsidian 180g vinyl body */}
    <circle
      cx="200"
      cy="200"
      r="192"
      fill={`url(#vinyl-body-${idSuffix})`}
      stroke={`url(#vinyl-rim-${idSuffix})`}
      strokeWidth="2.1"
    />

    {/* Anisotropic dual-fan studio light reflections */}
    <path
      d="M 200 200 L 54 78 A 192 192 0 0 1 258 17 Z"
      fill={`url(#sheen-a-${idSuffix})`}
    />
    <path
      d="M 200 200 L 346 322 A 192 192 0 0 1 142 383 Z"
      fill={`url(#sheen-b-${idSuffix})`}
    />

    {/* Glossy dark LP track-band gaps */}
    <circle cx="200" cy="200" r="158" stroke="rgba(5, 8, 12, 0.72)" strokeWidth="2.2" />
    <circle cx="200" cy="200" r="138" stroke="rgba(5, 8, 12, 0.72)" strokeWidth="2" />
    <circle cx="200" cy="200" r="106" stroke="rgba(5, 8, 12, 0.72)" strokeWidth="2.2" />

    {/* Finely etched concentric micro-grooves catching cool-silver light */}
    {GROOVE_RADII.map((r, i) => (
      <circle
        key={r}
        cx="200"
        cy="200"
        r={r}
        stroke={i % 3 === 0 ? 'rgba(216, 230, 244, 0.16)' : 'rgba(255, 255, 255, 0.06)'}
        strokeWidth={i % 4 === 0 ? '0.9' : '0.6'}
      />
    ))}

    {/* Crisp upper-left and opposing studio arc highlights along grooves */}
    <path
      d="M 58 124 A 158 158 0 0 1 228 44"
      stroke="rgba(235,244,252,0.44)"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    <path
      d="M 86 140 A 126 126 0 0 1 218 76"
      stroke="rgba(220,234,248,0.28)"
      strokeWidth="0.95"
      strokeLinecap="round"
    />
    <path
      d="M 332 276 A 152 152 0 0 1 182 351"
      stroke="rgba(196,214,232,0.22)"
      strokeWidth="1.05"
      strokeLinecap="round"
    />

    {/* Recessed inner deadwax run-out zone */}
    <circle
      cx="200"
      cy="200"
      r="74"
      fill="rgba(7, 10, 14, 0.74)"
      stroke="rgba(220,232,244,0.18)"
      strokeWidth="0.9"
    />

    {/* Brushed-pearl center LP label */}
    <circle
      cx="200"
      cy="200"
      r="64"
      fill={`url(#pearl-label-${idSuffix})`}
      stroke="rgba(255,255,255,0.55)"
      strokeWidth="1.2"
    />
    <circle cx="200" cy="200" r="54" stroke="rgba(12, 16, 22, 0.16)" strokeWidth="0.75" />
    <circle cx="200" cy="200" r="25" stroke="rgba(12, 16, 22, 0.12)" strokeWidth="0.7" />

    {/* Sangeetkar 4-bar waveform mark etched on upper label */}
    <rect x="192.2" y="159.5" width="2.2" height="7" rx="1.1" fill="#0F151D" opacity="0.52" />
    <rect x="196.5" y="156.5" width="2.2" height="13" rx="1.1" fill="#0F151D" opacity="0.78" />
    <rect x="200.8" y="158" width="2.2" height="10" rx="1.1" fill="#0F151D" opacity="0.66" />
    <rect x="205.1" y="160.5" width="2.2" height="5" rx="1.1" fill="#0F151D" opacity="0.46" />

    {/* Subtle micro-typography along lower label */}
    <text
      x="200"
      y="239"
      textAnchor="middle"
      fill="rgba(12, 17, 24, 0.48)"
      fontSize="5.4"
      fontWeight="600"
      letterSpacing="0.8"
      fontFamily="'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    >
      SIDE A · 33⅓ RPM
    </text>

    {/* Machined silver spindle collar & center pin */}
    <circle
      cx="200"
      cy="200"
      r="10.2"
      fill="#0A0E13"
      stroke={`url(#spindle-collar-${idSuffix})`}
      strokeWidth="1.8"
    />
    <circle cx="200" cy="200" r="3.4" fill="#C4D1DE" />
  </svg>
));

/**
 * Lightweight static-imagery vinyl centerpiece (zero WebGL, zero heavy CSS blur filters).
 * Uses pure radial gradients for soft studio lighting and a single GPU-composited rotation.
 */
const SculpturalVinylHero: React.FC<SculpturalVinylHeroProps> = React.memo(
  ({ className = '', bokeh = true }) => (
    <div
      className={`relative select-none pointer-events-none ${className}`}
      aria-hidden="true"
    >
      {/* Pure radial-gradient studio backlight (zero CSS blur filter cost) */}
      <div
        className="pointer-events-none absolute -inset-[20%] rounded-full"
        style={{
          background:
            'radial-gradient(circle at 50% 46%, rgba(190, 208, 226, 0.18) 0%, rgba(126, 148, 170, 0.065) 42%, transparent 68%)',
        }}
      />

      {/* Soft obsidian studio contact shadow (pure radial gradient, zero filter) */}
      <div
        className="pointer-events-none absolute inset-x-[10%] bottom-[-6%] h-[28%] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(3, 6, 10, 0.72) 0%, rgba(3, 6, 10, 0.25) 48%, transparent 72%)',
        }}
      />

      {/* Crisp SVG vinyl artwork with calm compositor-only rotation */}
      <div
        className={`relative w-full h-full ${bokeh ? 'hero-vinyl-lower-fade' : ''}`}
      >
        <div className="w-full h-full hero-vinyl-spin">
          <VinylDiscArtwork idSuffix={bokeh ? 'hero' : 'sleeve'} />
        </div>
      </div>
    </div>
  )
);

export default SculpturalVinylHero;
