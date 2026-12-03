import React from 'react';

interface AudioWaveMarkProps {
  className?: string;
}

/**
 * Live animated 4-bar acoustic waveform mark beside the Sangeetkar wordmark.
 */
const AudioWaveMark: React.FC<AudioWaveMarkProps> = ({ className = 'w-[22px] h-[20px]' }) => (
  <svg
    viewBox="0 0 22 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="1.5"
      y="5.5"
      width="2.4"
      height="9"
      rx="1.2"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-1"
      opacity="0.78"
    />
    <rect
      x="6.8"
      y="1.5"
      width="2.4"
      height="17"
      rx="1.2"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-2"
    />
    <rect
      x="12.1"
      y="3.5"
      width="2.4"
      height="13"
      rx="1.2"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-3"
      opacity="0.92"
    />
    <rect
      x="17.4"
      y="6.5"
      width="2.4"
      height="7"
      rx="1.2"
      fill="currentColor"
      className="lobby-wave-bar lobby-wave-bar-4"
      opacity="0.72"
    />
  </svg>
);

export default AudioWaveMark;
