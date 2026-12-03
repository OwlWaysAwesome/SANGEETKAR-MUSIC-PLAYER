import React from 'react';
import { ArrowRight } from 'lucide-react';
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
    style: 'capsule',
    radius: 999,
    order: 30 + index,
  });

  return (
    <button
      ref={slab.ref}
      type="button"
      onClick={() => onSelect(code)}
      {...slab.bindHover}
      className={`lobby-room-chip group relative inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-medium uppercase tracking-[0.11em] text-white/90 hover:text-white cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
        webglReady ? 'bg-transparent' : 'lobby-fallback-chip'
      }`}
    >
      <span className="tabular-nums">{code}</span>
      <ArrowRight
        className="w-3 h-3 text-white/45 opacity-60 -translate-x-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100 group-hover:text-white group-hover:translate-x-0.5"
        strokeWidth={2}
      />
    </button>
  );
};

export default RecentRoomChip;
