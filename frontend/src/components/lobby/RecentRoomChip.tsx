import React from 'react';

interface RecentRoomChipProps {
  code: string;
  onSelect: (code: string) => void;
}

const RecentRoomChip: React.FC<RecentRoomChipProps> = ({ code, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(code)}
    className="lobby-session-token group inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-[12px] bg-white/[0.055] hover:bg-[#F2F5F8] text-[#F5F7FA]/85 hover:text-[#0C1015] border border-white/[0.09] hover:border-[#F2F5F8] text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.04em] sm:tracking-[0.06em] cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] shrink-0"
  >
    <span
      className="inline-flex items-end gap-[1.6px] h-[8px] w-[7.5px] sm:h-[8.5px] sm:w-[8.5px] shrink-0"
      aria-hidden="true"
    >
      <span className="lobby-token-eq-bar lobby-token-eq-1 w-[1.6px] h-full rounded-full bg-[#F5F7FA]/45 group-hover:bg-[#0C1015]/70" />
      <span className="lobby-token-eq-bar lobby-token-eq-2 w-[1.6px] h-full rounded-full bg-[#F5F7FA]/85 group-hover:bg-[#0C1015]" />
      <span className="lobby-token-eq-bar lobby-token-eq-3 w-[1.6px] h-full rounded-full bg-[#F5F7FA]/45 group-hover:bg-[#0C1015]/70" />
    </span>
    <span className="font-mono-num">{code}</span>
  </button>
);

export default RecentRoomChip;
