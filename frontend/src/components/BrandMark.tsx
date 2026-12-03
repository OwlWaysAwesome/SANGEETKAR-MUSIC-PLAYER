import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Pure geometric acoustic-wave emblem for Sangeetkar in crisp ink-slate.
 */
const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-6 h-5' }) => (
  <svg
    viewBox="0 0 24 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="2" y="6" width="2.4" height="8" rx="1.2" fill="currentColor" opacity="0.65" />
    <rect x="7.5" y="2" width="2.4" height="16" rx="1.2" fill="currentColor" />
    <rect x="13" y="4" width="2.4" height="12" rx="1.2" fill="currentColor" opacity="0.88" />
    <rect x="18.5" y="7" width="2.4" height="6" rx="1.2" fill="currentColor" opacity="0.58" />
  </svg>
);

export default BrandMark;
