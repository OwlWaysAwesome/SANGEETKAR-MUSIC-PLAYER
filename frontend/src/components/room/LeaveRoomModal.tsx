import React, { useEffect } from 'react';
import { LogOut, Minimize2, Trash2, X } from 'lucide-react';

interface LeaveRoomModalProps {
  roomId: string;
  isHost: boolean;
  hasOtherListeners: boolean;
  isMinimized?: boolean;
  onStay: () => void;
  onMinimize: () => void;
  onExpand?: () => void;
  onLeave: () => void;
  onEndRoom: () => void;
}

const LeaveRoomModal: React.FC<LeaveRoomModalProps> = ({
  roomId,
  isHost,
  hasOtherListeners,
  isMinimized = false,
  onStay,
  onMinimize,
  onExpand,
  onLeave,
  onEndRoom,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onStay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStay]);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#05080C]/72 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-room-modal-title"
      onClick={onStay}
    >
      <div
        className="modal-enter relative w-full max-w-[400px] rounded-[24px] frosted-anchor border border-white/[0.14] bg-[#10161E]/95 p-6 shadow-[0_28px_72px_rgba(0,0,0,0.62)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onStay}
          className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.08] transition-colors cursor-pointer"
          aria-label="Close confirmation"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="pr-8">
          <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#8FA3B8]">
            Room {roomId.toUpperCase()}
          </p>
          <h2
            id="leave-room-modal-title"
            className="mt-1.5 text-[20px] font-semibold tracking-[-0.02em] text-[#F5F7FA]"
          >
            Leave this listening room?
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-[#F5F7FA]/62">
            {isHost && hasOtherListeners
              ? 'If you leave, host control will automatically pass to another listener. Or keep the player minimized to stay connected while browsing.'
              : 'Your synced audio will disconnect if you leave. You can also keep the player minimized to keep listening while you explore.'}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          {!isMinimized ? (
            <button
              type="button"
              onClick={onMinimize}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F2F5F8] hover:bg-white text-[#0C1015] text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Minimize Player &amp; Keep Listening</span>
            </button>
          ) : onExpand ? (
            <button
              type="button"
              onClick={onExpand}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F2F5F8] hover:bg-white text-[#0C1015] text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Return to Room</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onLeave}
            className="w-full py-2.5 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[#F5F7FA] text-[13px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#F5F7FA]/75" />
            <span>Leave Room</span>
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onEndRoom}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/25 text-rose-200 text-[13px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>End Room for Everyone</span>
            </button>
          )}

          <button
            type="button"
            onClick={onStay}
            className="mt-0.5 w-full py-2 px-4 rounded-xl text-[12.5px] font-medium text-[#F5F7FA]/55 hover:text-[#F5F7FA] transition-colors cursor-pointer"
          >
            {isMinimized ? 'Keep Minimized' : 'Stay in Room'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default React.memo(LeaveRoomModal);
