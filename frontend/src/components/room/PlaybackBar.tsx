import React, { useRef, useState } from 'react';
import {
  Disc3,
  ListMusic,
  Loader2,
  Mic2,
  PanelRight,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Users,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ReactionButton } from '../FloatingReactions';
import type { ClockStats } from '../../lib/socket';
import type { LoopMode, Track } from '../../types/room';

interface PlaybackBarProps {
  currentTrack: Track | null;
  videoId: string | null;
  thumbnailUrl: string | null;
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
  isSidebarOpen: boolean;
  queueCount: number;
  suggestionCount: number;
  listenerCount: number;
  clockStats: ClockStats;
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
  onToggleSidebar: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onForceResync: () => void;
  onMobileOpenSheet: (mode: 'search' | 'queue' | 'people') => void;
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
  thumbnailUrl,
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
  isSidebarOpen,
  queueCount,
  suggestionCount,
  listenerCount,
  clockStats,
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
  onToggleSidebar,
  onVolumeChange,
  onToggleMute,
  onForceResync,
  onMobileOpenSheet,
}) => {
  const desktopScrubberRef = useRef<HTMLDivElement>(null);
  const mobileScrubberRef = useRef<HTMLDivElement>(null);
  const volumeRailRef = useRef<HTMLDivElement>(null);

  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [showRemaining, setShowRemaining] = useState(true);

  const safeDuration = duration > 0 ? duration : 1;
  const progressPct = Math.min(100, Math.max(0, (progress / safeDuration) * 100));
  const bufferedPct = Math.min(100, Math.max(0, (bufferedEnd / safeDuration) * 100));
  const effectiveVolume = isMuted ? 0 : volume;
  const remainingSec = Math.max(0, (duration || 0) - progress);

  const computeSeekFromElement = (el: HTMLDivElement | null, clientX: number) => {
    const rect = el?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { time: 0, pct: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return { time: ratio * (duration || 0), pct: ratio * 100 };
  };

  const makeSeekHandlers = (ref: React.RefObject<HTMLDivElement | null>) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!canControl || !videoId || !duration) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      isUserSeekingRef.current = true;
      setIsDraggingSeek(true);
      const { time, pct } = computeSeekFromElement(ref.current, e.clientX);
      setHoverTime(time);
      setHoverPercent(pct);
      onProgressPreview(time);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!duration) return;
      const { time, pct } = computeSeekFromElement(ref.current, e.clientX);
      setHoverTime(time);
      setHoverPercent(pct);
      if (isUserSeekingRef.current && canControl) {
        onProgressPreview(time);
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isUserSeekingRef.current) return;
      isUserSeekingRef.current = false;
      setIsDraggingSeek(false);
      const { time } = computeSeekFromElement(ref.current, e.clientX);
      onSeekCommit(time);
    },
    onPointerCancel: () => {
      isUserSeekingRef.current = false;
      setIsDraggingSeek(false);
    },
    onPointerLeave: () => {
      if (!isUserSeekingRef.current) setHoverTime(null);
    },
  });

  const updateVolumeFromClientX = (clientX: number) => {
    const rect = volumeRailRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onVolumeChange(Math.round(ratio * 100));
  };

  const desktopSeekHandlers = makeSeekHandlers(desktopScrubberRef);
  const mobileSeekHandlers = makeSeekHandlers(mobileScrubberRef);

  const renderVolumeIcon = () => {
    if (effectiveVolume === 0) return <VolumeX className="w-[17px] h-[17px] text-white/45" />;
    if (effectiveVolume < 45) return <Volume1 className="w-[17px] h-[17px]" />;
    return <Volume2 className="w-[17px] h-[17px]" />;
  };

  const mobileSyncText = !clockStats.connected
    ? 'Offline'
    : isBuffering
    ? 'Buffering'
    : clockStats.rttMs !== null
    ? `Synced · ${clockStats.rttMs}ms`
    : 'Synced';

  return (
    <footer className="relative z-30 w-full shrink-0">
      {/* ================================================================
          DESKTOP UNIFIED LIQUID-GLASS TRANSPORT DOCK
          (Fixes reference seeker placement — seeker sits directly with transport)
          ================================================================ */}
      <div className="hidden md:block px-6 pb-4 pt-1">
        <div className="glass-dock rounded-[22px] px-5 py-3 grid grid-cols-[minmax(180px,1fr)_minmax(340px,540px)_minmax(180px,1fr)] items-center gap-4">
          {/* Left: Track Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={currentTrack ? onToggleLyrics : undefined}
              disabled={!currentTrack}
              className="relative w-12 h-12 rounded-xl overflow-hidden bg-white/[0.06] ring-1 ring-white/12 shrink-0 group cursor-pointer disabled:cursor-default"
              title={currentTrack ? (showLyrics ? 'Show artwork' : 'Open stage lyrics') : undefined}
            >
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={currentTrack?.title || 'Album art'}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Disc3 className="w-5 h-5 text-white/25" />
                </div>
              )}
            </button>

            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-[#f5f6fa] truncate leading-snug">
                {currentTrack ? currentTrack.title : 'Nothing playing'}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] truncate mt-0.5">
                {currentTrack ? currentTrack.author : 'Search above or paste a link'}
              </p>
            </div>
          </div>

          {/* Center: Transport Controls + Integrated Elastic Scrubber */}
          <div className="flex flex-col items-center gap-1.5 w-full">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={onToggleShuffle}
                disabled={!canControl}
                className={`tactile-icon relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 ${
                  isShuffle ? 'text-white' : 'text-[var(--ink-tertiary)] hover:text-white'
                }`}
                title="Shuffle queue"
                aria-label="Shuffle queue"
                aria-pressed={isShuffle}
              >
                <Shuffle className="w-[15px] h-[15px]" />
                {isShuffle && (
                  <span
                    className="absolute bottom-0.5 w-1 h-1 rounded-full"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                    }}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={onPlayPrevious}
                disabled={!canControl || !canGoPrevious}
                className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
                title="Previous track"
                aria-label="Previous track"
              >
                <SkipBack className="w-[18px] h-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!videoId || !canControl}
                className="glass-play-ring w-11 h-11 rounded-full text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default"
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isBuffering ? (
                  <Loader2 className="w-[19px] h-[19px] animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-[19px] h-[19px] fill-current" />
                ) : (
                  <Play className="w-[19px] h-[19px] fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onPlayNext}
                disabled={!canControl || !canGoNext}
                className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
                title="Next track"
                aria-label="Next track"
              >
                <SkipForward className="w-[18px] h-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleLoop}
                disabled={!canControl}
                className={`tactile-icon relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 ${
                  loopMode !== 'off' ? 'text-white' : 'text-[var(--ink-tertiary)] hover:text-white'
                }`}
                title={
                  loopMode === 'off'
                    ? 'Loop: Off'
                    : loopMode === 'queue'
                    ? 'Loop: Queue'
                    : 'Loop: Single track'
                }
                aria-label="Cycle repeat mode"
              >
                {loopMode === 'track' ? (
                  <Repeat1 className="w-[16px] h-[16px]" />
                ) : (
                  <Repeat className="w-[15px] h-[15px]" />
                )}
                {loopMode !== 'off' && (
                  <span
                    className="absolute bottom-0.5 w-1 h-1 rounded-full"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                    }}
                  />
                )}
              </button>
            </div>

            {/* Integrated Tactile Elastic Scrubber */}
            <div className="flex items-center gap-2.5 w-full select-none">
              <span className="font-mono-num text-[11px] text-[var(--ink-tertiary)] w-10 text-right shrink-0">
                {formatTime(progress)}
              </span>

              <div
                ref={desktopScrubberRef}
                role="slider"
                tabIndex={canControl && videoId ? 0 : -1}
                aria-label="Seek timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(progress)}
                onKeyDown={(e) => {
                  if (!canControl || !duration) return;
                  if (e.key === 'ArrowRight') onSeekCommit(Math.min(duration, progress + 5));
                  if (e.key === 'ArrowLeft') onSeekCommit(Math.max(0, progress - 5));
                }}
                {...desktopSeekHandlers}
                className={`relative flex-1 h-5 flex items-center group touch-none ${
                  canControl && videoId ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {hoverTime !== null && duration > 0 && (
                  <div
                    className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-full glass-popover font-mono-num text-[10px] text-white pointer-events-none"
                    style={{ left: `${Math.min(96, Math.max(4, hoverPercent))}%` }}
                  >
                    {formatTime(hoverTime)}
                  </div>
                )}

                <div
                  className={`w-full rounded-full bg-white/12 overflow-hidden relative transition-all duration-150 ${
                    isDraggingSeek ? 'h-[7px]' : 'h-[4px] group-hover:h-[6px]'
                  }`}
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-white/20 transition-all duration-300"
                    style={{ width: `${bufferedPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{
                      width: `${progressPct}%`,
                      background:
                        'linear-gradient(90deg, color-mix(in srgb, var(--ambient-primary) 88%, #ffffff) 0%, #ffffff 100%)',
                    }}
                  />
                </div>

                {videoId && canControl && (
                  <div
                    className={`absolute w-3.5 h-3.5 rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.65)] -translate-x-1/2 transition-all duration-150 pointer-events-none ${
                      isDraggingSeek
                        ? 'opacity-100 scale-115'
                        : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                    }`}
                    style={{ left: `${progressPct}%` }}
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowRemaining((v) => !v)}
                className="font-mono-num text-[11px] text-[var(--ink-tertiary)] hover:text-white/85 w-11 text-left shrink-0 cursor-pointer transition-colors"
                title="Toggle remaining / total duration"
              >
                {showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}
              </button>
            </div>
          </div>

          {/* Right: Reactions, Lyrics, Custom Liquid-Glass Volume, Panel Toggle */}
          <div className="flex items-center justify-end gap-1.5">
            <ReactionButton
              isOpen={reactionOpen}
              setIsOpen={setReactionOpen}
              sendReaction={sendReaction}
              popoverRef={popoverRef}
            />

            <button
              type="button"
              onClick={onToggleLyrics}
              className={`tactile-icon relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                showLyrics
                  ? 'bg-white/14 text-white ring-1 ring-white/20'
                  : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
              }`}
              title="Toggle stage lyrics (L)"
              aria-label="Toggle stage lyrics"
              aria-pressed={showLyrics}
            >
              <Mic2 className="w-[17px] h-[17px]" />
            </button>

            {/* Custom Pointer-Draggable Liquid-Glass Volume Slider */}
            <div className="flex items-center gap-1.5 ml-1">
              <button
                type="button"
                onClick={onToggleMute}
                className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {renderVolumeIcon()}
              </button>

              <div
                ref={volumeRailRef}
                role="slider"
                tabIndex={0}
                aria-label="Volume"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={effectiveVolume}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onVolumeChange(volume + 5);
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onVolumeChange(volume - 5);
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDraggingVolume(true);
                  updateVolumeFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (isDraggingVolume) updateVolumeFromClientX(e.clientX);
                }}
                onPointerUp={() => setIsDraggingVolume(false)}
                onPointerCancel={() => setIsDraggingVolume(false)}
                className="relative w-20 lg:w-24 h-6 flex items-center group cursor-pointer touch-none"
              >
                <div
                  className={`w-full rounded-full bg-white/14 overflow-hidden transition-all duration-150 ${
                    isDraggingVolume ? 'h-[6px]' : 'h-[4px] group-hover:h-[5px]'
                  }`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${effectiveVolume}%`,
                      background:
                        'linear-gradient(90deg, color-mix(in srgb, var(--ambient-primary) 75%, #ffffff) 0%, #ffffff 100%)',
                    }}
                  />
                </div>
                <div
                  className={`absolute w-3 h-3 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.6)] -translate-x-1/2 pointer-events-none transition-transform duration-150 ${
                    isDraggingVolume ? 'scale-115 opacity-100' : 'opacity-0 group-hover:opacity-100 scale-95'
                  }`}
                  style={{ left: `${effectiveVolume}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSidebar}
              className={`relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ml-0.5 ${
                isSidebarOpen
                  ? 'bg-white/14 text-white ring-1 ring-white/20'
                  : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
              }`}
              title={isSidebarOpen ? 'Hide side panel' : 'Open Queue, Requests & Room panel'}
              aria-label="Toggle Queue panel"
            >
              <PanelRight className="w-[17px] h-[17px]" />
              {suggestionCount > 0 && !isSidebarOpen && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#11131d]"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 85%, #ffffff)',
                  }}
                />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================
          MOBILE FULL-SCREEN PLAYER CONTROLS + FLOATING GLASS BOTTOM DOCK
          ================================================================ */}
      <div className="flex md:hidden flex-col px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1 max-w-[400px] mx-auto w-full">
        {/* Full-Width Mobile Scrubber */}
        <div className="w-full select-none">
          <div
            ref={mobileScrubberRef}
            role="slider"
            aria-label="Seek timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(progress)}
            {...mobileSeekHandlers}
            className="relative w-full h-7 flex items-center touch-none cursor-pointer"
          >
            <div className="w-full h-[5px] rounded-full bg-white/14 overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-white/22"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${progressPct}%`,
                  background:
                    'linear-gradient(90deg, color-mix(in srgb, var(--ambient-primary) 85%, #ffffff) 0%, #ffffff 100%)',
                }}
              />
            </div>
            {videoId && canControl && (
              <div
                className={`absolute w-3.5 h-3.5 rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.6)] -translate-x-1/2 pointer-events-none transition-transform ${
                  isDraggingSeek ? 'scale-125' : 'scale-100'
                }`}
                style={{ left: `${progressPct}%` }}
              />
            )}
          </div>

          <div className="flex items-center justify-between -mt-0.5">
            <span className="font-mono-num text-[11px] text-[var(--ink-tertiary)]">
              {formatTime(progress)}
            </span>
            <button
              type="button"
              onClick={() => setShowRemaining((v) => !v)}
              className="font-mono-num text-[11px] text-[var(--ink-tertiary)] cursor-pointer"
            >
              {showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}
            </button>
          </div>
        </div>

        {/* Mobile Transport Cluster */}
        <div className="flex items-center justify-between mt-3 px-1">
          <button
            type="button"
            onClick={onToggleShuffle}
            disabled={!canControl}
            className={`tactile-icon relative w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 ${
              isShuffle ? 'text-white' : 'text-white/55'
            }`}
            aria-label="Shuffle queue"
          >
            <Shuffle className="w-[18px] h-[18px]" />
            {isShuffle && (
              <span
                className="absolute bottom-1 w-1 h-1 rounded-full"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={onPlayPrevious}
            disabled={!canControl || !canGoPrevious}
            className="tactile-icon w-11 h-11 rounded-full flex items-center justify-center text-white/90 disabled:opacity-25"
            aria-label="Previous track"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!videoId || !canControl}
            className="glass-play-ring w-16 h-16 rounded-full text-white flex items-center justify-center disabled:opacity-35"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isBuffering ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={onPlayNext}
            disabled={!canControl || !canGoNext}
            className="tactile-icon w-11 h-11 rounded-full flex items-center justify-center text-white/90 disabled:opacity-25"
            aria-label="Next track"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleLoop}
            disabled={!canControl}
            className={`tactile-icon relative w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 ${
              loopMode !== 'off' ? 'text-white' : 'text-white/55'
            }`}
            aria-label="Cycle repeat mode"
          >
            {loopMode === 'track' ? (
              <Repeat1 className="w-[19px] h-[19px]" />
            ) : (
              <Repeat className="w-[18px] h-[18px]" />
            )}
            {loopMode !== 'off' && (
              <span
                className="absolute bottom-1 w-1 h-1 rounded-full"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                }}
              />
            )}
          </button>
        </div>

        {/* Floating Liquid-Glass Mobile Bottom Dock Pill */}
        <div className="glass-dock rounded-full px-3.5 py-2 mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onForceResync}
            className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Tap to resync audio"
          >
            <span className="flex items-end gap-[2px] h-3" aria-hidden="true">
              <span
                className={`w-[2px] h-full rounded-full eq-bar ${!isPlaying ? 'eq-paused' : ''}`}
                style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)' }}
              />
              <span
                className={`w-[2px] h-full rounded-full eq-bar eq-bar-2 ${!isPlaying ? 'eq-paused' : ''}`}
                style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)' }}
              />
              <span
                className={`w-[2px] h-full rounded-full eq-bar eq-bar-3 ${!isPlaying ? 'eq-paused' : ''}`}
                style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)' }}
              />
            </span>
            <span className="font-mono-num text-[11px] font-medium text-white/80">
              {mobileSyncText}
            </span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onMobileOpenSheet('search')}
              className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10"
              aria-label={canControl ? 'Search or import track' : 'Suggest a song or playlist'}
              title={canControl ? 'Search or import' : 'Suggest a song or playlist'}
            >
              <Search className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={onToggleLyrics}
              className={`tactile-icon w-9 h-9 rounded-full flex items-center justify-center ${
                showLyrics ? 'bg-white/15 text-white' : 'text-white/75 hover:text-white'
              }`}
              aria-label="Toggle lyrics"
            >
              <Mic2 className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('people')}
              className="tactile-icon h-9 px-2.5 rounded-full flex items-center gap-1 text-white/75 hover:text-white hover:bg-white/10"
              aria-label="Open listeners list"
            >
              <Users className="w-[16px] h-[16px]" />
              <span className="font-mono-num text-[11px]">{listenerCount}</span>
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('queue')}
              className="relative tactile-icon h-9 px-2.5 rounded-full flex items-center gap-1 text-white/85 hover:text-white hover:bg-white/10"
              aria-label="Open queue and requests"
            >
              <ListMusic className="w-[17px] h-[17px]" />
              {(queueCount > 0 || suggestionCount > 0) && (
                <span className="font-mono-num text-[11px] text-white/85">
                  {queueCount + suggestionCount}
                </span>
              )}
              {suggestionCount > 0 && (
                <span
                  className="absolute top-1.5 right-1 w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 85%, #ffffff)',
                  }}
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default PlaybackBar;
