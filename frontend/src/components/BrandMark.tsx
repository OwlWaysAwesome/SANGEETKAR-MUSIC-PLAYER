import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Pure geometric acoustic-wave emblem for Sangeetkar.
 */
const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="1"
      y="1"
      width="30"
      height="30"
      rx="9"
      fill="color-mix(in srgb, var(--ambient-primary, #7c6bf0) 20%, rgba(16, 18, 30, 0.85))"
      stroke="rgba(255,255,255,0.18)"
      strokeWidth="1"
    />
    <rect x="8.5" y="13" width="2.4" height="6" rx="1.2" fill="rgba(245,246,250,0.85)" />
    <rect
      x="13"
      y="8.5"
      width="2.4"
      height="15"
      rx="1.2"
      fill="color-mix(in srgb, var(--ambient-primary, #7c6bf0) 65%, #ffffff)"
    />
    <rect x="17.5" y="11" width="2.4" height="10" rx="1.2" fill="#f5f6fa" />
    <rect
      x="22"
      y="14"
      width="2.4"
      height="4"
      rx="1.2"
      fill="color-mix(in srgb, var(--ambient-primary, #7c6bf0) 55%, #ffffff)"
    />
  </svg>
);

export default BrandMark;
