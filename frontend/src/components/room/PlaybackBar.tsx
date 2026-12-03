import React, { useRef, useState } from 'react';
import {
  Disc3,
  Gamepad2,
  ListMusic,
  Loader2,
  MessageCircle,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
  queueCount: number;
  suggestionCount: number;
  unreadChatCount: number;
  hasActiveGame?: boolean;
  isMysteryAudioActive?: boolean;
  mysteryAudioPlaying?: boolean;
  mysteryTitle?: string;
  mysteryRoundLabel?: string;
  clockStats: ClockStats;
  canGoPrevious: boolean;
  canGoNext: boolean;
  isUserSeekingRef: React.MutableRefObject<boolean>;
  onProgressPreview: (sec: number) => void;
  onSeekCommit: (sec: number) => void;
  onTogglePlay: () => void;
  onPlayPrevious: () => void;
  onPlayNext: () => void;
  onCycleLoop: () => void;
  onToggleShuffle: () => void;
  onToggleLyrics: () => void;
  onOpenChat: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onForceResync: () => void;
  onMobileOpenSheet: (mode: 'search' | 'queue' | 'chat' | 'people' | 'games') => void;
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

const WAVE_BARS = [
  { h: 6, delay: '0ms', dur: '0.92s' },
  { h: 10, delay: '110ms', dur: '0.78s' },
  { h: 15, delay: '220ms', dur: '0.86s' },
  { h: 19, delay: '60ms', dur: '0.72s' },
  { h: 22, delay: '180ms', dur: '0.82s' },
  { h: 17, delay: '300ms', dur: '0.76s' },
  { h: 13, delay: '140ms', dur: '0.9s' },
  { h: 9, delay: '260ms', dur: '0.84s' },
  { h: 5, delay: '80ms', dur: '0.96s' },
];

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
  queueCount,
  suggestionCount,
  unreadChatCount,
  hasActiveGame = false,
  isMysteryAudioActive = false,
  mysteryAudioPlaying = false,
  mysteryTitle = 'Mystery Track Playing',
  mysteryRoundLabel = '',
  clockStats,
  canGoPrevious,
  canGoNext,
  isUserSeekingRef,
  onProgressPreview,
  onSeekCommit,
  onTogglePlay,
  onPlayPrevious,
  onPlayNext,
  onCycleLoop,
  onToggleShuffle,
  onToggleLyrics,
  onOpenChat,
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
  const [showRemaining, setShowRemaining] = useState(false);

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
    if (effectiveVolume === 0) return <VolumeX className="w-[17px] h-[17px] text-[#F5F7FA]/45" />;
    if (effectiveVolume < 45) return <Volume1 className="w-[17px] h-[17px]" />;
    return <Volume2 className="w-[17px] h-[17px]" />;
  };

  const mobileSyncText = !clockStats.connected
    ? 'Offline'
    : isBuffering
    ? 'Buffering'
    : clockStats.rttMs !== null
    ? `${clockStats.rttMs}ms`
    : 'Synced';

  const renderWaveform = (compact = false, playingOverride?: boolean) => {
    const activeWave = playingOverride !== undefined ? playingOverride : isPlaying;
    return (
      <div
        className="flex items-center gap-[2.5px] shrink-0"
        style={{ height: compact ? 18 : 22 }}
        aria-hidden="true"
      >
        {WAVE_BARS.map((bar, idx) => (
          <span
            key={idx}
            className={`w-[2px] rounded-full wave-bar ${!activeWave ? 'wave-bar-paused' : ''}`}
            style={{
              height: `${compact ? Math.round(bar.h * 0.78) : bar.h}px`,
              animationDelay: bar.delay,
              animationDuration: bar.dur,
              backgroundColor:
                idx >= 3 && idx <= 5
                  ? 'rgba(245, 247, 250, 0.84)'
                  : 'rgba(245, 247, 250, 0.34)',
            }}
          />
        ))}
      </div>
    );
  };

  return (
    <footer className="relative z-20 w-full shrink-0">
      {/* ================================================================
          DESKTOP: FLOATING DARK SATIN FROSTED PLAYBACK DOCK
          ================================================================ */}
      <div className="hidden md:flex flex-col items-center px-3 pb-1 pt-1.5">
        {isMysteryAudioActive ? (
          <div className="w-full max-w-[820px] frosted-anchor rounded-[26px] px-5 py-3 flex items-center justify-between gap-4">
            {/* Left: Volume slider so listeners can adjust clip loudness freely */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleMute}
                className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.07] cursor-pointer"
                title={isMuted ? 'Unmute' : 'Mute'}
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
                className="relative w-24 h-6 flex items-center group cursor-pointer touch-none"
              >
                <div
                  className={`w-full rounded-full bg-white/[0.12] overflow-hidden transition-all duration-150 ${
                    isDraggingVolume ? 'h-[6px]' : 'h-[4px] group-hover:h-[5px]'
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-[#F2F5F8]"
                    style={{ width: `${effectiveVolume}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Center: Masked Mystery Track Equalizer Strip */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/[0.06] ring-1 ring-white/[0.1] flex items-center justify-center shrink-0">
                <Disc3 className="w-4 h-4 text-[#F5F7FA]/70" />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#F5F7FA] truncate leading-snug">
                  {mysteryTitle}
                </p>
                <p className="font-mono-num text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                  {mysteryRoundLabel || 'Room queue paused and stashed'}
                </p>
              </div>
              {renderWaveform(false, mysteryAudioPlaying)}
            </div>

            {/* Right: Chat shortcut */}
            <div className="flex items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenChat}
                className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/62 hover:text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer"
                title="Room chat"
                aria-label="Open room chat"
              >
                <MessageCircle className="w-[17px] h-[17px]" />
                {unreadChatCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full font-mono-num text-[9px] font-semibold bg-white/[0.18] border border-white/[0.2] text-[#F5F7FA] flex items-center justify-center ring-2 ring-[#151B22]">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        ) : (
        <div className="w-full max-w-[820px] frosted-anchor rounded-[26px] px-5 pt-3 pb-3 flex flex-col gap-3 relative">
          {/* Interactive Top-Edge Progress Scrubber */}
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
            className={`absolute top-0 -translate-y-1/2 left-7 right-7 h-5 flex items-center group touch-none z-20 ${
              canControl && videoId ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            {hoverTime !== null && duration > 0 && (
              <div
                className="absolute -top-6 -translate-x-1/2 px-2.5 py-0.5 rounded-full glass-popover font-mono-num text-[10px] font-medium text-[#F5F7FA] pointer-events-none"
                style={{ left: `${Math.min(96, Math.max(4, hoverPercent))}%` }}
              >
                {formatTime(hoverTime)}
              </div>
            )}

            <div
              className={`w-full rounded-full bg-white/[0.11] overflow-hidden relative transition-all duration-150 ${
                isDraggingSeek ? 'h-[4.5px]' : 'h-[2.5px] group-hover:h-[4px]'
              }`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-white/[0.2] transition-all duration-300"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${progressPct}%`,
                  background: 'linear-gradient(90deg, rgba(242,245,248,0.65) 0%, #F2F5F8 100%)',
                }}
              />
            </div>

            {videoId && canControl && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#F2F5F8] ring-2 ring-[#0B0E12] shadow-sm transition-all duration-150 pointer-events-none ${
                  isDraggingSeek
                    ? 'opacity-100 scale-120'
                    : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                }`}
                style={{ left: `${progressPct}%` }}
              />
            )}
          </div>

          {/* Upper Strip: Track Identity + Waveform + Tabular Timestamps */}
          <div className="flex items-center gap-3 pb-2.5 border-b border-white/[0.045]">
            <button
              type="button"
              onClick={currentTrack ? onToggleLyrics : undefined}
              disabled={!currentTrack}
              className="relative w-9 h-9 rounded-[10px] overflow-hidden bg-white/[0.06] ring-1 ring-white/[0.08] shrink-0 group cursor-pointer disabled:cursor-default"
              title={currentTrack ? (showLyrics ? 'Return to 3D Deck' : 'Open Cinema Lyrics') : undefined}
            >
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={currentTrack?.title || 'Album art'}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Disc3 className="w-4 h-4 text-[#F5F7FA]/35" />
                </div>
              )}
            </button>

            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#F5F7FA] truncate leading-snug">
                {currentTrack ? currentTrack.title : 'Nothing playing'}
              </p>
              <p className="text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                {currentTrack ? currentTrack.author : 'Search above or paste a link'}
              </p>
            </div>

            {renderWaveform(false)}

            <button
              type="button"
              onClick={() => setShowRemaining((v) => !v)}
              className="font-mono-num text-[11px] font-medium text-[#F5F7FA] hover:text-white shrink-0 pr-0.5 cursor-pointer transition-colors flex items-center gap-1.5"
              title="Toggle elapsed and remaining time"
            >
              <span>{formatTime(progress)}</span>
              <span className="text-[#F5F7FA]/35">·</span>
              <span className="text-[#F5F7FA]/55">
                {showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}
              </span>
            </button>
          </div>

          {/* Lower Transport Row (Left: Volume | Center: Tactile Transport | Right: Lyrics, Chat) */}
          <div className="w-full grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            {/* Left: Pointer-Draggable Volume Slider */}
            <div className="flex items-center gap-1.5 justify-start">
              <button
                type="button"
                onClick={onToggleMute}
                className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.07] cursor-pointer"
                title={isMuted ? 'Unmute' : 'Mute'}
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
                className="relative w-24 h-6 flex items-center group cursor-pointer touch-none"
              >
                <div
                  className={`w-full rounded-full bg-white/[0.12] overflow-hidden transition-all duration-150 ${
                    isDraggingVolume ? 'h-[6px]' : 'h-[4px] group-hover:h-[5px]'
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-[#F2F5F8]"
                    style={{ width: `${effectiveVolume}%` }}
                  />
                </div>
                <div
                  className={`absolute w-3 h-3 rounded-full bg-[#F2F5F8] ring-2 ring-[#0B0E12] shadow-sm -translate-x-1/2 pointer-events-none transition-transform duration-150 ${
                    isDraggingVolume ? 'scale-115 opacity-100' : 'opacity-0 group-hover:opacity-100 scale-95'
                  }`}
                  style={{ left: `${effectiveVolume}%` }}
                />
              </div>
            </div>

            {/* Center: Monochrome Transport Cluster with Sculpted Play Ring */}
            <div className="flex items-center gap-4 sm:gap-5">
              <button
                type="button"
                onClick={onToggleShuffle}
                disabled={!canControl}
                className={`tactile-icon relative w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 ${
                  isShuffle ? 'text-[#F5F7FA]' : 'text-[#F5F7FA]/45 hover:text-[#F5F7FA]'
                }`}
                title="Shuffle queue"
                aria-label="Shuffle queue"
                aria-pressed={isShuffle}
              >
                <Shuffle className="w-[16px] h-[16px]" />
                {isShuffle && (
                  <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-[#F2F5F8]" />
                )}
              </button>

              <button
                type="button"
                onClick={onPlayPrevious}
                disabled={!canControl || !canGoPrevious}
                className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
                title="Previous track"
                aria-label="Previous track"
              >
                <SkipBack className="w-[18px] h-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!videoId || !canControl}
                className="glass-play-ring w-11 h-11 rounded-full flex items-center justify-center cursor-pointer disabled:cursor-default"
                title={isPlaying ? 'Pause' : 'Play'}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isBuffering ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onPlayNext}
                disabled={!canControl || !canGoNext}
                className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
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
                  loopMode !== 'off' ? 'text-[#F5F7FA]' : 'text-[#F5F7FA]/45 hover:text-[#F5F7FA]'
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
                  <Repeat1 className="w-[17px] h-[17px]" />
                ) : (
                  <Repeat className="w-[16px] h-[16px]" />
                )}
                {loopMode !== 'off' && (
                  <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-[#F2F5F8]" />
                )}
              </button>
            </div>

            {/* Right: Cinema Lyrics & Live Room Chat */}
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onToggleLyrics}
                className={`tactile-icon relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  showLyrics
                    ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                    : 'text-[#F5F7FA]/62 hover:text-[#F5F7FA] hover:bg-white/[0.08]'
                }`}
                title="Cinema lyrics"
                aria-label="Toggle cinema lyrics"
                aria-pressed={showLyrics}
              >
                <Mic2 className="w-[17px] h-[17px]" />
              </button>

              <button
                type="button"
                onClick={onOpenChat}
                className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/62 hover:text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer"
                title="Room chat"
                aria-label="Open room chat"
              >
                <MessageCircle className="w-[17px] h-[17px]" />
                {unreadChatCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full font-mono-num text-[9px] font-semibold bg-white/[0.18] border border-white/[0.2] text-[#F5F7FA] flex items-center justify-center ring-2 ring-[#151B22]">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* ================================================================
          MOBILE: FLOATING DARK FROSTED CAPSULE + TRANSPORT + QUICK DOCK
          ================================================================ */}
      <div className="flex md:hidden flex-col px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-1 max-w-[420px] mx-auto w-full gap-3">
        {isMysteryAudioActive ? (
          <div className="glass-capsule rounded-full px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/[0.06] ring-1 ring-white/[0.1] flex items-center justify-center shrink-0">
                <Disc3 className="w-4 h-4 text-[#F5F7FA]/75" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F5F7FA] truncate leading-tight">
                  {mysteryTitle}
                </p>
                <p className="font-mono-num text-[10.5px] text-[#F5F7FA]/55 truncate mt-0.5">
                  {mysteryRoundLabel || 'Queue stashed'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {renderWaveform(true, mysteryAudioPlaying)}
              <button
                type="button"
                onClick={onToggleMute}
                className="tactile-icon w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/70"
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {renderVolumeIcon()}
              </button>
            </div>
          </div>
        ) : (
          <>
        {/* Mobile Frosted Track Capsule */}
        <div className="glass-capsule rounded-full px-3 py-2 flex items-center gap-2.5 relative">
          {/* Interactive Top-Edge Progress Beam */}
          <div
            ref={mobileScrubberRef}
            role="slider"
            aria-label="Seek timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(progress)}
            {...mobileSeekHandlers}
            className="absolute top-0 -translate-y-1/2 left-6 right-6 h-6 flex items-center touch-none cursor-pointer z-20"
          >
            <div
              className={`w-full rounded-full bg-white/[0.12] overflow-hidden relative transition-all duration-150 ${
                isDraggingSeek ? 'h-[4px]' : 'h-[2.5px]'
              }`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-white/[0.2]"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-[#F2F5F8]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {videoId && canControl && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[#F2F5F8] ring-2 ring-[#0B0E12] shadow-sm pointer-events-none transition-all duration-150 ${
                  isDraggingSeek ? 'w-3 h-3 opacity-100' : 'w-2 h-2 opacity-90'
                }`}
                style={{ left: `${progressPct}%` }}
              />
            )}
          </div>

          <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/[0.06] ring-1 ring-white/[0.08] shrink-0">
            {thumbnailUrl ? (
              <img
                src={thumbnailUrl}
                alt={currentTrack?.title || 'Album art'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Disc3 className="w-4 h-4 text-[#F5F7FA]/35" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#F5F7FA] truncate leading-tight">
              {currentTrack ? currentTrack.title : 'Nothing playing'}
            </p>
            <p className="text-[10.5px] text-[#F5F7FA]/55 truncate mt-0.5">
              {currentTrack ? currentTrack.author : 'Tap search to start'}
            </p>
          </div>

          {renderWaveform(true)}

          <button
            type="button"
            onClick={() => setShowRemaining((v) => !v)}
            className="font-mono-num text-[10px] font-medium text-[#F5F7FA]/55 shrink-0 pr-1 cursor-pointer flex items-center gap-1"
          >
            <span className="text-[#F5F7FA]">{formatTime(progress)}</span>
            <span className="text-[#F5F7FA]/35">·</span>
            <span>{showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}</span>
          </button>
        </div>

        {/* Mobile Tactile Transport Cluster */}
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={onToggleShuffle}
            disabled={!canControl}
            className={`tactile-icon relative w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 ${
              isShuffle ? 'text-[#F5F7FA]' : 'text-[#F5F7FA]/50'
            }`}
            aria-label="Shuffle queue"
          >
            <Shuffle className="w-[18px] h-[18px]" />
            {isShuffle && (
              <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#F2F5F8]" />
            )}
          </button>

          <button
            type="button"
            onClick={onPlayPrevious}
            disabled={!canControl || !canGoPrevious}
            className="tactile-icon w-11 h-11 rounded-full flex items-center justify-center text-[#F5F7FA] disabled:opacity-25"
            aria-label="Previous track"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!videoId || !canControl}
            className="glass-play-ring w-14 h-14 rounded-full flex items-center justify-center disabled:cursor-default"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isBuffering ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onPlayNext}
            disabled={!canControl || !canGoNext}
            className="tactile-icon w-11 h-11 rounded-full flex items-center justify-center text-[#F5F7FA] disabled:opacity-25"
            aria-label="Next track"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleLoop}
            disabled={!canControl}
            className={`tactile-icon relative w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 ${
              loopMode !== 'off' ? 'text-[#F5F7FA]' : 'text-[#F5F7FA]/50'
            }`}
            aria-label="Cycle repeat mode"
          >
            {loopMode === 'track' ? (
              <Repeat1 className="w-[19px] h-[19px]" />
            ) : (
              <Repeat className="w-[18px] h-[18px]" />
            )}
            {loopMode !== 'off' && (
              <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#F2F5F8]" />
            )}
          </button>
        </div>
          </>
        )}

        {/* Floating Dark Frosted Mobile Bottom Quick Dock */}
        <div className="glass-dock rounded-full px-3 py-1.5 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onForceResync}
            className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Tap to resync audio"
          >
            <span className="flex items-end gap-[2px] h-2.5" aria-hidden="true">
              <span
                className={`w-[2px] h-full rounded-full bg-[#F2F5F8] eq-bar ${
                  !(isMysteryAudioActive ? mysteryAudioPlaying : isPlaying) ? 'eq-paused' : ''
                }`}
              />
              <span
                className={`w-[2px] h-full rounded-full bg-[#F2F5F8] eq-bar eq-bar-2 ${
                  !(isMysteryAudioActive ? mysteryAudioPlaying : isPlaying) ? 'eq-paused' : ''
                }`}
              />
              <span
                className={`w-[2px] h-full rounded-full bg-[#F2F5F8] eq-bar eq-bar-3 ${
                  !(isMysteryAudioActive ? mysteryAudioPlaying : isPlaying) ? 'eq-paused' : ''
                }`}
              />
            </span>
            <span className="font-mono-num text-[10.5px] font-medium text-[#F5F7FA]/70">
              {mobileSyncText}
            </span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onMobileOpenSheet('search')}
              className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.08]"
              aria-label={canControl ? 'Search or import track' : 'Suggest a song or playlist'}
            >
              <Search className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('chat')}
              className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.08]"
              aria-label="Open room chat"
            >
              <MessageCircle className="w-[17px] h-[17px]" />
              {unreadChatCount > 0 && (
                <span className="absolute top-1.5 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full font-mono-num text-[8.5px] font-semibold bg-white/[0.18] border border-white/[0.2] text-[#F5F7FA] flex items-center justify-center">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('games')}
              className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.08]"
              aria-label="Open room games"
            >
              <Gamepad2 className="w-[17px] h-[17px]" />
              {hasActiveGame && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleLyrics}
              className={`tactile-icon w-9 h-9 rounded-full flex items-center justify-center ${
                showLyrics
                  ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                  : 'text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.08]'
              }`}
              aria-label="Toggle cinema lyrics"
            >
              <Mic2 className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('queue')}
              className="relative tactile-icon h-9 px-2.5 rounded-full flex items-center gap-1 text-[#F5F7FA] hover:bg-white/[0.08]"
              aria-label="Open queue and requests"
            >
              <ListMusic className="w-[17px] h-[17px]" />
              {(queueCount > 0 || suggestionCount > 0) && (
                <span className="font-mono-num text-[11px] font-medium text-[#F5F7FA]">
                  {queueCount + suggestionCount}
                </span>
              )}
              {suggestionCount > 0 && (
                <span className="absolute top-1.5 right-1 w-1.5 h-1.5 rounded-full bg-[#F2F5F8]" />
              )}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default PlaybackBar;
