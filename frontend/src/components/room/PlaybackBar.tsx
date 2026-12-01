import React, { useRef, useState } from 'react';
import {
  Loader2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ReactionButton } from '../FloatingReactions';
import type { LoopMode, Track } from '../../types/room';

interface PlaybackBarProps {
  currentTrack: Track | null;
  videoId: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  canControl: boolean;
  progress: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  loopMode: LoopMode;
  isShuffle: boolean;
  showLyrics: boolean;
  canGoPrevious: boolean;
  canGoNext: boolean;
  isUserSeekingRef: React.MutableRefObject<boolean>;
  reactionOpen: boolean;
  setReactionOpen: (v: boolean) => void;
  sendReaction: (emoji: string) => void;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  onProgressPreview: (sec: number) => void;
  onSeekCommit: (sec: number) => void;
  onTogglePlay: () => void;
  onPlayPrevious: () => void;
  onPlayNext: () => void;
  onCycleLoop: () => void;
  onToggleShuffle: () => void;
  onToggleLyrics: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
}

export function formatTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

const PlaybackBar: React.FC<PlaybackBarProps> = ({
  currentTrack,
  videoId,
  isPlaying,
  isBuffering,
  canControl,
  progress,
  duration,
  bufferedEnd,
  volume,
  isMuted,
  loopMode,
  isShuffle,
  showLyrics,
  canGoPrevious,
  canGoNext,
  isUserSeekingRef,
  reactionOpen,
  setReactionOpen,
  sendReaction,
  popoverRef,
  onProgressPreview,
  onSeekCommit,
  onTogglePlay,
  onPlayPrevious,
  onPlayNext,
  onCycleLoop,
  onToggleShuffle,
  onToggleLyrics,
  onVolumeChange,
  onToggleMute,
}) => {
  const trackBarRef = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  const safeDuration = duration > 0 ? duration : 1;
  const progressPct = Math.min(100, Math.max(0, (progress / safeDuration) * 100));
  const bufferedPct = Math.min(100, Math.max(0, (bufferedEnd / safeDuration) * 100));

  const getTimeFromClientX = (clientX: number): { time: number; pct: number } => {
    const rect = trackBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { time: 0, pct: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return { time: ratio * (duration || 0), pct: ratio * 100 };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canControl || !videoId || !duration) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isUserSeekingRef.current = true;
    const { time } = getTimeFromClientX(e.clientX);
    onProgressPreview(time);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    const { time, pct } = getTimeFromClientX(e.clientX);
    setHoverTime(time);
    setHoverPercent(pct);
    if (isUserSeekingRef.current && canControl) {
      onProgressPreview(time);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isUserSeekingRef.current) return;
    isUserSeekingRef.current = false;
    const { time } = getTimeFromClientX(e.clientX);
    onSeekCommit(time);
  };

  return (
    <footer className="studio-panel rounded-2xl px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-3.5 shrink-0 z-20 w-full max-w-3xl mx-auto shadow-[0_16px_50px_rgba(0,0,0,0.45)]">
      {/* Row 1: Track Title + Volume */}
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] truncate leading-snug">
              {currentTrack ? currentTrack.title : 'Nothing playing'}
            </h3>
            {currentTrack?.addedBy && (
              <span className="hidden sm:inline-block shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
                via {currentTrack.addedBy}
              </span>
            )}
          </div>
          <p className="text-xs text-[#9a9790] truncate mt-0.5">
            {currentTrack ? currentTrack.author : 'Add a track from search or paste a link'}
          </p>
        </div>

        {/* Desktop Volume Control */}
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded-lg text-white/55 hover:text-white transition-colors"
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4 text-white/40" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Volume"
            className="w-20 h-1 rounded-full appearance-none bg-white/15 accent-[#f4f1ea] cursor-pointer"
          />
        </div>
      </div>

      {/* Row 2: Custom Tactile Scrubber with Buffered Range + Hover Timestamp */}
      <div className="flex items-center gap-3 select-none">
        <span className="font-mono-num text-[11px] text-white/50 w-10 text-right shrink-0">
          {formatTime(progress)}
        </span>

        <div
          ref={trackBarRef}
          role="slider"
          aria-label="Seek timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(progress)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => { isUserSeekingRef.current = false; }}
          onPointerLeave={() => setHoverTime(null)}
          className={`relative flex-1 h-5 flex items-center group touch-none ${
            canControl && videoId ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {/* Hover timestamp tooltip */}
          {hoverTime !== null && duration > 0 && (
            <div
              className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1f1f26] border border-white/10 text-[10px] font-mono-num text-white/90 pointer-events-none shadow-lg"
              style={{ left: `${hoverPercent}%` }}
            >
              {formatTime(hoverTime)}
            </div>
          )}

          {/* Track Rail */}
          <div className="w-full h-[4px] group-hover:h-[5px] transition-all rounded-full bg-white/10 overflow-hidden relative">
            {/* Buffered Bar */}
            <div
              className="absolute inset-y-0 left-0 bg-white/18 transition-all duration-300"
              style={{ width: `${bufferedPct}%` }}
            />
            {/* Active Progress */}
            <div
              className="absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${progressPct}%`,
                background: 'linear-gradient(90deg, var(--theme-color, #e5a94c), #f4f1ea)',
              }}
            />
          </div>

          {/* Scrubber Thumb */}
          {videoId && (
            <div
              className={`absolute w-3 h-3 rounded-full bg-[#f4f1ea] shadow-[0_0_10px_rgba(0,0,0,0.6)] -translate-x-1/2 transition-transform pointer-events-none ${
                canControl
                  ? 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-110'
                  : 'opacity-0'
              }`}
              style={{ left: `${progressPct}%` }}
            />
          )}
        </div>

        <span className="font-mono-num text-[11px] text-white/45 w-10 shrink-0">
          {formatTime(duration)}
        </span>
      </div>

      {/* Row 3: Transport Controls */}
      <div className="flex items-center justify-between sm:justify-center sm:gap-9 pt-0.5">
        {/* Left Secondary Actions */}
        <div className="flex items-center gap-4 sm:gap-5">
          <ReactionButton
            isOpen={reactionOpen}
            setIsOpen={setReactionOpen}
            sendReaction={sendReaction}
            popoverRef={popoverRef}
          />
          <button
            type="button"
            onClick={onToggleShuffle}
            disabled={!canControl}
            className={`p-1.5 rounded-lg transition-colors disabled:opacity-30 ${
              isShuffle ? 'text-[#e5a94c]' : 'text-white/50 hover:text-white'
            }`}
            title="Shuffle Queue"
          >
            <Shuffle className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>

        {/* Center Transport */}
        <div className="flex items-center gap-4 sm:gap-6">
          <button
            type="button"
            onClick={onPlayPrevious}
            disabled={!canControl || !canGoPrevious}
            className="p-2 rounded-full text-white/70 hover:text-white hover:bg-white/[0.06] transition-colors disabled:opacity-25 disabled:hover:bg-transparent"
            title="Previous Track"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!videoId || !canControl}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#f4f1ea] text-[#0a0a0c] flex items-center justify-center hover:bg-white hover:scale-105 active:scale-95 transition-all shadow-[0_8px_28px_rgba(0,0,0,0.45)] disabled:opacity-35 disabled:hover:scale-100"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isBuffering ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
            ) : (
              <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onPlayNext}
            disabled={!canControl || !canGoNext}
            className="p-2 rounded-full text-white/70 hover:text-white hover:bg-white/[0.06] transition-colors disabled:opacity-25 disabled:hover:bg-transparent"
            title="Next Track"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>
        </div>

        {/* Right Secondary Actions */}
        <div className="flex items-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={onCycleLoop}
            disabled={!canControl}
            className={`p-1.5 rounded-lg transition-colors disabled:opacity-30 ${
              loopMode !== 'off' ? 'text-[#e5a94c]' : 'text-white/50 hover:text-white'
            }`}
            title={
              loopMode === 'off'
                ? 'Loop: Off'
                : loopMode === 'queue'
                ? 'Loop: Queue'
                : 'Loop: Single Track'
            }
          >
            {loopMode === 'track' ? (
              <Repeat1 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            ) : (
              <Repeat className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLyrics}
            className={`p-1.5 rounded-lg transition-colors ${
              showLyrics ? 'text-[#e5a94c] bg-white/[0.08]' : 'text-white/50 hover:text-white'
            }`}
            title="Toggle Synced Lyrics (L)"
          >
            <Mic2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      </div>
    </footer>
  );
};

export default PlaybackBar;
