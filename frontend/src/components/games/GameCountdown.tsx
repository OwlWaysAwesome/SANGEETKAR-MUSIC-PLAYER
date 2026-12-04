import React, { useEffect, useRef, useState } from 'react';
import { getServerTime } from '../../lib/socket';

interface GameCountdownProps {
  title: string;
  subtitle: string;
  countdownEndsServerTime?: number;
  totalDurationMs?: number;
}

const RING_RADIUS = 72;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Synchronized 3-2-1 pre-game countdown synced to server NTP time.
 * Updates the circular SVG progress ring directly via ref (zero 60fps React re-renders).
 */
const GameCountdown: React.FC<GameCountdownProps> = ({
  title,
  subtitle,
  countdownEndsServerTime,
  totalDurationMs = 3000,
}) => {
  const [digit, setDigit] = useState<number>(() => {
    if (!countdownEndsServerTime) return 3;
    const left = Math.max(0, countdownEndsServerTime - getServerTime());
    return Math.min(3, Math.max(1, Math.ceil(left / 1000)));
  });

  const ringRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    if (!countdownEndsServerTime) return;
    let rafId = 0;

    const tick = () => {
      const left = Math.max(0, countdownEndsServerTime - getServerTime());
      const nextDigit = Math.min(3, Math.max(1, Math.ceil(left / 1000)));
      setDigit((prev) => (prev === nextDigit ? prev : nextDigit));

      if (ringRef.current) {
        const ratio = Math.max(0, Math.min(1, left / totalDurationMs));
        ringRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      }

      if (left > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [countdownEndsServerTime, totalDurationMs]);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-5 px-4 text-center select-none">
      <div className="flex flex-col items-center gap-1">
        <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.1] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F5F7FA]/75">
          Get Ready
        </span>
        <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#F5F7FA] mt-1">
          {title}
        </h2>
        <p className="text-xs sm:text-[13px] text-[#F5F7FA]/55">{subtitle}</p>
      </div>

      <div className="relative w-[176px] h-[176px] sm:w-[196px] sm:h-[196px] flex items-center justify-center">
        <svg
          viewBox="0 0 176 176"
          className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx="88"
            cy="88"
            r={RING_RADIUS}
            fill="none"
            stroke="rgba(245, 247, 250, 0.08)"
            strokeWidth="3.5"
          />
          <circle
            ref={ringRef}
            cx="88"
            cy="88"
            r={RING_RADIUS}
            fill="none"
            stroke="#F2F5F8"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={0}
          />
        </svg>

        <div className="w-[128px] h-[128px] sm:w-[144px] sm:h-[144px] rounded-full bg-gradient-to-br from-[#1D252E] via-[#141A22] to-[#0B0E12] border border-white/[0.14] shadow-[0_20px_48px_rgba(4,7,11,0.62)] flex items-center justify-center">
          <span
            key={digit}
            className="countdown-digit-pop font-mono-num text-6xl sm:text-7xl font-bold tracking-[-0.04em] text-[#F5F7FA]"
          >
            {digit}
          </span>
        </div>
      </div>

      <p className="text-xs text-[#F5F7FA]/48">
        Game starts in a moment — everyone is synced
      </p>
    </div>
  );
};

export default React.memo(GameCountdown);
