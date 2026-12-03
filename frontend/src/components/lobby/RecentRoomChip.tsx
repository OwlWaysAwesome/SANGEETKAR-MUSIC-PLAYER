import React from 'react';

interface RecentRoomChipProps {
  code: string;
  onSelect: (code: string) => void;
}

const RecentRoomChip: React.FC<RecentRoomChipProps> = ({ code, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(code)}
    className="lobby-session-token group inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#16222E]/[0.055] hover:bg-[#16222E] text-[#16222E] hover:text-white border border-[#16222E]/[0.08] hover:border-[#16222E] text-[12px] font-semibold uppercase tracking-[0.09em] cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97]"
  >
    <span
      className="inline-flex items-end gap-[2px] h-[10px] w-[10px] shrink-0"
      aria-hidden="true"
    >
      <span className="lobby-token-eq-bar lobby-token-eq-1 w-[2px] h-full rounded-full bg-[#4A5E70] group-hover:bg-white/90" />
      <span className="lobby-token-eq-bar lobby-token-eq-2 w-[2px] h-full rounded-full bg-[#16222E] group-hover:bg-white" />
      <span className="lobby-token-eq-bar lobby-token-eq-3 w-[2px] h-full rounded-full bg-[#4A5E70] group-hover:bg-white/90" />
    </span>
    <span className="font-mono-num">{code}</span>
  </button>
);

export default RecentRoomChip;
