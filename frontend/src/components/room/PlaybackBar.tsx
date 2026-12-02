import React, { useRef, useState } from 'react';
import {
  Disc3,
  ListMusic,
  Loader2,
  MessageCircle,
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
  isSidebarOpen: boolean;
  queueCount: number;
  suggestionCount: number;
  unreadChatCount: number;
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
  onToggleSidebar: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onForceResync: () => void;
  onMobileOpenSheet: (mode: 'search' | 'queue' | 'chat' | 'people') => void;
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
  isSidebarOpen,
  queueCount,
  suggestionCount,
  unreadChatCount,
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
    if (effectiveVolume === 0) return <VolumeX className="w-[17px] h-[17px] text-white/45" />;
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

  const renderWaveform = (compact = false) => (
    <div
      className="flex items-center gap-[2.5px] shrink-0"
      style={{ height: compact ? 18 : 22 }}
      aria-hidden="true"
    >
      {WAVE_BARS.map((bar, idx) => (
        <span
          key={idx}
          className={`w-[2px] rounded-full wave-bar ${!isPlaying ? 'wave-bar-paused' : ''}`}
          style={{
            height: `${compact ? Math.round(bar.h * 0.78) : bar.h}px`,
            animationDelay: bar.delay,
            animationDuration: bar.dur,
            backgroundColor:
              idx >= 3 && idx <= 5
                ? 'rgba(255, 255, 255, 0.92)'
                : 'color-mix(in srgb, var(--ambient-primary) 52%, rgba(255, 255, 255, 0.56))',
          }}
        />
      ))}
    </div>
  );

  return (
    <footer className="relative z-20 w-full shrink-0">
      {/* ================================================================
          DESKTOP: FLOATING TOP-BEAM GLASS CAPSULE + SCULPTED TRANSPORT
          ================================================================ */}
      <div className="hidden md:flex flex-col items-center px-3 pb-0.5 pt-1.5 gap-2.5">
        {/* Top-Beam Obsidian Capsule Scrubber */}
        <div className="w-full max-w-[560px] relative">
          <div className="glass-capsule rounded-full px-3.5 py-2 flex items-center gap-3 relative">
            {/* Interactive Top-Edge Luminous Progress Beam (flush on top border) */}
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
              className={`absolute top-0 -translate-y-1/2 left-6 right-6 h-5 flex items-center group touch-none z-20 ${
                canControl && videoId ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              {hoverTime !== null && duration > 0 && (
                <div
                  className="absolute -top-6 -translate-x-1/2 px-2 py-0.5 rounded-full glass-popover font-mono-num text-[10px] text-white pointer-events-none"
                  style={{ left: `${Math.min(96, Math.max(4, hoverPercent))}%` }}
                >
                  {formatTime(hoverTime)}
                </div>
              )}

              <div
                className={`w-full rounded-full bg-white/10 overflow-hidden relative transition-all duration-150 ${
                  isDraggingSeek ? 'h-[4.5px]' : 'h-[2px] group-hover:h-[4px]'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/18 transition-all duration-300"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    background:
                      'linear-gradient(90deg, color-mix(in srgb, var(--ambient-primary) 70%, #ffffff) 0%, #ffffff 100%)',
                    boxShadow:
                      '0 0 12px color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                  }}
                />
              </div>

              {videoId && canControl && (
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)] transition-all duration-150 pointer-events-none ${
                    isDraggingSeek
                      ? 'opacity-100 scale-125'
                      : 'opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                  }`}
                  style={{ left: `${progressPct}%` }}
                />
              )}
            </div>

            {/* Capsule Left: Mini Cover + Track Identity */}
            <button
              type="button"
              onClick={currentTrack ? onToggleLyrics : undefined}
              disabled={!currentTrack}
              className="relative w-9 h-9 rounded-xl overflow-hidden bg-white/[0.06] ring-1 ring-white/12 shrink-0 group cursor-pointer disabled:cursor-default"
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
                  <Disc3 className="w-4 h-4 text-white/25" />
                </div>
              )}
            </button>

            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#f5f6fa] truncate leading-snug">
                {currentTrack ? currentTrack.title : 'Nothing playing'}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                {currentTrack ? currentTrack.author : 'Search above or paste a link'}
              </p>
            </div>

            {/* Capsule Right: Symmetrical Live Waveform + Tabular Time */}
            {renderWaveform(false)}

            <button
              type="button"
              onClick={() => setShowRemaining((v) => !v)}
              className="font-mono-num text-[11px] text-white/75 hover:text-white shrink-0 pr-1.5 cursor-pointer transition-colors"
              title="Toggle elapsed / remaining time"
            >
              {formatTime(progress)}{' '}
              <span className="text-white/35">/</span>{' '}
              <span className="text-white/55">
                {showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Transport Row (Left: Volume | Center: Sculpted Play Ring & Transport | Right: Lyrics, Chat, Panel) */}
        <div className="w-full max-w-[920px] grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Left: Pointer-Draggable Liquid-Glass Volume Slider */}
          <div className="flex items-center gap-1.5 justify-start">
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
              className="relative w-24 h-6 flex items-center group cursor-pointer touch-none"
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

          {/* Center: Sculpted Transport Cluster (matching reference focus) */}
          <div className="flex items-center gap-5 sm:gap-6">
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
              <Shuffle className="w-[16px] h-[16px]" />
              {isShuffle && (
                <span
                  className="absolute bottom-0.5 w-1 h-1 rounded-full"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)',
                  }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={onPlayPrevious}
              disabled={!canControl || !canGoPrevious}
              className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
              title="Previous track"
              aria-label="Previous track"
            >
              <SkipBack className="w-[19px] h-[19px] fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!videoId || !canControl}
              className="glass-play-ring w-12 h-12 rounded-full text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default"
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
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
              className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-25 disabled:hover:bg-transparent"
              title="Next track"
              aria-label="Next track"
            >
              <SkipForward className="w-[19px] h-[19px] fill-current" />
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
                <Repeat1 className="w-[17px] h-[17px]" />
              ) : (
                <Repeat className="w-[16px] h-[16px]" />
              )}
              {loopMode !== 'off' && (
                <span
                  className="absolute bottom-0.5 w-1 h-1 rounded-full"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)',
                  }}
                />
              )}
            </button>
          </div>

          {/* Right: Cinema Lyrics, Live Room Chat, Side Panel */}
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onToggleLyrics}
              className={`tactile-icon relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                showLyrics
                  ? 'bg-white/14 text-white ring-1 ring-white/20'
                  : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
              }`}
              title="Cinema lyrics (L)"
              aria-label="Toggle cinema lyrics"
              aria-pressed={showLyrics}
            >
              <Mic2 className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={onOpenChat}
              className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              title="Room chat (C)"
              aria-label="Open room chat"
            >
              <MessageCircle className="w-[17px] h-[17px]" />
              {unreadChatCount > 0 && (
                <span
                  className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full font-mono-num text-[9px] font-semibold text-white flex items-center justify-center ring-2 ring-[#090a10]"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 82%, #ffffff)',
                  }}
                >
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleSidebar}
              className={`relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                isSidebarOpen
                  ? 'bg-white/14 text-white ring-1 ring-white/20'
                  : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
              }`}
              title={isSidebarOpen ? 'Hide side panel' : 'Open Queue, Chat & Room panel'}
              aria-label="Toggle side panel"
            >
              <PanelRight className="w-[17px] h-[17px]" />
              {suggestionCount > 0 && !isSidebarOpen && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#0b0c12]"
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
          MOBILE: FLOATING TOP-BEAM CAPSULE + SCULPTED TRANSPORT + QUICK STRIP
          ================================================================ */}
      <div className="flex md:hidden flex-col px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-1 max-w-[420px] mx-auto w-full gap-3">
        {/* Mobile Top-Beam Obsidian Glass Capsule */}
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
              className={`w-full rounded-full bg-white/12 overflow-hidden relative transition-all duration-150 ${
                isDraggingSeek ? 'h-[4px]' : 'h-[2px]'
              }`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-white/20"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${progressPct}%`,
                  background:
                    'linear-gradient(90deg, color-mix(in srgb, var(--ambient-primary) 75%, #ffffff) 0%, #ffffff 100%)',
                  boxShadow:
                    '0 0 10px color-mix(in srgb, var(--ambient-primary) 75%, #ffffff)',
                }}
              />
            </div>
            {videoId && canControl && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] pointer-events-none transition-all duration-150 ${
                  isDraggingSeek ? 'w-3 h-3 opacity-100' : 'w-1.5 h-1.5 opacity-85'
                }`}
                style={{ left: `${progressPct}%` }}
              />
            )}
          </div>

          <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/[0.06] ring-1 ring-white/12 shrink-0">
            {thumbnailUrl ? (
              <img
                src={thumbnailUrl}
                alt={currentTrack?.title || 'Album art'}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Disc3 className="w-4 h-4 text-white/30" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#f5f6fa] truncate leading-tight">
              {currentTrack ? currentTrack.title : 'Nothing playing'}
            </p>
            <p className="text-[10.5px] text-[var(--ink-secondary)] truncate mt-0.5">
              {currentTrack ? currentTrack.author : 'Tap search to start'}
            </p>
          </div>

          {renderWaveform(true)}

          <button
            type="button"
            onClick={() => setShowRemaining((v) => !v)}
            className="font-mono-num text-[10px] text-white/75 shrink-0 pr-1 cursor-pointer"
          >
            {formatTime(progress)}/{showRemaining && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration)}
          </button>
        </div>

        {/* Mobile Sculpted Transport Cluster (matches reference hero play ring) */}
        <div className="flex items-center justify-between px-2">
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
                  backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)',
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
            className="glass-play-ring w-15 h-15 rounded-full text-white flex items-center justify-center disabled:opacity-35"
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
                  backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)',
                }}
              />
            )}
          </button>
        </div>

        {/* Floating Liquid-Glass Mobile Bottom Quick Dock */}
        <div className="glass-dock rounded-full px-3 py-1.5 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onForceResync}
            className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Tap to resync audio"
          >
            <span className="flex items-end gap-[2px] h-2.5" aria-hidden="true">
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
            <span className="font-mono-num text-[10.5px] font-medium text-white/80">
              {mobileSyncText}
            </span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onMobileOpenSheet('search')}
              className="tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10"
              aria-label={canControl ? 'Search or import track' : 'Suggest a song or playlist'}
            >
              <Search className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => onMobileOpenSheet('chat')}
              className="relative tactile-icon w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10"
              aria-label="Open room chat"
            >
              <MessageCircle className="w-[17px] h-[17px]" />
              {unreadChatCount > 0 && (
                <span
                  className="absolute top-1.5 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full font-mono-num text-[8.5px] font-semibold text-white flex items-center justify-center"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 85%, #ffffff)',
                  }}
                >
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleLyrics}
              className={`tactile-icon w-9 h-9 rounded-full flex items-center justify-center ${
                showLyrics ? 'bg-white/15 text-white' : 'text-white/75 hover:text-white'
              }`}
              aria-label="Toggle cinema lyrics"
            >
              <Mic2 className="w-[17px] h-[17px]" />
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
