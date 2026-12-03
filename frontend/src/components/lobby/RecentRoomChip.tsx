import React from 'react';
import type { LiquidGlassController } from './LiquidGlassStage';
import { useGlassSlab } from './useGlassSlab';

interface RecentRoomChipProps {
  code: string;
  index: number;
  controllerRef: React.MutableRefObject<LiquidGlassController | null>;
  webglReady: boolean;
  onSelect: (code: string) => void;
}

const RecentRoomChip: React.FC<RecentRoomChipProps> = ({
  code,
  index,
  controllerRef,
  webglReady,
  onSelect,
}) => {
  const slab = useGlassSlab<HTMLButtonElement>({
    id: `recent-chip-${code}`,
    controllerRef,
    style: 'token',
    radius: 999,
    order: 30 + index,
  });

  return (
    <button
      ref={slab.ref}
      type="button"
      onClick={() => onSelect(code)}
      {...slab.bindHover}
      className={`lobby-session-token group relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[12px] font-semibold uppercase tracking-[0.11em] text-white/94 hover:text-white cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
        webglReady ? 'bg-transparent' : 'lobby-fallback-token'
      }`}
    >
      {/* Tiny 3-bar live room equalizer that gently wakes up on hover */}
      <span
        className="inline-flex items-end gap-[2px] h-[10px] w-[10px] shrink-0"
        aria-hidden="true"
      >
        <span className="lobby-token-eq-bar lobby-token-eq-1 w-[2px] h-full rounded-full bg-white/75 group-hover:bg-white" />
        <span className="lobby-token-eq-bar lobby-token-eq-2 w-[2px] h-full rounded-full bg-white/90 group-hover:bg-white" />
        <span className="lobby-token-eq-bar lobby-token-eq-3 w-[2px] h-full rounded-full bg-white/75 group-hover:bg-white" />
      </span>
      <span className="lobby-code-font tabular-nums">{code}</span>
    </button>
  );
};

export default RecentRoomChip;
