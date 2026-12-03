import React from 'react';

interface AudioWaveMarkProps {
  className?: string;
}

/**
 * Weightless animated acoustic-wave mark for the editorial Sangeetkar header.
 */
const AudioWaveMark: React.FC<AudioWaveMarkProps> = ({ className = 'w-6 h-5' }) => (
  <svg
    viewBox="0 0 26 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="1.5"
      y="7"
      width="2.2"
      height="8"
      rx="1.1"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-1"
      opacity="0.72"
    />
    <rect
      x="6.7"
      y="3"
      width="2.2"
      height="16"
      rx="1.1"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-2"
      opacity="0.96"
    />
    <rect
      x="11.9"
      y="1"
      width="2.2"
      height="20"
      rx="1.1"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-3"
    />
    <rect
      x="17.1"
      y="4.5"
      width="2.2"
      height="13"
      rx="1.1"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-4"
      opacity="0.9"
    />
    <rect
      x="22.3"
      y="8"
      width="2.2"
      height="6"
      rx="1.1"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-5"
      opacity="0.68"
    />
  </svg>
);

export default AudioWaveMark;
