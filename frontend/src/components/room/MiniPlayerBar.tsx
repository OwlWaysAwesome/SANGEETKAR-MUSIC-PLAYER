import React from 'react';
import {
  Disc3,
  Gamepad2,
  LogOut,
  Maximize2,
  Pause,
  Play,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ClientGameState, Track } from '../../types/room';

interface MiniPlayerBarProps {
  roomId: string;
  currentTrack: Track | null;
  thumbnailUrl: string | null;
  isPlaying: boolean;
  isMuted: boolean;
  canControl: boolean;
  listenerCount: number;
  gameState: ClientGameState | null;
  isGtsActive: boolean;
  gtsAudioPlaying: boolean;
  mysteryTitle: string;
  mysteryRoundLabel: string;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onExpand: () => void;
  onRequestLeave: () => void;
}

const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  roomId,
  currentTrack,
  thumbnailUrl,
  isPlaying,
  isMuted,
  canControl,
  listenerCount,
  gameState,
  isGtsActive,
  gtsAudioPlaying,
  mysteryTitle,
  mysteryRoundLabel,
  onTogglePlay,
  onToggleMute,
  onExpand,
  onRequestLeave,
}) => {
  const activePlaying = isGtsActive ? gtsAudioPlaying : isPlaying;

  const gameBadgeText = gameState
    ? gameState.type === 'globle'
      ? `Globle R${gameState.roundNumber}`
      : `GTS R${Math.max(1, gameState.roundIndex)}`
    : null;

  const primaryTitle = isGtsActive
    ? mysteryTitle
    : currentTrack?.title || 'Room connected';
  const secondarySubtitle = isGtsActive
    ? mysteryRoundLabel
    : currentTrack?.author || 'Ready to play music';

  return (
    <div
      className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[min(460px,calc(100vw-2.5rem))] z-[85] modal-enter"
      role="region"
      aria-label="Minimized room player"
    >
      <div className="frosted-anchor rounded-[20px] border border-white/[0.14] bg-[#10161E]/94 shadow-[0_18px_48px_rgba(0,0,0,0.58)] px-3 py-2.5 flex items-center gap-3">
        {/* Artwork + Live Equalizer Badge (click to expand) */}
        <button
          type="button"
          onClick={onExpand}
          className="relative w-11 h-11 rounded-xl overflow-hidden bg-white/[0.06] ring-1 ring-white/[0.12] shrink-0 flex items-center justify-center cursor-pointer group"
          title="Return to room"
          aria-label="Expand room player"
        >
          {!isGtsActive && thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={primaryTitle}
              className="w-full h-full object-cover"
            />
          ) : (
            <Disc3
              className={`w-5 h-5 text-[#F5F7FA]/75 ${activePlaying ? 'animate-spin' : ''}`}
              style={{ animationDuration: '6s' }}
            />
          )}
          <div className="absolute inset-0 bg-[#0B0E12]/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Maximize2 className="w-4 h-4 text-[#F5F7FA]" />
          </div>
        </button>

        {/* Track / Room Meta (click to expand) */}
        <button
          type="button"
          onClick={onExpand}
          className="flex-1 min-w-0 text-left cursor-pointer group"
          title="Click to return to room"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.08] font-mono-num text-[9.5px] font-semibold uppercase tracking-wider text-[#F5F7FA]/85 shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activePlaying ? 'bg-emerald-400' : 'bg-[#8FA3B8]'
                }`}
              />
              {roomId}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-[#F5F7FA]/50 shrink-0">
              <Users className="w-2.5 h-2.5" />
              {listenerCount}
            </span>
            {gameBadgeText && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-400/14 border border-emerald-400/25 text-[9.5px] font-semibold text-emerald-200 shrink-0">
                <Gamepad2 className="w-2.5 h-2.5" />
                {gameBadgeText}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] font-semibold text-[#F5F7FA] truncate group-hover:text-white transition-colors">
            {primaryTitle}
          </p>
          <p className="text-[11px] text-[#F5F7FA]/54 truncate">{secondarySubtitle}</p>
        </button>

        {/* Compact Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {canControl && !isGtsActive && currentTrack && (
            <button
              type="button"
              onClick={onTogglePlay}
              className="glass-play-ring w-9 h-9 rounded-full text-[#0C1015] flex items-center justify-center cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#F5F7FA]/75 hover:text-[#F5F7FA] transition-colors cursor-pointer"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onExpand}
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F7FA] transition-colors cursor-pointer"
            aria-label="Expand room"
            title="Expand room"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRequestLeave}
            className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-rose-500/18 flex items-center justify-center text-[#F5F7FA]/58 hover:text-rose-300 transition-colors cursor-pointer"
            aria-label="Leave room"
            title="Leave room"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default React.memo(MiniPlayerBar);
