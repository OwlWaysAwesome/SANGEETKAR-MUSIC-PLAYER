import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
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
import SculpturalVinylHero from '../lobby/SculpturalVinylHero';
import LyricsPanel from '../LyricsPanel';
import { ReactionButton, ReactionOverlay, type FloatingReaction } from '../FloatingReactions';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { RoomUser, Track, TrackSuggestion } from '../../types/room';

type DeckMode = 'timeline' | 'requests';

interface TimelineEntry {
  stableKey: string;
  track: Track;
  role: 'history' | 'current' | 'queue';
  index: number;
}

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
  allowGuestControl: boolean;
  canControl: boolean;
  isSongAddingLocked?: boolean;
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
  onSuggestTrack: (track: Track) => void;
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
  onToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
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

function getCardThumb(
  track: Track | null,
  isCurrentPlaying: boolean,
  currentThumbUrl: string | null
): string {
  if (isCurrentPlaying && currentThumbUrl) return currentThumbUrl;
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
  allowGuestControl,
  canControl,
  isSongAddingLocked = false,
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
  onSuggestTrack,
  onUnlockAudio,
  onOpenSearch,
  onToggleLyrics,
  onOpenPeople,
  onCopyInvite,
  onSeek,
  onVoteSuggestion,
  onApproveSuggestion,
  onRejectSuggestion,
  onToast,
}) => {
  const [deckMode, setDeckMode] = useState<DeckMode>('timeline');
  const [browseOffset, setBrowseOffset] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [vinylMode, setVinylMode] = useState(false);
  const [requestIndex, setRequestIndex] = useState(0);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [dragX, setDragX] = useState(0);
  const [isDraggingDeck, setIsDraggingDeck] = useState(false);
  const [rippleKey, setRippleKey] = useState(0);
  const [showMobileSwipeHint, setShowMobileSwipeHint] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sangeetkar_seen_deck_swipe_hint') !== '1';
    } catch {
      return true;
    }
  });

  const dismissMobileSwipeHint = useCallback(() => {
    setShowMobileSwipeHint(false);
    try {
      localStorage.setItem('sangeetkar_seen_deck_swipe_hint', '1');
    } catch {
      // ignore
    }
  }, []);

  const stageRef = useRef<HTMLDivElement>(null);
  const deckPlaneRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    x: number;
    y: number;
    active: boolean;
    moved: boolean;
    pointerId: number | null;
  }>({ x: 0, y: 0, active: false, moved: false, pointerId: null });
  const wheelLockRef = useRef<number>(0);
  const prevReactionCountRef = useRef<number>(0);
  const suppressClickUntilRef = useRef<number>(0);

  const showAutoplayOverlay = Boolean(videoId && roomStatus === 'playing' && autoplayBlocked);

  // Build ONE continuous ordered timeline with STABLE keys so cards glide smoothly in 3D without remounting!
  const { timeline, playingIdx } = useMemo(() => {
    const raw: Array<{ track: Track; role: 'history' | 'current' | 'queue' }> = [];
    for (const h of history) raw.push({ track: h, role: 'history' });
    const pIdx = raw.length;
    if (currentTrack) raw.push({ track: currentTrack, role: 'current' });
    for (const q of queue) raw.push({ track: q, role: 'queue' });

    const seen = new Map<string, number>();
    const entries: TimelineEntry[] = raw.map((item, idx) => {
      const base = item.track.id || item.track.videoId || item.track.title;
      const count = seen.get(base) || 0;
      seen.set(base, count + 1);
      return {
        stableKey: count === 0 ? base : `${base}#${count}`,
        track: item.track,
        role: item.role,
        index: idx,
      };
    });

    return { timeline: entries, playingIdx: currentTrack ? pIdx : 0 };
  }, [history, currentTrack, queue]);

  // Snap browseOffset back to live playing track whenever the room switches to a new song
  useEffect(() => {
    setBrowseOffset(0);
    setCardFlipped(false);
  }, [videoId]);

  // Requests deck only applies in Host-Only mode; snap back to timeline in Open Jam
  useEffect(() => {
    if (allowGuestControl && deckMode === 'requests') {
      setDeckMode('timeline');
    }
  }, [allowGuestControl, deckMode]);

  // Clamp browseOffset within available history/queue bounds
  const minOffset = -history.length;
  const maxOffset = currentTrack ? queue.length : Math.max(0, timeline.length - 1);
  const safeBrowseOffset = Math.max(minOffset, Math.min(maxOffset, browseOffset));
  const focusedTimelineIdx = Math.max(
    0,
    Math.min(timeline.length - 1, playingIdx + safeBrowseOffset)
  );
  const isBrowsingOtherTrack = Boolean(currentTrack) && safeBrowseOffset !== 0;

  // Clamp requestIndex if suggestions shrink
  const safeRequestIndex =
    suggestions.length > 0 ? Math.min(requestIndex, suggestions.length - 1) : 0;

  // Trigger subtle listener avatar presence ripple whenever a new reaction lands
  useEffect(() => {
    if (reactions.length > prevReactionCountRef.current) {
      setRippleKey((k) => k + 1);
    }
    prevReactionCountRef.current = reactions.length;
  }, [reactions.length]);

  // Visible window [-3..+3] around focused index (slot ±3 is opacity 0 for buttery slide-in/out!)
  const visibleTimelineCards = useMemo(() => {
    if (timeline.length === 0) return [];
    const list: Array<TimelineEntry & { slot: number }> = [];
    const start = Math.max(0, focusedTimelineIdx - 3);
    const end = Math.min(timeline.length - 1, focusedTimelineIdx + 3);
    for (let i = start; i <= end; i++) {
      list.push({ ...timeline[i], slot: i - focusedTimelineIdx });
    }
    return list;
  }, [timeline, focusedTimelineIdx]);

  const visibleRequestCards = useMemo(() => {
    if (suggestions.length === 0) return [];
    const list: Array<{ slot: number; idx: number; suggestion: TrackSuggestion }> = [];
    const start = Math.max(0, safeRequestIndex - 3);
    const end = Math.min(suggestions.length - 1, safeRequestIndex + 3);
    for (let i = start; i <= end; i++) {
      list.push({ slot: i - safeRequestIndex, idx: i, suggestion: suggestions[i] });
    }
    return list;
  }, [suggestions, safeRequestIndex]);

  // Browse one step left or right — NEVER changes playback!
  const browseStep = useCallback(
    (delta: number) => {
      if (deckMode === 'requests') {
        if (suggestions.length <= 1) return;
        setRequestIndex((prev) => {
          const cur = Math.min(prev, suggestions.length - 1);
          const next = Math.max(0, Math.min(suggestions.length - 1, cur + delta));
          if (next !== cur) triggerHaptic(8);
          return next;
        });
        return;
      }

      if (timeline.length <= 1) return;
      dismissMobileSwipeHint();
      setCardFlipped(false);
      setBrowseOffset((prev) => {
        const clampedPrev = Math.max(minOffset, Math.min(maxOffset, prev));
        const next = Math.max(minOffset, Math.min(maxOffset, clampedPrev + delta));
        if (next !== clampedPrev) triggerHaptic(8);
        return next;
      });
    },
    [deckMode, suggestions.length, timeline.length, minOffset, maxOffset, dismissMobileSwipeHint]
  );

  // Triggered ONLY when user explicitly taps the ALREADY-CENTERED cover!
  const handleCenterCardTap = useCallback(
    (entry: TimelineEntry) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      if (isSongAddingLocked) {
        onToast?.('Playback & adding songs are locked during Guess the Song.', 'info');
        return;
      }

      if (entry.role === 'current') {
        if (canControl && !showAutoplayOverlay) {
          onTogglePlay();
        }
        return;
      }

      // User stopped on a history/queue card and tapped its cover again -> switch track!
      if (canControl) {
        triggerHaptic(14);
        setCardFlipped(false);
        setBrowseOffset(0);
        if (safeBrowseOffset === -1) {
          onPlayPrevious();
        } else if (safeBrowseOffset === 1) {
          onPlayNext();
        } else {
          onPlayTrack(entry.track);
        }
      } else {
        // Non-host listener in Host-Only room -> suggest that track!
        onSuggestTrack(entry.track);
        onToast?.(`Suggested "${entry.track.title}" for room vote`, 'success');
      }
    },
    [
      isSongAddingLocked,
      canControl,
      showAutoplayOverlay,
      onTogglePlay,
      safeBrowseOffset,
      onPlayPrevious,
      onPlayNext,
      onPlayTrack,
      onSuggestTrack,
      onToast,
    ]
  );

  // Pointer drag / swipe gesture on the 3D deck (browses smoothly WITHOUT changing track)
  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardFlipped) return;
    if ((e.target as HTMLElement)?.closest('[data-no-drag="true"]')) return;
    dragStateRef.current = {
      x: e.clientX,
      y: e.clientY,
      active: true,
      moved: false,
      pointerId: e.pointerId,
    };
  };

  const handleDeckPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;

    // Abort horizontal swipe if user is scrolling vertically
    if (!st.moved && Math.abs(dy) > Math.abs(dx) + 12 && Math.abs(dy) > 14) {
      st.active = false;
      return;
    }

    if (!st.moved && Math.abs(dx) > 8) {
      st.moved = true;
      setIsDraggingDeck(true);
    }

    if (st.moved) {
      const clamped = Math.max(-140, Math.min(140, dx * 0.72));
      setDragX(clamped);
    }
  };

  const finishDeckDrag = () => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const didMove = st.moved;
    st.active = false;
    st.moved = false;
    setIsDraggingDeck(false);

    if (didMove) {
      suppressClickUntilRef.current = Date.now() + 180;
      if (dragX <= -44) {
        browseStep(1);
      } else if (dragX >= 44) {
        browseStep(-1);
      }
    }
    setDragX(0);
  };

  // Smooth horizontal wheel / trackpad browse (does NOT change playing track!)
  const handleDeckWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (cardFlipped) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (Math.abs(delta) < 22) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 320) return;
    wheelLockRef.current = now;
    browseStep(delta > 0 ? 1 : -1);
  };

  /**
   * Computes true CSS 3D Cover-Flow transform for slot offsets -3..+3.
   * Smoothly interpolates dragX during active swipes for silky physical feel.
   */
  const getSlotStyle = (
    slot: number,
    isHovered: boolean,
    isFlippedCenter: boolean
  ): React.CSSProperties => {
    const dragShift = dragX / 170; // normalized -0.82 .. +0.82
    const effSlot = slot + dragShift;
    const abs = Math.abs(effSlot);
    const sign = effSlot < 0 ? -1 : effSlot > 0 ? 1 : 0;

    // Hidden periphery slots (±3) for seamless fade-in / fade-out without popping
    if (Math.abs(slot) >= 3) {
      const edgeSign = slot < 0 ? -1 : 1;
      return {
        transform: `translate3d(${edgeSign * 145}%, 16px, -310px) rotateY(${-edgeSign * 48}deg) scale(0.58)`,
        zIndex: 1,
        opacity: 0,
        pointerEvents: 'none',
      };
    }

    if (slot === 0 && !isDraggingDeck) {
      return {
        transform: 'translate3d(0px, 0px, 32px) rotateY(0deg) scale(1)',
        zIndex: 30,
        opacity: 1,
      };
    }

    const fanSpread = isFlippedCenter && slot !== 0 ? 16 : 0;
    const hoverLift = isHovered && slot !== 0 && !isDraggingDeck;

    // Smooth continuous Cover-Flow curve matching the reference image's tight 3D fan
    const xPct =
      abs <= 1
        ? sign * (abs * (64 + fanSpread))
        : sign * (64 + fanSpread + (abs - 1) * 44);
    const tz =
      abs <= 1
        ? 32 - abs * (hoverLift ? 86 : 138)
        : -(hoverLift ? 156 : 216) - (abs - 1) * 65;
    const ry = -sign * Math.min(44, abs <= 1 ? abs * (hoverLift ? 22 : 32) : 32 + (abs - 1) * 10);
    const scale = Math.max(
      0.64,
      abs <= 1 ? 1 - abs * (hoverLift ? 0.1 : 0.16) : 0.84 - (abs - 1) * 0.14
    );
    const yPx = abs <= 1 ? abs * (hoverLift ? 0 : 6) : 6 + (abs - 1) * 6;

    const baseOpacity =
      abs <= 1 ? 1 - abs * (hoverLift ? 0.1 : 0.32) : Math.max(0.2, 0.68 - (abs - 1) * 0.36);
    const opacity = isFlippedCenter && slot !== 0 ? baseOpacity * 0.4 : baseOpacity;

    return {
      transform: `translate3d(${xPct.toFixed(2)}%, ${yPx.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
      zIndex: Math.round(30 - Math.abs(slot) * 10),
      opacity,
      transition: isDraggingDeck ? 'none' : undefined,
    };
  };

  const visibleListeners = users.slice(0, 5);
  const extraListeners = Math.max(0, users.length - visibleListeners.length);

  const canStepPrev =
    deckMode === 'requests' ? safeRequestIndex > 0 : safeBrowseOffset > minOffset;
  const canStepNext =
    deckMode === 'requests'
      ? safeRequestIndex < suggestions.length - 1
      : safeBrowseOffset < maxOffset;

  return (
    <section
      ref={stageRef}
      className="flex-1 min-h-0 w-full flex flex-col items-center justify-between relative px-4 sm:px-6 pt-1 pb-1 select-none overflow-hidden"
    >
      <ReactionOverlay reactions={reactions} />

      {/* ================================================================
          FULL-STAGE CINEMA LYRICS VIEW (Expanded Karaoke Mode)
          ================================================================ */}
      {showLyrics && (currentTrack || videoId) ? (
        <div className="w-full max-w-2xl flex-1 min-h-0 my-1 flex flex-col frosted-anchor rounded-[26px] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/[0.08] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {thumbnailUrl && (
                <img
                  src={thumbnailUrl}
                  alt={currentTrack?.title || 'Album art'}
                  className="w-10 h-10 rounded-xl object-cover ring-1 ring-white/[0.12] shrink-0"
                />
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#F5F7FA] truncate">
                  {currentTrack?.title}
                </h2>
                <p className="text-xs text-[#F5F7FA]/55 truncate">
                  {currentTrack?.author}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleLyrics}
              className="glass-pill px-3 py-1.5 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="md:hidden">Back to Player</span>
              <span className="hidden md:inline">3D Deck</span>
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
              TOP STAGE MICRO-BAR: Host-Only Requests Switcher + Lenses
              ================================================================ */}
          <div className="w-full flex flex-wrap items-center justify-center gap-2 shrink-0 z-20 pt-0.5">
            {!allowGuestControl && (
              <div className="glass-pill p-0.5 rounded-full flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setDeckMode('timeline');
                    triggerHaptic(6);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    deckMode === 'timeline'
                      ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                      : 'text-[#F5F7FA]/58 hover:text-[#F5F7FA]'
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
                      ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                      : 'text-[#F5F7FA]/58 hover:text-[#F5F7FA]'
                  }`}
                >
                  <span>Requests</span>
                  {suggestions.length > 0 && (
                    <span className="font-mono-num text-[10px] font-semibold px-1.5 rounded-full bg-white/[0.16] text-[#F5F7FA]">
                      {suggestions.length}
                    </span>
                  )}
                </button>
              </div>
            )}

            {deckMode === 'timeline' && (currentTrack || videoId) && !isBrowsingOtherTrack && (
              <>
                {/* Mobile: Always-labeled single-purpose Lyrics & Vinyl pills */}
                <div className="flex md:hidden items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleLyrics();
                      triggerHaptic(8);
                    }}
                    className="glass-pill h-8 px-3 rounded-full text-[11.5px] font-medium text-[#F5F7FA]/88 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Mic2 className="w-3.5 h-3.5" />
                    <span>Lyrics</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setVinylMode((v) => !v);
                      triggerHaptic(8);
                    }}
                    aria-pressed={vinylMode}
                    className={`h-8 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                      vinylMode
                        ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                        : 'glass-pill text-[#F5F7FA]/88'
                    }`}
                  >
                    <Disc3 className={`w-3.5 h-3.5 ${vinylMode && isPlaying ? 'animate-spin' : ''}`} />
                    <span>Vinyl</span>
                  </button>
                </div>

                {/* Desktop: Exact original Flip Lyrics + Vinyl pills (100% untouched) */}
                <div className="hidden md:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCardFlipped((v) => !v);
                      triggerHaptic(8);
                    }}
                    aria-pressed={cardFlipped}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                      cardFlipped
                        ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                        : 'glass-pill text-[#F5F7FA]/75 hover:text-[#F5F7FA]'
                    }`}
                    title={cardFlipped ? 'Flip card back to cover' : 'Flip center card for live lyrics'}
                  >
                    {cardFlipped ? <RotateCw className="w-3 h-3" /> : <Mic2 className="w-3 h-3" />}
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
                    className={`h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                      vinylMode
                        ? 'bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA]'
                        : 'glass-pill text-[#F5F7FA]/75 hover:text-[#F5F7FA]'
                    }`}
                    title={vinylMode ? 'Hide vinyl record' : 'Toggle spinning vinyl record'}
                  >
                    <Disc3 className={`w-3.5 h-3.5 ${vinylMode && isPlaying ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Vinyl</span>
                  </button>
                </div>
              </>
            )}

            {deckMode === 'timeline' && isBrowsingOtherTrack && (
              <button
                type="button"
                onClick={() => {
                  setBrowseOffset(0);
                  triggerHaptic(8);
                }}
                className="frosted-anchor h-8 md:h-7 px-3.5 md:px-3 rounded-full text-xs md:text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
              >
                <CornerDownLeft className="w-3.5 h-3.5 md:w-3 md:h-3 text-[#F5F7FA]/60" />
                <span className="md:hidden">Back to Now Playing</span>
                <span className="hidden md:inline">Now Playing</span>
              </button>
            )}
          </div>

          {/* ================================================================
              CENTER 3D SPATIAL DARK FROSTED VINYL SLEEVE STAGE
              ================================================================ */}
          <div className="flex-1 min-h-0 w-full flex items-center justify-center relative py-2">
            {(timeline.length > 0 || (deckMode === 'requests' && suggestions.length > 0)) && (
              <div
                aria-hidden="true"
                className={`stage-aura pointer-events-none absolute w-[240px] h-[240px] sm:w-[320px] sm:h-[320px] rounded-full ${
                  !isPlaying && deckMode === 'timeline' ? 'stage-aura-paused' : ''
                }`}
              />
            )}

            {/* EMPTY TIMELINE STATE: Static Sculptural Dark Vinyl Disc + Soft Top-Lit Frosted Sleeve */}
            {deckMode === 'timeline' && timeline.length === 0 ? (
              <div className="flex flex-col items-center text-center max-w-md px-4 z-10">
                <div className="relative flex items-center justify-center mb-7">
                  {/* Pure radial-gradient ambient backlight (zero CSS blur filter cost) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-72 h-72 sm:w-80 sm:h-80 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 44%, rgba(186, 206, 226, 0.16) 0%, rgba(128, 152, 176, 0.06) 44%, transparent 70%)',
                    }}
                  />

                  <div className="relative flex items-center">
                    <div className="vinyl-sleeve-rim relative z-10 w-44 h-44 sm:w-52 sm:h-52 rounded-[26px] p-3 flex items-center justify-center">
                      <div className="relative w-full h-full rounded-[14px] overflow-hidden bg-gradient-to-br from-[#1B222B] via-[#131921] to-[#0D1218] border border-white/[0.05] flex items-center justify-center p-2">
                        <SculpturalVinylHero bokeh={false} className="w-full h-full" />
                      </div>
                    </div>
                  </div>
                </div>

                <h1 className="text-2xl sm:text-[32px] font-semibold tracking-[-0.03em] text-[#F5F7FA] text-balance">
                  The room is quiet
                </h1>
                <p className="text-[13px] sm:text-sm text-[#F5F7FA]/56 mt-2 max-w-[330px] leading-relaxed">
                  {isSongAddingLocked
                    ? 'Adding songs is paused while Guess the Song is in progress.'
                    : canControl
                    ? 'Search any song or paste a Spotify, YouTube, or Apple Music link to start listening.'
                    : 'Suggest a song or paste a playlist link. Room votes or the host will start playback.'}
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                  <button
                    type="button"
                    disabled={isSongAddingLocked}
                    onClick={onOpenSearch}
                    className="glass-cta px-5 py-3 md:py-2.5 rounded-full text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="md:hidden">
                      {canControl ? 'Add First Song' : 'Suggest a Song'}
                    </span>
                    <span className="hidden md:inline">
                      {canControl ? 'Add first track' : 'Suggest a track'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onCopyInvite}
                    className="glass-pill px-4 py-3 md:py-2.5 rounded-full text-sm font-medium text-[#F5F7FA]/90 flex items-center gap-2 cursor-pointer"
                  >
                    <Link2 className="w-4 h-4 text-[#F5F7FA]/55" />
                    <span className="md:hidden">Invite Friends</span>
                    <span className="hidden md:inline">Copy invite</span>
                  </button>
                </div>
              </div>
            ) : deckMode === 'requests' && suggestions.length === 0 ? (
              /* EMPTY REQUESTS 3D CARD STATE */
              <div className="flex flex-col items-center text-center max-w-sm px-4 z-10">
                <div className="spatial-monolith w-56 sm:w-64 rounded-[26px] p-5 flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/65">
                    <Send className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <h2 className="text-base font-semibold text-[#F5F7FA]">No requests yet</h2>
                  <p className="text-xs text-[#F5F7FA]/55 leading-relaxed">
                    Anyone can search songs or paste a playlist link. {voteThreshold} votes auto-queue, or the host approves instantly.
                  </p>
                  <button
                    type="button"
                    disabled={isSongAddingLocked}
                    onClick={onOpenSearch}
                    className="glass-cta mt-1 px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Suggest song or playlist</span>
                  </button>
                </div>
              </div>
            ) : (
              /* ACTIVE 3D SPATIAL COVER-FLOW CAROUSEL */
              <div
                onPointerDown={handleDeckPointerDown}
                onPointerMove={handleDeckPointerMove}
                onPointerUp={finishDeckDrag}
                onPointerCancel={finishDeckDrag}
                onWheel={handleDeckWheel}
                className="spatial-stage relative w-full h-full flex items-center justify-center touch-pan-y cursor-grab active:cursor-grabbing"
              >
                {canStepPrev && (
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={() => browseStep(-1)}
                    className="flex glass-pill w-8 h-8 md:w-9 md:h-9 rounded-full items-center justify-center text-[#F5F7FA]/80 md:text-[#F5F7FA]/70 hover:text-[#F5F7FA] absolute left-0 md:left-2 lg:left-4 z-40 cursor-pointer"
                    aria-label={deckMode === 'requests' ? 'Previous request' : 'Browse previous'}
                    title={deckMode === 'requests' ? 'Previous request' : 'Browse history'}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}

                {canStepNext && (
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={() => browseStep(1)}
                    className="flex glass-pill w-8 h-8 md:w-9 md:h-9 rounded-full items-center justify-center text-[#F5F7FA]/80 md:text-[#F5F7FA]/70 hover:text-[#F5F7FA] absolute right-0 md:right-2 lg:right-4 z-40 cursor-pointer"
                    aria-label={deckMode === 'requests' ? 'Next request' : 'Browse next'}
                    title={deckMode === 'requests' ? 'Next request' : 'Browse up next'}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}

                <div
                  ref={deckPlaneRef}
                  className={`spatial-deck-plane relative transition-[width,height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    cardFlipped && deckMode === 'timeline'
                      ? 'w-[min(86vw,340px)] sm:w-[360px] lg:w-[392px] h-[min(48dvh,384px)] sm:h-[404px] lg:h-[426px]'
                      : 'w-[min(66vw,252px)] md:w-[248px] lg:w-[264px] h-[min(45dvh,334px)] md:h-[336px] lg:h-[354px]'
                  }`}
                >
                  {/* ======================== TIMELINE 3D CARDS ======================== */}
                  {deckMode === 'timeline' &&
                    visibleTimelineCards.map((entry) => {
                      const { slot, track, role, stableKey } = entry;
                      const isCenter = slot === 0;
                      const isLiveTrack = role === 'current';
                      const isHovered = hoveredKey === stableKey;
                      const cardThumb = getCardThumb(track, isLiveTrack, thumbnailUrl);
                      const slotStyle = getSlotStyle(slot, isHovered, cardFlipped);
                      const showBackFace = isCenter && isLiveTrack && cardFlipped;

                      const badgeText = isLiveTrack
                        ? isPlaying
                          ? 'Playing'
                          : 'Paused'
                        : role === 'history'
                        ? 'Played'
                        : 'Up Next';

                      return (
                        <div
                          key={stableKey}
                          style={slotStyle}
                          onMouseEnter={() => !isCenter && setHoveredKey(stableKey)}
                          onMouseLeave={() => setHoveredKey(null)}
                          onClick={() => {
                            if (Date.now() < suppressClickUntilRef.current) return;
                            if (!isCenter) {
                              browseStep(slot);
                            }
                          }}
                          className={`spatial-card-slot absolute inset-0 ${
                            Math.abs(slot) === 2 ? 'hidden sm:block' : 'block'
                          } ${!isCenter ? 'cursor-pointer' : ''}`}
                        >
                          {/* Peeking Spinning Matte Vinyl Record */}
                          {isCenter && isLiveTrack && (
                            <div
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-[10%] right-0 w-[68%] aspect-square rounded-full transition-all duration-700 ${
                                vinylMode && !cardFlipped
                                  ? isPlaying
                                    ? 'translate-x-[45%] opacity-100 scale-100'
                                    : 'translate-x-[16%] opacity-90 scale-[0.96]'
                                  : 'translate-x-0 opacity-0 scale-90'
                              }`}
                              style={{
                                transitionTimingFunction: 'var(--ease-sanctuary)',
                                zIndex: -1,
                              }}
                            >
                              <div
                                className={`vinyl-record relative w-full h-full rounded-full flex items-center justify-center ${
                                  !isPlaying ? 'vinyl-record-paused' : ''
                                }`}
                              >
                                <div className="w-[34%] h-[34%] rounded-full overflow-hidden ring-2 ring-[#0B0E12] flex items-center justify-center relative bg-[#1B222C]">
                                  {cardThumb && (
                                    <img
                                      src={cardThumb}
                                      alt=""
                                      className="w-full h-full object-cover opacity-90"
                                      draggable={false}
                                    />
                                  )}
                                  <span className="absolute w-2.5 h-2.5 rounded-full bg-[#0B0E12] ring-1 ring-white/25" />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* 3D Flip Wrapper (Concentric 26px outer / 12px pad = 14px album cover) */}
                          <div
                            className={`flip-inner rounded-[26px] ${
                              showBackFace ? 'is-flipped' : ''
                            }`}
                          >
                            {/* FRONT FACE: Dark Frosted Vinyl Sleeve Card */}
                            <div
                              className={`flip-face ${
                                isCenter ? 'spatial-monolith' : 'spatial-monolith-wing'
                              } p-3 flex flex-col overflow-hidden`}
                            >
                              {/* Cover Art */}
                              <div
                                onClick={(e) => {
                                  if (!isCenter) return;
                                  e.stopPropagation();
                                  handleCenterCardTap(entry);
                                }}
                                className={`relative w-full aspect-square rounded-[14px] overflow-hidden bg-[#12171F] ring-1 ring-white/[0.1] shrink-0 ${
                                  isCenter ? 'cursor-pointer group' : ''
                                }`}
                              >
                                {cardThumb ? (
                                  <img
                                    src={cardThumb}
                                    crossOrigin={isLiveTrack ? 'anonymous' : undefined}
                                    onLoad={
                                      isLiveTrack
                                        ? (e) => {
                                            if (e.currentTarget.naturalWidth <= 120) {
                                              onThumbnailError();
                                            }
                                          }
                                        : undefined
                                    }
                                    onError={isLiveTrack ? onThumbnailError : undefined}
                                    alt={track.title}
                                    draggable={false}
                                    className={`w-full h-full object-cover transition-transform duration-700 ${
                                      isLiveTrack && isPlaying ? 'scale-[1.03]' : 'scale-100'
                                    }`}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-12 h-12 text-[#F5F7FA]/25" />
                                  </div>
                                )}

                                {/* Floating Top-Left Corner Status Pill */}
                                <div className="absolute top-2.5 left-2.5 glass-popover px-2.5 py-0.5 rounded-full flex items-center gap-1.5 pointer-events-none">
                                  {isLiveTrack && (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        isPlaying ? 'bg-emerald-400' : 'bg-[#F5F7FA]/45'
                                      }`}
                                    />
                                  )}
                                  <span className="font-mono-num text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#F5F7FA]">
                                    {badgeText}
                                  </span>
                                </div>

                                {/* Floating Top-Right Corner Card Flip Button (Desktop only; mobile uses unified Lyrics pill) */}
                                {isCenter && isLiveTrack && (
                                  <button
                                    type="button"
                                    data-no-drag="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCardFlipped(true);
                                      triggerHaptic(8);
                                    }}
                                    className="hidden md:flex tactile-icon absolute top-2.5 right-2.5 z-20 glass-popover w-7 h-7 rounded-full items-center justify-center text-[#F5F7FA]/90 hover:text-white hover:scale-105 cursor-pointer"
                                    title="Flip card for live synced lyrics"
                                    aria-label="Flip card for live synced lyrics"
                                  >
                                    <RotateCw className="w-3.5 h-3.5" strokeWidth={2} />
                                  </button>
                                )}

                                {/* Tap-Again-to-Play Overlay */}
                                {isCenter && !isLiveTrack && (
                                  <div className="absolute inset-0 bg-[#0B0E12]/48 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 transition-opacity">
                                    <div className="w-12 h-12 rounded-full glass-play-ring flex items-center justify-center group-hover:scale-105 transition-transform">
                                      {canControl ? (
                                        <Play className="w-5 h-5 text-[#0C1015] fill-current ml-0.5" />
                                      ) : (
                                        <Send className="w-4 h-4 text-[#0C1015]" />
                                      )}
                                    </div>
                                    <span className="glass-popover px-2.5 py-0.5 rounded-full text-[10.5px] font-medium text-[#F5F7FA]">
                                      {canControl ? 'Tap to play' : 'Tap to suggest'}
                                    </span>
                                  </div>
                                )}

                                {/* Live Track Buffering Pill */}
                                {isCenter && isLiveTrack && isBuffering && !showAutoplayOverlay && (
                                  <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 glass-popover px-3 py-1 rounded-full flex items-center gap-1.5 z-20">
                                    <Loader2 className="w-3 h-3 text-[#F5F7FA] animate-spin" />
                                    <span className="text-[10px] font-medium text-[#F5F7FA] whitespace-nowrap">
                                      Syncing…
                                    </span>
                                  </div>
                                )}

                                {/* Live Track Paused Overlay */}
                                {isCenter &&
                                  isLiveTrack &&
                                  !isPlaying &&
                                  !isBuffering &&
                                  !showAutoplayOverlay &&
                                  videoId && (
                                    <div className="absolute inset-0 bg-[#0B0E12]/32 flex items-center justify-center z-10">
                                      <div className="w-12 h-12 rounded-full glass-play-ring flex items-center justify-center">
                                        <Play className="w-5 h-5 text-[#0C1015] fill-current ml-0.5" />
                                      </div>
                                    </div>
                                  )}

                                {/* Browser Autoplay Unlock Overlay */}
                                {isCenter && isLiveTrack && showAutoplayOverlay && (
                                  <button
                                    type="button"
                                    data-no-drag="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUnlockAudio();
                                    }}
                                    className="absolute inset-0 z-30 bg-[#0B0E12]/80 backdrop-blur-xl flex flex-col items-center justify-center gap-2 px-4 text-center cursor-pointer hover:bg-[#0B0E12]/74 transition-colors"
                                  >
                                    <div className="w-11 h-11 rounded-full glass-cta flex items-center justify-center">
                                      <Volume2 className="w-5 h-5" />
                                    </div>
                                    <div>
                                      <p className="text-xs font-semibold text-[#F5F7FA]">Tap to Join Audio</p>
                                      <p className="text-[10.5px] text-[#F5F7FA]/60 mt-0.5">
                                        Syncs live with room
                                      </p>
                                    </div>
                                  </button>
                                )}
                              </div>

                              {/* Tight Title, Artist & Attribution Footer */}
                              <div className="mt-2.5 flex-1 min-h-0 flex flex-col justify-between px-0.5">
                                <div className="min-w-0">
                                  <p className="text-[14px] sm:text-[15px] font-semibold tracking-[-0.02em] text-[#F5F7FA] truncate leading-snug">
                                    {track.title}
                                  </p>
                                  <p className="text-[11.5px] text-[#F5F7FA]/55 truncate mt-0.5">
                                    {track.author}
                                  </p>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <BrandMark className="w-3.5 h-3.5 text-[#F5F7FA] shrink-0 opacity-85" />
                                    <span className="text-[10.5px] font-medium text-[#F5F7FA]/55 truncate">
                                      {track.addedBy ? `via ${track.addedBy}` : 'Sangeetkar'}
                                    </span>
                                  </div>

                                  {isCenter && isLiveTrack ? (
                                    <button
                                      type="button"
                                      data-no-drag="true"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (typeof window !== 'undefined' && window.innerWidth < 768) {
                                          onToggleLyrics();
                                        } else {
                                          setCardFlipped(true);
                                        }
                                        triggerHaptic(8);
                                      }}
                                      className="text-[10.5px] font-medium text-[#F5F7FA]/65 hover:text-[#F5F7FA] flex items-center gap-1 px-2 py-0.5 rounded-full hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
                                      title="View live synced lyrics"
                                    >
                                      <Mic2 className="w-3 h-3" />
                                      <span>Lyrics</span>
                                    </button>
                                  ) : (
                                    track.durationText && (
                                      <span className="font-mono-num text-[10px] text-[#F5F7FA]/40 shrink-0">
                                        {track.durationText}
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* BACK FACE: SPACIOUS LIVE SYNCED LYRICS ON DARK FROSTED GLASS */}
                            {isCenter && isLiveTrack && (
                              <div className="flip-face flip-face-back spatial-monolith flex flex-col overflow-hidden">
                                <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-white/[0.07] shrink-0">
                                  <div className="min-w-0">
                                    <p className="text-[13.5px] font-semibold text-white truncate leading-snug">
                                      {track.title}
                                    </p>
                                    <p className="text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                                      {track.author}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      data-no-drag="true"
                                      onClick={() => {
                                        setCardFlipped(false);
                                        onToggleLyrics();
                                      }}
                                      className="tactile-icon w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer"
                                      title="Expand Cinema Lyrics"
                                      aria-label="Expand full-stage lyrics"
                                    >
                                      <Maximize2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      data-no-drag="true"
                                      onClick={() => {
                                        setCardFlipped(false);
                                        triggerHaptic(8);
                                      }}
                                      className="glass-pill px-3 py-1 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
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
                                    variant="card"
                                    canControl={canControl}
                                    onSeek={onSeek}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {/* ======================== REQUESTS 3D DECK CARDS ======================== */}
                  {deckMode === 'requests' &&
                    visibleRequestCards.map(({ slot, idx, suggestion }) => {
                      const isCenter = slot === 0;
                      const isHovered = hoveredKey === suggestion.id;
                      const slotStyle = getSlotStyle(slot, isHovered, false);
                      const hasVoted = Boolean(identity && suggestion.votes.includes(identity.id));
                      const isSuggester = Boolean(
                        identity && identity.id === suggestion.suggestedBy.userId
                      );

                      return (
                        <div
                          key={suggestion.id}
                          style={slotStyle}
                          onMouseEnter={() => !isCenter && setHoveredKey(suggestion.id)}
                          onMouseLeave={() => setHoveredKey(null)}
                          onClick={() => {
                            if (Date.now() < suppressClickUntilRef.current) return;
                            if (!isCenter) {
                              setRequestIndex(idx);
                              triggerHaptic(8);
                            }
                          }}
                          className={`spatial-card-slot ${
                            isCenter ? 'spatial-monolith' : 'spatial-monolith-wing cursor-pointer'
                          } absolute inset-0 rounded-[24px] sm:rounded-[26px] p-3 sm:p-3.5 flex flex-col overflow-hidden ${
                            Math.abs(slot) === 2 ? 'hidden sm:flex' : 'flex'
                          }`}
                        >
                          <div className="relative w-full aspect-square rounded-[16px] sm:rounded-[18px] overflow-hidden bg-[#12171F] ring-1 ring-white/[0.1] shrink-0">
                            {suggestion.thumbnail ? (
                              <img
                                src={suggestion.thumbnail}
                                alt={suggestion.title}
                                className="w-full h-full object-cover"
                                draggable={false}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <ListMusic className="w-12 h-12 text-[#F5F7FA]/25" />
                              </div>
                            )}

                            <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
                              <span className="glass-popover px-2 py-0.5 rounded-full text-[9.5px] font-semibold text-[#F5F7FA] flex items-center gap-1">
                                {suggestion.kind === 'playlist' && (
                                  <ListMusic className="w-3 h-3" />
                                )}
                                <span>
                                  {suggestion.kind === 'playlist'
                                    ? `${suggestion.tracks.length} tracks`
                                    : 'Request'}
                                </span>
                              </span>

                              <button
                                type="button"
                                data-no-drag="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onVoteSuggestion(suggestion.id);
                                  triggerHaptic(12);
                                }}
                                aria-pressed={hasVoted}
                                className={`tactile-icon px-2 py-0.5 rounded-full font-mono-num text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer ${
                                  hasVoted
                                    ? 'bg-[#F2F5F8] text-[#0C1015]'
                                    : 'glass-popover text-[#F5F7FA]'
                                }`}
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>
                                  {suggestion.votes.length} of {voteThreshold}
                                </span>
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 flex-1 min-h-0 flex flex-col justify-between">
                            <div className="min-w-0">
                              <p className="text-[14px] font-semibold text-[#F5F7FA] truncate leading-snug">
                                {suggestion.title}
                              </p>
                              <p className="text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                                {suggestion.subtitle} · by {suggestion.suggestedBy.username}
                              </p>
                            </div>

                            {isCenter ? (
                              <div
                                data-no-drag="true"
                                className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.08]"
                              >
                                {canControl ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onApproveSuggestion(suggestion.id, false);
                                        triggerHaptic(14);
                                      }}
                                      className="flex-1 py-1.5 px-3 rounded-full text-[11px] font-semibold bg-emerald-400/18 hover:bg-emerald-400/26 text-emerald-200 border border-emerald-400/25 flex items-center justify-center gap-1 transition-colors cursor-pointer"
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
                                        className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] font-medium text-[#F5F7FA] cursor-pointer"
                                      >
                                        Next
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onRejectSuggestion(suggestion.id)}
                                      className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/55 hover:text-rose-300 cursor-pointer"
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
                                      className="flex-1 glass-pill py-1.5 px-3 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <ChevronUp className="w-3.5 h-3.5" />
                                      <span>{hasVoted ? 'Voted' : 'Vote to Queue'}</span>
                                    </button>
                                    {isSuggester && (
                                      <button
                                        type="button"
                                        onClick={() => onRejectSuggestion(suggestion.id)}
                                        className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] text-[#F5F7FA]/60 hover:text-rose-300 cursor-pointer"
                                      >
                                        Withdraw
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            ) : (
                              <p className="text-[10px] text-[#F5F7FA]/45 pt-1.5 border-t border-white/[0.07] truncate">
                                Tap to inspect
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* One-time subtle mobile swipe hint when multiple tracks exist in timeline */}
          {deckMode === 'timeline' && timeline.length > 1 && showMobileSwipeHint && (
            <p className="md:hidden text-[11px] text-[#F5F7FA]/48 text-center pb-1 shrink-0 z-20">
              Swipe cover to peek queue · Tap cover to play
            </p>
          )}

          {/* ================================================================
              BOTTOM PRESENCE ORBIT STRIP (Docked Listener Avatars + Reactions)
              ================================================================ */}
          <div className="flex items-center justify-center gap-2.5 shrink-0 pb-1.5 z-20">
            <button
              type="button"
              onClick={onOpenPeople}
              className="glass-pill relative flex items-center gap-2 pl-2 pr-3 py-1.5 md:py-1 rounded-full cursor-pointer"
              title="View listeners in this room"
            >
              <div className="flex -space-x-2">
                {visibleListeners.map((u) => (
                  <div key={u.socketId || u.id} className="relative">
                    {rippleKey > 0 && (
                      <span
                        key={`${u.id}-${rippleKey}`}
                        aria-hidden="true"
                        className="presence-ripple pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/35"
                      />
                    )}
                    {u.avatar ? (
                      <img
                        src={u.avatar}
                        alt={u.username}
                        className="w-5 h-5 rounded-full object-cover ring-2 ring-[#12171E]"
                      />
                    ) : (
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[8.5px] font-semibold text-white ring-2 ring-[#12171E]"
                        style={{ backgroundColor: u.avatarColor || '#5D7B93' }}
                      >
                        {(u.username || 'L').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                ))}
                {extraListeners > 0 && (
                  <span className="w-5 h-5 rounded-full bg-white/[0.14] text-[8.5px] font-mono-num font-semibold text-[#F5F7FA] flex items-center justify-center ring-2 ring-[#12171E]">
                    +{extraListeners}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-[#F5F7FA]/85 flex items-center gap-1">
                {users.length === 0 && <Users className="w-3 h-3 text-[#F5F7FA]/55" />}
                <span>{users.length} listening</span>
              </span>
            </button>

            <ReactionButton
              isOpen={reactionOpen}
              setIsOpen={setReactionOpen}
              sendReaction={sendReaction}
              popoverRef={popoverRef}
              showLabelOnMobile
            />
          </div>
        </>
      )}
    </section>
  );
};

export default PlayerStage;
