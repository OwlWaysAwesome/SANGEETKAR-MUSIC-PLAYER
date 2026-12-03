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
        <radialGradient id={`vinyl-body-${idSuffix}`} cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#314459" />
          <stop offset="32%" stopColor="#1D2B3B" />
          <stop offset="72%" stopColor="#131D29" />
          <stop offset="100%" stopColor="#0E1620" />
        </radialGradient>

        <linearGradient id={`vinyl-rim-${idSuffix}`} x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.85)" />
          <stop offset="35%" stopColor="rgba(216,232,244,0.42)" />
          <stop offset="70%" stopColor="rgba(162,188,210,0.18)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.48)" />
        </linearGradient>

        <linearGradient id={`sheen-a-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
          <stop offset="45%" stopColor="rgba(202,224,240,0.08)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>

        <linearGradient id={`sheen-b-${idSuffix}`} x1="100%" y1="100%" x2="10%" y2="10%">
          <stop offset="0%" stopColor="rgba(214,232,245,0.22)" />
          <stop offset="50%" stopColor="rgba(214,232,245,0.04)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>

        <radialGradient id={`pearl-label-${idSuffix}`} cx="36%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#EBF2F7" />
          <stop offset="85%" stopColor="#D3E0EA" />
          <stop offset="100%" stopColor="#BFCFDC" />
        </radialGradient>
      </defs>

      {/* Outer smoked-crystal bevel halo */}
      <circle cx="200" cy="200" r="196" fill="rgba(255,255,255,0.14)" />

      {/* Main matte charcoal-indigo vinyl body */}
      <circle
        cx="200"
        cy="200"
        r="192"
        fill={`url(#vinyl-body-${idSuffix})`}
        stroke={`url(#vinyl-rim-${idSuffix})`}
        strokeWidth="2"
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

      {/* Finely etched concentric micro-grooves */}
      {grooves.map((r, i) => (
        <circle
          key={r}
          cx="200"
          cy="200"
          r={r}
          stroke={i % 3 === 0 ? 'rgba(220, 234, 245, 0.14)' : 'rgba(255, 255, 255, 0.065)'}
          strokeWidth={i % 4 === 0 ? '0.9' : '0.6'}
        />
      ))}

      {/* Crisp upper-left studio arc highlights along grooves */}
      <path
        d="M 62 128 A 156 156 0 0 1 224 46"
        stroke="rgba(255,255,255,0.34)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M 88 142 A 126 126 0 0 1 218 76"
        stroke="rgba(232,242,250,0.24)"
        strokeWidth="0.95"
        strokeLinecap="round"
      />
      <path
        d="M 332 276 A 152 152 0 0 1 182 351"
        stroke="rgba(210,228,242,0.22)"
        strokeWidth="1.05"
        strokeLinecap="round"
      />

      {/* Recessed inner run-out ring */}
      <circle
        cx="200"
        cy="200"
        r="74"
        fill="rgba(12, 19, 28, 0.55)"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="0.9"
      />

      {/* Refined satin-pearl center label */}
      <circle
        cx="200"
        cy="200"
        r="64"
        fill={`url(#pearl-label-${idSuffix})`}
        stroke="rgba(255,255,255,0.9)"
        strokeWidth="1.2"
      />
      <circle
        cx="200"
        cy="200"
        r="53"
        stroke="rgba(22, 34, 46, 0.14)"
        strokeWidth="0.75"
      />
      <circle
        cx="200"
        cy="200"
        r="24"
        stroke="rgba(22, 34, 46, 0.11)"
        strokeWidth="0.7"
      />

      {/* Minimalist center waveform mark etched on satin-pearl label */}
      <rect x="192.5" y="160" width="2.1" height="6.5" rx="1.05" fill="#16222E" opacity="0.45" />
      <rect x="196.7" y="157" width="2.1" height="12.5" rx="1.05" fill="#16222E" opacity="0.65" />
      <rect x="200.9" y="158.5" width="2.1" height="9.5" rx="1.05" fill="#16222E" opacity="0.58" />
      <rect x="205.1" y="161" width="2.1" height="4.5" rx="1.05" fill="#16222E" opacity="0.38" />

      {/* Precision spindle center well */}
      <circle
        cx="200"
        cy="200"
        r="9.5"
        fill="#192634"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.5"
      />
      <circle cx="200" cy="200" r="3.5" fill="#D4E2EC" />
    </svg>
  );
};

/**
 * Floating sculptural vinyl centerpiece with selective optical depth-of-field:
 * tack-sharp upper & center grooves melting into creamy optical bokeh along
 * the lower arc behind the frosted glass cards.
 */
const SculpturalVinylHero: React.FC<SculpturalVinylHeroProps> = ({
  className = '',
  bokeh = true,
}) => (
  <div
    className={`hero-vinyl-float relative select-none pointer-events-none ${className}`}
    aria-hidden="true"
  >
    {/* Soft ambient atmospheric diffusion halo behind the disc */}
    <div
      className="absolute -inset-[12%] rounded-full opacity-55"
      style={{
        background:
          'radial-gradient(circle at 50% 44%, rgba(255,255,255,0.62) 0%, rgba(164,191,212,0.2) 52%, transparent 74%)',
        filter: 'blur(26px)',
      }}
    />

    {bokeh ? (
      <>
        {/* Layer A: Creamy optical bokeh blur with generous bleed padding so blur never clips to a box */}
        <div className="hero-vinyl-bokeh-mask absolute -inset-[22%] p-[18%]">
          <div className="w-full h-full" style={{ filter: 'blur(14px)', transform: 'scale(1.03)' }}>
            <div className="w-full h-full hero-vinyl-spin">
              <VinylDiscArtwork idSuffix="bokeh" />
            </div>
          </div>
        </div>

        {/* Layer B: Extra soft low-arc contact shadow */}
        <div
          className="absolute inset-x-[10%] bottom-[-6%] h-[36%] rounded-full opacity-38"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(20, 32, 46, 0.5) 0%, transparent 72%)',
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
          className="absolute inset-[6%] translate-y-[6%] rounded-full opacity-30"
          style={{
            background: 'radial-gradient(circle at 50% 50%, rgba(20, 32, 46, 0.65) 0%, transparent 72%)',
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
