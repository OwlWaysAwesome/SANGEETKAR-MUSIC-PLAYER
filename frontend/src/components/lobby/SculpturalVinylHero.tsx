import React from 'react';

interface SculpturalVinylHeroProps {
  className?: string;
  bokeh?: boolean;
}

/**
 * High-craft SVG sculptural vinyl disc in matte charcoal-indigo & smoked crystal
 * with finely etched micro-grooves, studio specular reflections, and satin-pearl label.
 */
const VinylDiscArtwork: React.FC<{ idSuffix: string }> = ({ idSuffix }) => {
  const grooves = [
    182, 174, 166, 158, 150, 142, 134, 126, 118, 110, 102, 94, 86,
  ];

  return (
    <svg
      viewBox="0 0 400 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`vinyl-body-${idSuffix}`} cx="36%" cy="28%" r="74%">
          <stop offset="0%" stopColor="#2A3440" />
          <stop offset="30%" stopColor="#1B222C" />
          <stop offset="70%" stopColor="#12171F" />
          <stop offset="100%" stopColor="#0C1016" />
        </radialGradient>

        <linearGradient id={`vinyl-rim-${idSuffix}`} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="rgba(232,242,252,0.72)" />
          <stop offset="32%" stopColor="rgba(182,200,218,0.34)" />
          <stop offset="68%" stopColor="rgba(124,142,162,0.16)" />
          <stop offset="100%" stopColor="rgba(218,230,242,0.36)" />
        </linearGradient>

        <linearGradient id={`sheen-a-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="rgba(226,238,250,0.26)" />
          <stop offset="45%" stopColor="rgba(186,204,222,0.08)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>

        <linearGradient id={`sheen-b-${idSuffix}`} x1="100%" y1="100%" x2="10%" y2="10%">
          <stop offset="0%" stopColor="rgba(196,214,232,0.2)" />
          <stop offset="50%" stopColor="rgba(196,214,232,0.04)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>

        <radialGradient id={`pearl-label-${idSuffix}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#E6EDF4" />
          <stop offset="46%" stopColor="#CDD8E3" />
          <stop offset="84%" stopColor="#B1BFCB" />
          <stop offset="100%" stopColor="#94A4B4" />
        </radialGradient>
      </defs>

      {/* Outer subtle cool-silver bevel edge */}
      <circle cx="200" cy="200" r="195.5" fill="rgba(206,222,238,0.09)" />

      {/* Main smoked graphite-obsidian vinyl body */}
      <circle
        cx="200"
        cy="200"
        r="192"
        fill={`url(#vinyl-body-${idSuffix})`}
        stroke={`url(#vinyl-rim-${idSuffix})`}
        strokeWidth="2.1"
      />

      {/* Subtle studio conical light reflections */}
      <path
        d="M 200 200 L 56 76 A 192 192 0 0 1 260 17 Z"
        fill={`url(#sheen-a-${idSuffix})`}
      />
      <path
        d="M 200 200 L 344 324 A 192 192 0 0 1 140 383 Z"
        fill={`url(#sheen-b-${idSuffix})`}
      />

      {/* Finely etched concentric micro-grooves catching cool-silver light */}
      {grooves.map((r, i) => (
        <circle
          key={r}
          cx="200"
          cy="200"
          r={r}
          stroke={i % 3 === 0 ? 'rgba(216, 230, 244, 0.16)' : 'rgba(255, 255, 255, 0.065)'}
          strokeWidth={i % 4 === 0 ? '0.9' : '0.6'}
        />
      ))}

      {/* Crisp upper-left studio arc highlights along grooves */}
      <path
        d="M 58 124 A 158 158 0 0 1 228 44"
        stroke="rgba(235,244,252,0.42)"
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

      {/* Recessed inner run-out ring */}
      <circle
        cx="200"
        cy="200"
        r="74"
        fill="rgba(9, 12, 17, 0.65)"
        stroke="rgba(220,232,244,0.18)"
        strokeWidth="0.9"
      />

      {/* Refined brushed-silver / muted-pearl center label */}
      <circle
        cx="200"
        cy="200"
        r="64"
        fill={`url(#pearl-label-${idSuffix})`}
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="1.2"
      />
      <circle
        cx="200"
        cy="200"
        r="53"
        stroke="rgba(12, 16, 22, 0.16)"
        strokeWidth="0.75"
      />
      <circle
        cx="200"
        cy="200"
        r="24"
        stroke="rgba(12, 16, 22, 0.12)"
        strokeWidth="0.7"
      />

      {/* Minimalist center waveform mark etched on muted-pearl label */}
      <rect x="192.5" y="160" width="2.1" height="6.5" rx="1.05" fill="#0F151D" opacity="0.52" />
      <rect x="196.7" y="157" width="2.1" height="12.5" rx="1.05" fill="#0F151D" opacity="0.74" />
      <rect x="200.9" y="158.5" width="2.1" height="9.5" rx="1.05" fill="#0F151D" opacity="0.64" />
      <rect x="205.1" y="161" width="2.1" height="4.5" rx="1.05" fill="#0F151D" opacity="0.44" />

      {/* Precision spindle center well */}
      <circle
        cx="200"
        cy="200"
        r="9.5"
        fill="#10151C"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="1.4"
      />
      <circle cx="200" cy="200" r="3.4" fill="#B8C6D4" />
    </svg>
  );
};

/**
 * Floating sculptural vinyl centerpiece lit for dark mineral obsidian:
 * restrained misty studio backlight, cool-silver top-left rim sheen, tack-sharp
 * upper & central grooves, and creamy optical depth-of-field blur along bottom edge.
 */
const SculpturalVinylHero: React.FC<SculpturalVinylHeroProps> = ({
  className = '',
  bokeh = true,
}) => (
  <div
    className={`hero-vinyl-float relative select-none pointer-events-none ${className}`}
    aria-hidden="true"
  >
    {/* Restrained misty studio backlight directly behind the vinyl for clean tonal separation */}
    <div
      className="absolute -inset-[18%] rounded-full opacity-90"
      style={{
        background:
          'radial-gradient(circle at 50% 46%, rgba(190, 208, 226, 0.22) 0%, rgba(126, 148, 170, 0.09) 46%, transparent 72%)',
        filter: 'blur(34px)',
      }}
    />

    {bokeh ? (
      <>
        {/* Layer A: Creamy optical bokeh blur with generous bleed padding so blur never clips */}
        <div className="hero-vinyl-bokeh-mask absolute -inset-[22%] p-[18%]">
          <div className="w-full h-full" style={{ filter: 'blur(14px)', transform: 'scale(1.03)' }}>
            <div className="w-full h-full hero-vinyl-spin">
              <VinylDiscArtwork idSuffix="bokeh" />
            </div>
          </div>
        </div>

        {/* Layer B: Subtle dark lower contact shadow */}
        <div
          className="absolute inset-x-[12%] bottom-[-8%] h-[34%] rounded-full opacity-60"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(4, 7, 11, 0.72) 0%, transparent 72%)',
            filter: 'blur(26px)',
          }}
        />

        {/* Layer C: Tack-sharp upper & central tactile grooves */}
        <div className="hero-vinyl-sharp-mask relative w-full h-full">
          <div className="w-full h-full hero-vinyl-spin">
            <VinylDiscArtwork idSuffix="sharp" />
          </div>
        </div>
      </>
    ) : (
      <>
        {/* Crisp studio shadow for compact sleeve vinyl */}
        <div
          className="absolute inset-[6%] translate-y-[6%] rounded-full opacity-55"
          style={{
            background: 'radial-gradient(circle at 50% 50%, rgba(4, 6, 10, 0.85) 0%, transparent 72%)',
            filter: 'blur(16px)',
          }}
        />
        <div className="relative w-full h-full hero-vinyl-spin">
          <VinylDiscArtwork idSuffix="crisp" />
        </div>
      </>
    )}
  </div>
);

export default SculpturalVinylHero;
