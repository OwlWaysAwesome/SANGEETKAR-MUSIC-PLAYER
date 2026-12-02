import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Disc3,
  Link2,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Play,
  Plus,
  RotateCw,
  Send,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import BrandMark from '../BrandMark';
import LyricsPanel from '../LyricsPanel';
import { ReactionButton, ReactionOverlay, type FloatingReaction } from '../FloatingReactions';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { RoomUser, Track, TrackSuggestion } from '../../types/room';

type DeckMode = 'timeline' | 'requests';

interface PlayerStageProps {
  currentTrack: Track | null;
  videoId: string | null;
  thumbnailUrl: string | null;
  onThumbnailError: () => void;
  queue: Track[];
  history: Track[];
  suggestions: TrackSuggestion[];
  voteThreshold: number;
  identity: ActiveIdentity | null;
  isPlaying: boolean;
  isBuffering: boolean;
  autoplayBlocked: boolean;
  roomStatus: 'playing' | 'paused';
  canControl: boolean;
  showLyrics: boolean;
  progress: number;
  duration: number;
  users: RoomUser[];
  reactions: FloatingReaction[];
  reactionOpen: boolean;
  setReactionOpen: (v: boolean) => void;
  sendReaction: (emoji: string) => void;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  onTogglePlay: () => void;
  onPlayTrack: (track: Track) => void;
  onPlayNext: () => void;
  onPlayPrevious: () => void;
  onUnlockAudio: () => void;
  onOpenSearch: () => void;
  onToggleLyrics: () => void;
  onOpenPeople: () => void;
  onCopyInvite: () => void;
  onSeek: (sec: number) => void;
  onVoteSuggestion: (suggestionId: string) => void;
  onApproveSuggestion: (suggestionId: string, playNext?: boolean) => void;
  onRejectSuggestion: (suggestionId: string) => void;
  onParallaxMove?: (nx: number, ny: number) => void;
}

function triggerHaptic(ms = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported environments
  }
}

function getCardThumb(track: Track | null, isCurrent: boolean, currentThumbUrl: string | null): string {
  if (isCurrent && currentThumbUrl) return currentThumbUrl;
  if (!track) return '';
  if (track.thumbnail) return track.thumbnail;
  if (track.videoId) return `https://img.youtube.com/vi/${track.videoId}/hqdefault.jpg`;
  return '';
}

const PlayerStage: React.FC<PlayerStageProps> = ({
  currentTrack,
  videoId,
  thumbnailUrl,
  onThumbnailError,
  queue,
  history,
  suggestions,
  voteThreshold,
  identity,
  isPlaying,
  isBuffering,
  autoplayBlocked,
  roomStatus,
  canControl,
  showLyrics,
  progress,
  duration,
  users,
  reactions,
  reactionOpen,
  setReactionOpen,
  sendReaction,
  popoverRef,
  onTogglePlay,
  onPlayTrack,
  onPlayNext,
  onPlayPrevious,
  onUnlockAudio,
  onOpenSearch,
  onToggleLyrics,
  onOpenPeople,
  onCopyInvite,
  onSeek,
  onVoteSuggestion,
  onApproveSuggestion,
  onRejectSuggestion,
  onParallaxMove,
}) => {
  const [deckMode, setDeckMode] = useState<DeckMode>('timeline');
  const [cardFlipped, setCardFlipped] = useState(false);
  const [vinylMode, setVinylMode] = useState(false);
  const [requestIndex, setRequestIndex] = useState(0);
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);
  const [dragX, setDragX] = useState(0);
  const [isDraggingDeck, setIsDraggingDeck] = useState(false);
  const [rippleKey, setRippleKey] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const deckPlaneRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const wheelLockRef = useRef<number>(0);
  const prevReactionCountRef = useRef<number>(0);

  const showAutoplayOverlay = Boolean(videoId && roomStatus === 'playing' && autoplayBlocked);

  // Clamp requestIndex if suggestions shrink
  const safeRequestIndex =
    suggestions.length > 0 ? Math.min(requestIndex, suggestions.length - 1) : 0;

  // Reset card flip when track disappears
  useEffect(() => {
    if (!currentTrack && !videoId) {
      setCardFlipped(false);
    }
  }, [currentTrack, videoId]);

  // Trigger subtle listener avatar presence ripple whenever a new reaction lands
  useEffect(() => {
    if (reactions.length > prevReactionCountRef.current) {
      setRippleKey((k) => k + 1);
    }
    prevReactionCountRef.current = reactions.length;
  }, [reactions.length]);

  // Smooth desktop pointer parallax on the 3D deck + ambient atmosphere veil
  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || isDraggingDeck) return;
      const el = stageRef.current;
      const plane = deckPlaneRef.current;
      if (!el || !plane) return;
      const rect = el.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2; // -1..1
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2; // -1..1

      const rotY = (nx * 4.2).toFixed(2);
      const rotX = (-ny * 3.4).toFixed(2);
      plane.style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg)`;
      onParallaxMove?.(nx, ny);
    },
    [isDraggingDeck, onParallaxMove]
  );

  const handleStagePointerLeave = useCallback(() => {
    if (deckPlaneRef.current) {
      deckPlaneRef.current.style.transform = 'rotateX(0deg) rotateY(0deg)';
    }
    onParallaxMove?.(0, 0);
  }, [onParallaxMove]);

  // Build Timeline 3D Cover-Flow slots: [-2, -1] history, [0] current, [+1, +2] queue
  const timelineSlots = useMemo(() => {
    const items: Array<{ slot: number; track: Track; role: 'history' | 'current' | 'queue' }> = [];
    const hLen = history.length;
    if (hLen >= 2) items.push({ slot: -2, track: history[hLen - 2], role: 'history' });
    if (hLen >= 1) items.push({ slot: -1, track: history[hLen - 1], role: 'history' });
    if (currentTrack) items.push({ slot: 0, track: currentTrack, role: 'current' });
    if (queue.length >= 1) items.push({ slot: 1, track: queue[0], role: 'queue' });
    if (queue.length >= 2) items.push({ slot: 2, track: queue[1], role: 'queue' });
    return items;
  }, [history, currentTrack, queue]);

  // Build Requests 3D Cover-Flow slots around safeRequestIndex
  const requestSlots = useMemo(() => {
    const items: Array<{ slot: number; suggestion: TrackSuggestion }> = [];
    for (let offset = -2; offset <= 2; offset++) {
      const idx = safeRequestIndex + offset;
      if (idx >= 0 && idx < suggestions.length) {
        items.push({ slot: offset, suggestion: suggestions[idx] });
      }
    }
    return items;
  }, [suggestions, safeRequestIndex]);

  const stepDeck = useCallback(
    (direction: 'next' | 'prev') => {
      if (deckMode === 'requests') {
        if (suggestions.length <= 1) return;
        setRequestIndex((prev) => {
          const clamped = Math.min(prev, suggestions.length - 1);
          const next =
            direction === 'next'
              ? Math.min(suggestions.length - 1, clamped + 1)
              : Math.max(0, clamped - 1);
          if (next !== clamped) triggerHaptic(8);
          return next;
        });
        return;
      }

      if (!canControl) return;
      if (direction === 'next' && queue.length > 0) {
        triggerHaptic(12);
        setCardFlipped(false);
        onPlayNext();
      } else if (direction === 'prev' && history.length > 0) {
        triggerHaptic(12);
        setCardFlipped(false);
        onPlayPrevious();
      }
    },
    [deckMode, suggestions.length, canControl, queue.length, history.length, onPlayNext, onPlayPrevious]
  );

  // Swipe / Drag gesture handlers on the 3D deck
  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardFlipped) return;
    // Do not hijack button clicks
    if ((e.target as HTMLElement)?.closest('button, input, a')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, active: true };
    setIsDraggingDeck(true);
    setDragX(0);
  };

  const handleDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current.active) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dy) > Math.abs(dx) + 28 && Math.abs(dx) < 16) {
      dragStartRef.current.active = false;
      setIsDraggingDeck(false);
      setDragX(0);
      return;
    }
    // Rubber-band clamp
    const clamped = Math.max(-120, Math.min(120, dx * 0.65));
    setDragX(clamped);
  };

  const finishDeckDrag = () => {
    if (!dragStartRef.current.active) return;
    dragStartRef.current.active = false;
    setIsDraggingDeck(false);
    if (dragX <= -48) {
      stepDeck('next');
    } else if (dragX >= 48) {
      stepDeck('prev');
    }
    setDragX(0);
  };

  // Debounced horizontal trackpad / shift-wheel flick navigation
  const handleDeckWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (cardFlipped) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (Math.abs(delta) < 28) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 480) return;
    wheelLockRef.current = now;
    stepDeck(delta > 0 ? 'next' : 'prev');
  };

  /**
   * Computes true CSS 3D Cover-Flow transform for slot offsets -2, -1, 0, +1, +2
   */
  const getSlotStyle = (slot: number, isHovered: boolean, isFlippedCenter: boolean): React.CSSProperties => {
    const abs = Math.abs(slot);
    const sign = slot < 0 ? -1 : 1;

    if (slot === 0) {
      const tx = dragX;
      const ry = dragX * 0.045;
      return {
        transform: `translate3d(${tx}px, 0px, 28px) rotateY(${ry}deg) scale(1)`,
        zIndex: 30,
        opacity: 1,
      };
    }

    const fanSpread = isFlippedCenter ? 14 : 0;
    const basePct = abs === 1 ? 60 + fanSpread : 104 + fanSpread;
    const tx = `calc(${sign * basePct}% + ${dragX * (abs === 1 ? 0.45 : 0.25)}px)`;
    const tz = abs === 1 ? (isHovered ? -58 : -112) : isHovered ? -170 : -224;
    const ry = sign * -(abs === 1 ? (isHovered ? 22 : 33) : isHovered ? 35 : 44);
    const scale = abs === 1 ? (isHovered ? 0.89 : 0.84) : isHovered ? 0.74 : 0.69;
    const yShift = abs === 1 ? (isHovered ? -4 : 6) : 12;

    const baseOpacity = abs === 1 ? (isHovered ? 0.94 : 0.72) : isHovered ? 0.6 : 0.38;
    const opacity = isFlippedCenter ? baseOpacity * 0.45 : baseOpacity;

    return {
      transform: `translate3d(${tx}, ${yShift}px, ${tz}px) rotateY(${ry}deg) scale(${scale})`,
      zIndex: abs === 1 ? 20 : 10,
      opacity,
      filter: isHovered ? 'brightness(1.06)' : abs === 1 ? 'brightness(0.76)' : 'brightness(0.56)',
    };
  };

  const visibleListeners = users.slice(0, 5);
  const extraListeners = Math.max(0, users.length - visibleListeners.length);

  const canStepPrev =
    deckMode === 'requests' ? safeRequestIndex > 0 : canControl && history.length > 0;
  const canStepNext =
    deckMode === 'requests'
      ? safeRequestIndex < suggestions.length - 1
      : canControl && queue.length > 0;

  return (
    <section
      ref={stageRef}
      onPointerMove={handleStagePointerMove}
      onPointerLeave={handleStagePointerLeave}
      className="flex-1 min-h-0 w-full flex flex-col items-center justify-between relative z-10 px-4 sm:px-6 md:px-8 pt-1 pb-1 select-none"
    >
      <ReactionOverlay reactions={reactions} />

      {/* ================================================================
          FULL-STAGE CINEMA LYRICS VIEW (Expanded Karaoke Mode)
          ================================================================ */}
      {showLyrics && (currentTrack || videoId) ? (
        <div className="w-full max-w-3xl flex-1 min-h-0 my-1 flex flex-col glass-panel rounded-[26px] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/[0.08] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {thumbnailUrl && (
                <img
                  src={thumbnailUrl}
                  alt={currentTrack?.title || 'Album art'}
                  className="w-10 h-10 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                />
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#f5f6fa] truncate">
                  {currentTrack?.title}
                </h2>
                <p className="text-xs text-[var(--ink-secondary)] truncate">
                  {currentTrack?.author}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleLyrics}
              className="glass-pill px-3 py-1.5 rounded-full text-xs font-medium text-white/85 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>3D Deck</span>
            </button>
          </div>

          <div className="flex-1 min-h-0">
            <LyricsPanel
              currentTrack={currentTrack}
              progress={progress}
              duration={duration}
              variant="stage"
              canControl={canControl}
              onSeek={onSeek}
            />
          </div>
        </div>
      ) : (
        <>
          {/* ================================================================
              TOP STAGE MICRO-BAR: Timeline / Requests Switcher + Stage Lenses
              ================================================================ */}
          <div className="w-full max-w-2xl flex items-center justify-center gap-2 shrink-0 z-20 pt-0.5">
            {/* Timeline | Requests 3D Deck Mode Switcher */}
            <div className="glass-pill p-0.5 rounded-full flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setDeckMode('timeline');
                  triggerHaptic(6);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                  deckMode === 'timeline'
                    ? 'bg-white/14 text-white shadow-sm'
                    : 'text-[var(--ink-tertiary)] hover:text-white/85'
                }`}
              >
                Timeline
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeckMode('requests');
                  setCardFlipped(false);
                  triggerHaptic(6);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  deckMode === 'requests'
                    ? 'bg-white/14 text-white shadow-sm'
                    : 'text-[var(--ink-tertiary)] hover:text-white/85'
                }`}
              >
                <span>Requests</span>
                {suggestions.length > 0 && (
                  <span
                    className="font-mono-num text-[10px] px-1.5 rounded-full text-white"
                    style={{
                      backgroundColor:
                        'color-mix(in srgb, var(--ambient-primary) 52%, rgba(255,255,255,0.14))',
                    }}
                  >
                    {suggestions.length}
                  </span>
                )}
              </button>
            </div>

            {/* Stage Lens Controls (Card-Flip Lyrics + Peeking Vinyl Lens) */}
            {deckMode === 'timeline' && (currentTrack || videoId) && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCardFlipped((v) => !v);
                    triggerHaptic(8);
                  }}
                  aria-pressed={cardFlipped}
                  className={`glass-pill h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
                    cardFlipped ? 'text-white ring-1 ring-white/25 bg-white/14' : 'text-white/75 hover:text-white'
                  }`}
                  title={cardFlipped ? 'Flip card back to artwork' : 'Flip center card to live lyrics'}
                >
                  {cardFlipped ? (
                    <RotateCw className="w-3 h-3" />
                  ) : (
                    <Mic2 className="w-3 h-3" />
                  )}
                  <span className="hidden sm:inline">{cardFlipped ? 'Cover' : 'Flip Lyrics'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setVinylMode((v) => !v);
                    if (cardFlipped) setCardFlipped(false);
                    triggerHaptic(8);
                  }}
                  aria-pressed={vinylMode}
                  className={`glass-pill h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
                    vinylMode ? 'text-white ring-1 ring-white/25 bg-white/14' : 'text-white/75 hover:text-white'
                  }`}
                  title={vinylMode ? 'Hide vinyl record' : 'Toggle spinning vinyl record'}
                >
                  <Disc3 className={`w-3.5 h-3.5 ${vinylMode && isPlaying ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Vinyl</span>
                </button>
              </div>
            )}
          </div>

          {/* ================================================================
              CENTER 3D SPATIAL COVER-FLOW STAGE
              ================================================================ */}
          <div className="flex-1 min-h-0 w-full flex items-center justify-center relative">
            {/* Soft GPU-composited Breathing Ambient Halo */}
            {(currentTrack || (deckMode === 'requests' && suggestions.length > 0)) && (
              <div
                aria-hidden="true"
                className={`stage-aura pointer-events-none absolute w-[280px] h-[280px] sm:w-[360px] sm:h-[360px] rounded-full ${
                  !isPlaying && deckMode === 'timeline' ? 'stage-aura-paused' : ''
                }`}
              />
            )}

            {/* EMPTY TIMELINE STATE */}
            {deckMode === 'timeline' && !currentTrack && !videoId ? (
              <div className="flex flex-col items-center text-center max-w-md px-4 z-10">
                <div className="spatial-monolith w-44 h-52 sm:w-52 sm:h-60 rounded-[28px] p-4 flex flex-col items-center justify-between mb-6">
                  <div
                    className="w-full aspect-square rounded-[20px] flex items-center justify-center ring-1 ring-white/10"
                    style={{
                      background:
                        'radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ambient-primary) 34%, transparent), rgba(8,9,16,0.8))',
                    }}
                  >
                    <Disc3 className="w-12 h-12 text-white/55" strokeWidth={1.4} />
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-white/45">
                    <BrandMark className="w-3.5 h-3.5 opacity-80" />
                    <span>Sangeetkar</span>
                  </div>
                </div>

                <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#f5f6fa] text-balance">
                  The room is quiet
                </h1>
                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-2 max-w-[310px] leading-relaxed">
                  {canControl
                    ? 'Search any song or paste a Spotify, YouTube, or Apple Music link to light up the 3D stage.'
                    : 'Suggest a song or paste a playlist link — room votes or the host will kick off playback.'}
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="glass-cta px-5 py-2.5 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{canControl ? 'Add first track' : 'Suggest a track'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCopyInvite}
                    className="glass-pill px-4 py-2.5 rounded-full text-sm font-medium text-white/85 flex items-center gap-2 cursor-pointer"
                  >
                    <Link2 className="w-4 h-4 text-[var(--ink-tertiary)]" />
                    <span>Copy invite</span>
                  </button>
                </div>
              </div>
            ) : deckMode === 'requests' && suggestions.length === 0 ? (
              /* EMPTY REQUESTS 3D CARD STATE */
              <div className="flex flex-col items-center text-center max-w-sm px-4 z-10">
                <div className="spatial-monolith w-56 sm:w-64 rounded-[28px] p-6 flex flex-col items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl glass-pill flex items-center justify-center text-white/60">
                    <Send className="w-6 h-6" strokeWidth={1.6} />
                  </div>
                  <h2 className="text-base font-semibold text-[#f5f6fa]">No requests in the deck</h2>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    Anyone can search songs or paste a playlist link. {voteThreshold} votes auto-queue, or the host approves instantly.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="glass-cta mt-1 px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Suggest song or playlist</span>
                  </button>
                </div>
              </div>
            ) : (
              /* ACTIVE 3D SPATIAL COVER-FLOW CAROUSEL (Timeline OR Requests) */
              <div
                onPointerDown={handleDeckPointerDown}
                onPointerMove={handleDeckPointerMove}
                onPointerUp={finishDeckDrag}
                onPointerCancel={finishDeckDrag}
                onWheel={handleDeckWheel}
                className="spatial-stage relative w-full h-full flex items-center justify-center overflow-visible touch-pan-y"
              >
                {/* Left / Right Subtle Desktop Nav Arrows */}
                {canStepPrev && (
                  <button
                    type="button"
                    onClick={() => stepDeck('prev')}
                    className="hidden sm:flex glass-pill w-9 h-9 rounded-full items-center justify-center text-white/75 hover:text-white absolute left-1 lg:left-4 z-40 cursor-pointer"
                    aria-label={deckMode === 'requests' ? 'Previous request' : 'Previous track'}
                    title={deckMode === 'requests' ? 'Previous request' : 'Previous track'}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}

                {canStepNext && (
                  <button
                    type="button"
                    onClick={() => stepDeck('next')}
                    className="hidden sm:flex glass-pill w-9 h-9 rounded-full items-center justify-center text-white/75 hover:text-white absolute right-1 lg:right-4 z-40 cursor-pointer"
                    aria-label={deckMode === 'requests' ? 'Next request' : 'Next track'}
                    title={deckMode === 'requests' ? 'Next request' : 'Next track'}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}

                <div
                  ref={deckPlaneRef}
                  className="spatial-deck-plane relative w-[min(64vw,244px)] sm:w-[264px] lg:w-[276px] xl:w-[288px] h-[min(45dvh,328px)] sm:h-[min(49dvh,372px)] lg:h-[min(52dvh,396px)]"
                >
                  {/* ======================== TIMELINE 3D CARDS ======================== */}
                  {deckMode === 'timeline' &&
                    timelineSlots.map(({ slot, track, role }) => {
                      const isCenter = slot === 0;
                      const isHovered = hoveredSlot === slot;
                      const cardThumb = getCardThumb(track, isCenter, thumbnailUrl);
                      const slotStyle = getSlotStyle(slot, isHovered, cardFlipped);
                      const cardKey = `${role}-${track.id || track.videoId}-${slot}`;

                      if (!isCenter) {
                        return (
                          <button
                            key={cardKey}
                            type="button"
                            onMouseEnter={() => setHoveredSlot(slot)}
                            onMouseLeave={() => setHoveredSlot(null)}
                            onClick={() => {
                              if (!canControl) return;
                              triggerHaptic(12);
                              setCardFlipped(false);
                              if (slot === -1) onPlayPrevious();
                              else if (slot === 1) onPlayNext();
                              else onPlayTrack(track);
                            }}
                            style={slotStyle}
                            aria-label={`${role === 'history' ? 'Replay' : 'Play'} ${track.title}`}
                            className={`spatial-card-slot spatial-monolith-wing absolute inset-0 rounded-[24px] sm:rounded-[26px] p-3 sm:p-3.5 flex flex-col text-left overflow-hidden ${
                              canControl ? 'cursor-pointer' : 'cursor-default'
                            } ${Math.abs(slot) === 2 ? 'hidden sm:flex' : 'flex'}`}
                          >
                            {/* Wing Role Pill */}
                            <div className="flex items-center justify-between mb-2 shrink-0">
                              <span className="font-mono-num text-[9.5px] uppercase tracking-[0.14em] text-white/50">
                                {role === 'history'
                                  ? slot === -1
                                    ? 'Played'
                                    : 'Earlier'
                                  : slot === 1
                                  ? 'Up Next'
                                  : 'In Queue'}
                              </span>
                              {track.durationText && (
                                <span className="font-mono-num text-[9.5px] text-white/40">
                                  {track.durationText}
                                </span>
                              )}
                            </div>

                            {/* Wing Cover Art */}
                            <div className="w-full aspect-square rounded-[16px] overflow-hidden bg-white/[0.05] ring-1 ring-white/10 shrink-0 relative">
                              {cardThumb ? (
                                <img
                                  src={cardThumb}
                                  alt={track.title}
                                  className="w-full h-full object-cover"
                                  draggable={false}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Disc3 className="w-8 h-8 text-white/25" />
                                </div>
                              )}
                              {canControl && isHovered && (
                                <div className="absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity">
                                  <div className="w-10 h-10 rounded-full glass-play-ring flex items-center justify-center">
                                    <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Wing Title & Artist */}
                            <div className="mt-3 min-w-0 flex-1 flex flex-col justify-between">
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-white/90 truncate leading-snug">
                                  {track.title}
                                </p>
                                <p className="text-[11px] text-white/55 truncate mt-0.5">
                                  {track.author}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 text-[10px] text-white/40 pt-1">
                                <BrandMark className="w-3 h-3 opacity-65 shrink-0" />
                                <span className="truncate">
                                  {track.addedBy ? `via ${track.addedBy}` : 'Sangeetkar'}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      }

                      /* CENTER HERO OBSIDIAN MONOLITH (with 3D Card-Flip Lyrics & Peeking Vinyl) */
                      return (
                        <div
                          key="center-monolith"
                          style={slotStyle}
                          className="spatial-card-slot absolute inset-0"
                        >
                          {/* Peeking Spinning Vinyl Record (slides smoothly out right edge behind card!) */}
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute top-[14%] right-0 w-[68%] aspect-square rounded-full transition-all duration-700 ${
                              vinylMode && !cardFlipped
                                ? isPlaying
                                  ? 'translate-x-[46%] opacity-100 scale-100'
                                  : 'translate-x-[18%] opacity-85 scale-[0.96]'
                                : 'translate-x-0 opacity-0 scale-90'
                            }`}
                            style={{
                              transitionTimingFunction: 'var(--ease-out-expo)',
                              transformOrigin: 'center',
                              zIndex: -1,
                            }}
                          >
                            <div
                              className={`vinyl-record relative w-full h-full rounded-full flex items-center justify-center ${
                                !isPlaying ? 'vinyl-record-paused' : ''
                              }`}
                            >
                              {/* Vinyl Center Ambient Label */}
                              <div
                                className="w-[34%] h-[34%] rounded-full overflow-hidden ring-2 ring-black/80 flex items-center justify-center relative"
                                style={{
                                  backgroundColor:
                                    'color-mix(in srgb, var(--ambient-primary) 72%, #11121a)',
                                }}
                              >
                                {cardThumb && (
                                  <img
                                    src={cardThumb}
                                    alt=""
                                    className="w-full h-full object-cover opacity-85"
                                    draggable={false}
                                  />
                                )}
                                <span className="absolute w-2.5 h-2.5 rounded-full bg-[#090a10] ring-1 ring-white/25" />
                              </div>
                            </div>
                          </div>

                          {/* 3D Flip Container: Front = Obsidian Cover Monolith, Back = Live Synced Lyrics */}
                          <div className={`flip-inner rounded-[26px] sm:rounded-[28px] ${cardFlipped ? 'is-flipped' : ''}`}>
                            {/* FRONT FACE */}
                            <div className="flip-face spatial-monolith p-3.5 sm:p-4 flex flex-col overflow-hidden">
                              {/* Cover Art Frame */}
                              <div
                                onClick={canControl && !showAutoplayOverlay ? onTogglePlay : undefined}
                                className={`relative w-full aspect-square rounded-[18px] sm:rounded-[20px] overflow-hidden bg-[#10121c] ring-1 ring-white/12 shrink-0 ${
                                  canControl && !showAutoplayOverlay ? 'cursor-pointer' : ''
                                }`}
                              >
                                {cardThumb ? (
                                  <img
                                    src={cardThumb}
                                    crossOrigin="anonymous"
                                    onLoad={(e) => {
                                      if (e.currentTarget.naturalWidth <= 120) {
                                        onThumbnailError();
                                      }
                                    }}
                                    onError={onThumbnailError}
                                    alt={track.title}
                                    draggable={false}
                                    className={`w-full h-full object-cover transition-all duration-700 ${
                                      isPlaying ? 'scale-[1.03] brightness-100' : 'scale-100 brightness-88'
                                    }`}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-16 h-16 text-white/20" />
                                  </div>
                                )}

                                {/* Subtle Buffering Glass Pill */}
                                {isBuffering && !showAutoplayOverlay && (
                                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 glass-popover px-3 py-1 rounded-full flex items-center gap-1.5 z-20">
                                    <Loader2 className="w-3 h-3 text-white animate-spin" />
                                    <span className="text-[10.5px] font-medium text-white/90 whitespace-nowrap">
                                      Syncing…
                                    </span>
                                  </div>
                                )}

                                {/* Paused Center Play Glass Disc */}
                                {!isPlaying && !isBuffering && !showAutoplayOverlay && videoId && (
                                  <div className="absolute inset-0 bg-black/22 flex items-center justify-center z-10">
                                    <div className="w-13 h-13 rounded-full glass-play-ring flex items-center justify-center">
                                      <Play className="w-5 h-5 text-white fill-current ml-0.5" />
                                    </div>
                                  </div>
                                )}

                                {/* Browser Autoplay Unlock Overlay */}
                                {showAutoplayOverlay && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUnlockAudio();
                                    }}
                                    className="absolute inset-0 z-30 bg-black/75 backdrop-blur-xl flex flex-col items-center justify-center gap-2.5 px-4 text-center cursor-pointer hover:bg-black/68 transition-colors"
                                  >
                                    <div className="w-12 h-12 rounded-full glass-cta flex items-center justify-center">
                                      <Volume2 className="w-6 h-6" />
                                    </div>
                                    <div>
                                      <p className="text-sm font-semibold text-white">Tap to Join Audio</p>
                                      <p className="text-[11px] text-white/65 mt-0.5">
                                        Syncs live with room
                                      </p>
                                    </div>
                                  </button>
                                )}
                              </div>

                              {/* Monolith Title, Artist & Room Attribution Footer */}
                              <div className="mt-3 sm:mt-3.5 flex-1 min-h-0 flex flex-col justify-between">
                                <div className="min-w-0">
                                  <h1 className="text-[15px] sm:text-[16.5px] font-semibold tracking-[-0.02em] text-[#f5f6fa] truncate leading-snug">
                                    {track.title}
                                  </h1>
                                  <p className="text-xs text-[var(--ink-secondary)] truncate mt-0.5">
                                    {track.author}
                                  </p>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <BrandMark className="w-3.5 h-3.5 shrink-0 opacity-90" />
                                    <span className="text-[11px] font-medium text-white/65 truncate">
                                      {track.addedBy ? `via ${track.addedBy}` : 'Sangeetkar'}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCardFlipped(true);
                                      triggerHaptic(8);
                                    }}
                                    className="text-[10.5px] font-medium text-white/55 hover:text-white flex items-center gap-1 px-2 py-0.5 rounded-full hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
                                    title="Flip card for synced lyrics"
                                  >
                                    <Mic2 className="w-3 h-3" />
                                    <span>Lyrics</span>
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* BACK FACE: LIVE SYNCED LYRICS ON FROSTED GLASS */}
                            <div className="flip-face flip-face-back spatial-monolith flex flex-col overflow-hidden">
                              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.08] shrink-0">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#f5f6fa] truncate">
                                    {track.title}
                                  </p>
                                  <p className="text-[10px] text-[var(--ink-secondary)] truncate">
                                    {track.author}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCardFlipped(false);
                                      onToggleLyrics();
                                    }}
                                    className="tactile-icon w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 cursor-pointer"
                                    title="Expand Cinema Lyrics"
                                    aria-label="Expand full-stage lyrics"
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCardFlipped(false);
                                      triggerHaptic(8);
                                    }}
                                    className="glass-pill px-2.5 py-1 rounded-full text-[10.5px] font-medium text-white/85 hover:text-white flex items-center gap-1 cursor-pointer"
                                    title="Flip back to cover"
                                  >
                                    <RotateCw className="w-3 h-3" />
                                    <span>Cover</span>
                                  </button>
                                </div>
                              </div>

                              <div className="flex-1 min-h-0">
                                <LyricsPanel
                                  currentTrack={currentTrack}
                                  progress={progress}
                                  duration={duration}
                                  variant="panel"
                                  canControl={canControl}
                                  onSeek={onSeek}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                  {/* ======================== REQUESTS 3D DECK CARDS ======================== */}
                  {deckMode === 'requests' &&
                    requestSlots.map(({ slot, suggestion }) => {
                      const isCenter = slot === 0;
                      const isHovered = hoveredSlot === slot;
                      const slotStyle = getSlotStyle(slot, isHovered, false);
                      const hasVoted = Boolean(identity && suggestion.votes.includes(identity.id));
                      const isSuggester = Boolean(
                        identity && identity.id === suggestion.suggestedBy.userId
                      );

                      if (!isCenter) {
                        return (
                          <button
                            key={suggestion.id}
                            type="button"
                            onMouseEnter={() => setHoveredSlot(slot)}
                            onMouseLeave={() => setHoveredSlot(null)}
                            onClick={() => {
                              setRequestIndex(safeRequestIndex + slot);
                              triggerHaptic(8);
                            }}
                            style={slotStyle}
                            className={`spatial-card-slot spatial-monolith-wing absolute inset-0 rounded-[24px] sm:rounded-[26px] p-3 sm:p-3.5 flex flex-col text-left overflow-hidden cursor-pointer ${
                              Math.abs(slot) === 2 ? 'hidden sm:flex' : 'flex'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-2 shrink-0">
                              <span className="font-mono-num text-[9.5px] uppercase tracking-[0.14em] text-white/55">
                                {suggestion.kind === 'playlist' ? 'Playlist' : 'Request'}
                              </span>
                              <span className="font-mono-num text-[10px] text-white/70">
                                {suggestion.votes.length}/{voteThreshold}
                              </span>
                            </div>

                            <div className="w-full aspect-square rounded-[16px] overflow-hidden bg-white/[0.05] ring-1 ring-white/10 shrink-0">
                              {suggestion.thumbnail ? (
                                <img
                                  src={suggestion.thumbnail}
                                  alt={suggestion.title}
                                  className="w-full h-full object-cover"
                                  draggable={false}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <ListMusic className="w-8 h-8 text-white/30" />
                                </div>
                              )}
                            </div>

                            <div className="mt-3 min-w-0 flex-1 flex flex-col justify-between">
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-white/90 truncate">
                                  {suggestion.title}
                                </p>
                                <p className="text-[11px] text-white/55 truncate mt-0.5">
                                  {suggestion.subtitle}
                                </p>
                              </div>
                              <p className="text-[10px] text-white/40 truncate">
                                by {suggestion.suggestedBy.username}
                              </p>
                            </div>
                          </button>
                        );
                      }

                      /* CENTER REQUEST MONOLITH (Live Voting + Host Direct Approval) */
                      return (
                        <div
                          key={suggestion.id}
                          style={slotStyle}
                          className="spatial-card-slot spatial-monolith absolute inset-0 rounded-[26px] sm:rounded-[28px] p-3.5 sm:p-4 flex flex-col overflow-hidden"
                        >
                          <div className="relative w-full aspect-square rounded-[18px] overflow-hidden bg-[#10121c] ring-1 ring-white/12 shrink-0">
                            {suggestion.thumbnail ? (
                              <img
                                src={suggestion.thumbnail}
                                alt={suggestion.title}
                                className="w-full h-full object-cover"
                                draggable={false}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <ListMusic className="w-14 h-14 text-white/25" />
                              </div>
                            )}

                            {/* Top-left kind pill & Top-right live vote pill */}
                            <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
                              <span className="glass-popover px-2.5 py-1 rounded-full text-[10px] font-medium text-white/90 flex items-center gap-1">
                                {suggestion.kind === 'playlist' && (
                                  <ListMusic className="w-3 h-3" />
                                )}
                                <span>
                                  {suggestion.kind === 'playlist'
                                    ? `${suggestion.tracks.length} tracks`
                                    : 'Song request'}
                                </span>
                              </span>

                              <button
                                type="button"
                                onClick={() => {
                                  onVoteSuggestion(suggestion.id);
                                  triggerHaptic(12);
                                }}
                                aria-pressed={hasVoted}
                                className={`tactile-icon px-2.5 py-1 rounded-full font-mono-num text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                                  hasVoted
                                    ? 'text-white ring-1 ring-white/35'
                                    : 'glass-popover text-white/90 hover:text-white'
                                }`}
                                style={
                                  hasVoted
                                    ? {
                                        background:
                                          'color-mix(in srgb, var(--ambient-primary) 55%, rgba(15,17,28,0.85))',
                                      }
                                    : undefined
                                }
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>
                                  {suggestion.votes.length}/{voteThreshold}
                                </span>
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 flex-1 min-h-0 flex flex-col justify-between">
                            <div className="min-w-0">
                              <h2 className="text-[15px] font-semibold text-[#f5f6fa] truncate leading-snug">
                                {suggestion.title}
                              </h2>
                              <p className="text-[11.5px] text-[var(--ink-secondary)] truncate mt-0.5">
                                {suggestion.subtitle} · by {suggestion.suggestedBy.username}
                              </p>
                            </div>

                            {/* Action Strip inside Center Request Card */}
                            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.07]">
                              {canControl ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onApproveSuggestion(suggestion.id, false);
                                      triggerHaptic(14);
                                    }}
                                    className="flex-1 py-1.5 px-3 rounded-full text-[11px] font-semibold bg-emerald-400/22 hover:bg-emerald-400/32 text-emerald-100 ring-1 ring-emerald-300/30 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Approve</span>
                                  </button>
                                  {suggestion.kind === 'track' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onApproveSuggestion(suggestion.id, true);
                                        triggerHaptic(14);
                                      }}
                                      className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] font-medium text-white/85 hover:text-white cursor-pointer"
                                    >
                                      Next
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onRejectSuggestion(suggestion.id)}
                                    className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-rose-300 cursor-pointer"
                                    aria-label="Dismiss request"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onVoteSuggestion(suggestion.id);
                                      triggerHaptic(12);
                                    }}
                                    className="flex-1 glass-pill py-1.5 px-3 rounded-full text-[11px] font-medium text-white/90 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <ChevronUp className="w-3.5 h-3.5" />
                                    <span>{hasVoted ? 'Voted' : 'Vote to Queue'}</span>
                                  </button>
                                  {isSuggester && (
                                    <button
                                      type="button"
                                      onClick={() => onRejectSuggestion(suggestion.id)}
                                      className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] text-white/60 hover:text-rose-300 cursor-pointer"
                                    >
                                      Withdraw
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* ================================================================
              BOTTOM PRESENCE ORBIT STRIP (Docked Listener Avatars + Reactions)
              ================================================================ */}
          <div className="flex items-center justify-center gap-2.5 shrink-0 pb-1 z-20">
            <button
              type="button"
              onClick={onOpenPeople}
              className="glass-pill relative flex items-center gap-2 pl-2 pr-3 py-1 rounded-full cursor-pointer"
              title="View listeners in this room"
            >
              <div className="flex -space-x-2">
                {visibleListeners.map((u) => (
                  <div key={u.socketId || u.id} className="relative">
                    {rippleKey > 0 && (
                      <span
                        key={`${u.id}-${rippleKey}`}
                        aria-hidden="true"
                        className="presence-ripple pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/45"
                      />
                    )}
                    {u.avatar ? (
                      <img
                        src={u.avatar}
                        alt={u.username}
                        className="w-5 h-5 rounded-full object-cover ring-2 ring-[#0c0d16]"
                      />
                    ) : (
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[8.5px] font-semibold text-white ring-2 ring-[#0c0d16]"
                        style={{ backgroundColor: u.avatarColor || '#6c7cf0' }}
                      >
                        {(u.username || 'L').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                ))}
                {extraListeners > 0 && (
                  <span className="w-5 h-5 rounded-full bg-white/15 text-[8.5px] font-mono-num text-white flex items-center justify-center ring-2 ring-[#0c0d16]">
                    +{extraListeners}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-white/80 flex items-center gap-1">
                {users.length === 0 && <Users className="w-3 h-3 text-white/55" />}
                <span>
                  {users.length} {users.length === 1 ? 'listening' : 'listening'}
                </span>
              </span>
            </button>

            <ReactionButton
              isOpen={reactionOpen}
              setIsOpen={setReactionOpen}
              sendReaction={sendReaction}
              popoverRef={popoverRef}
            />
          </div>
        </>
      )}
    </section>
  );
};

export default PlayerStage;
