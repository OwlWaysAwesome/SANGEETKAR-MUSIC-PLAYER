import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FastAverageColor } from 'fast-average-color';
import { ChevronRight, Gamepad2 } from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { useFloatingReactions } from './FloatingReactions';
import { useRoomSync } from '../hooks/useRoomSync';
import { useGameSync } from '../hooks/useGameSync';
import TopBar from './room/TopBar';
import PlayerStage from './room/PlayerStage';
import PlaybackBar from './room/PlaybackBar';
import Sidebar, { type QueueSubView, type SidebarTab } from './room/Sidebar';
import MobileBottomNav, { type MobileTab } from './room/MobileBottomNav';
import MobileSearchView from './room/MobileSearchView';
import MobilePeopleSheet from './room/MobilePeopleSheet';
import LeaveRoomModal from './room/LeaveRoomModal';
import MiniPlayerBar from './room/MiniPlayerBar';
import GlobleBoard from './games/GlobleBoard';
import GuessTheSongBoard from './games/GuessTheSongBoard';
import GuestNameModal from './GuestNameModal';
import type { Track } from '../types/room';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';
const DEFAULT_PALETTE = { primary: '#24303d', secondary: '#182029', tertiary: '#202a35' };

function recordRecentRoom(roomId: string) {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    const existing: string[] = raw ? JSON.parse(raw) : [];
    const normalized = roomId.trim().toLowerCase();
    const updated = [normalized, ...existing.filter((r) => r !== normalized)].slice(0, 5);
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

/**
 * Derives an ultra-subtle, low-saturation dark mineral ambient palette from raw RGB.
 * Gently echoes active album art without ever turning bright, neon, or purple-washed.
 */
function buildAmbientPalette(
  r: number,
  g: number,
  b: number
): { primary: string; secondary: string; tertiary: string } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 210;
  if (delta > 0.01) {
    if (max === rn) h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / delta + 2) * 60;
    else h = ((rn - gn) / delta + 4) * 60;
  }

  const lRaw = (max + min) / 2;
  const sRaw = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lRaw - 1));

  // If artwork is nearly monochrome, stay in calm graphite-slate obsidian
  if (sRaw < 0.06) {
    return { primary: '#24303d', secondary: '#182029', tertiary: '#202a35' };
  }

  const s = Math.round(Math.min(28, Math.max(14, sRaw * 32)));
  const l = Math.round(Math.min(24, Math.max(16, 17 + lRaw * 6)));
  const h2 = Math.round((h + 24) % 360);
  const h3 = Math.round((h + 336) % 360);
  const l2 = Math.max(13, l - 4);
  const l3 = Math.min(26, l + 2);

  return {
    primary: `hsl(${Math.round(h)} ${s}% ${l}%)`,
    secondary: `hsl(${h2} ${Math.max(12, s - 4)}% ${l2}%)`,
    tertiary: `hsl(${h3} ${Math.max(12, s - 6)}% ${l3}%)`,
  };
}

interface RoomProps {
  roomId: string;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onExpand?: () => void;
  onRoomClosed?: () => void;
}

const Room: React.FC<RoomProps> = ({
  roomId,
  isMinimized = false,
  onMinimize,
  onExpand,
  onRoomClosed,
}) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    identity,
    needsNickname,
    directStreamAvailable,
    serverStatus,
    setGuestNickname,
  } = useAuth();

  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('queue');
  const [mobileTab, setMobileTab] = useState<MobileTab>('player');
  const [mobilePeopleOpen, setMobilePeopleOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [queueView, setQueueView] = useState<QueueSubView>('upnext');
  const [showLyrics, setShowLyrics] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [isPeekingDeck, setIsPeekingDeck] = useState(false);
  const [maskMediaMetadata, setMaskMediaMetadata] = useState(false);
  const [musicVolumeScale, setMusicVolumeScale] = useState(1);
  const [failedThumbVideoId, setFailedThumbVideoId] = useState<string | null>(null);
  const [ambientPalette, setAmbientPalette] = useState(DEFAULT_PALETTE);
  const [veilLayers, setVeilLayers] = useState<[string | null, string | null]>([null, null]);
  const [activeVeilIdx, setActiveVeilIdx] = useState<0 | 1>(0);
  const [readChatCount, setReadChatCount] = useState(0);

  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const ambientVeilRef = useRef<HTMLDivElement | null>(null);
  const activeVeilIdxRef = useRef<0 | 1>(0);
  const currentVeilUrlRef = useRef<string | null>(null);
  const prevGameTypeRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    recordRecentRoom(roomId);
  }, [roomId]);

  const exitToLobby = useCallback(() => {
    if (onRoomClosed) {
      onRoomClosed();
    } else {
      navigate('/');
    }
  }, [navigate, onRoomClosed]);

  const handleForceDisconnect = useCallback(
    (reason: string) => {
      const msg =
        reason === 'banned'
          ? 'You have been banned from this room.'
          : reason === 'room_deleted'
          ? 'The host ended this listening room.'
          : 'You were removed from the room.';
      showToast(msg, 'warning', 4500);
      exitToLobby();
    },
    [exitToLobby, showToast]
  );

  const sync = useRoomSync({
    roomId,
    identity,
    directStreamAvailable,
    maskMediaMetadata,
    volumeScale: musicVolumeScale,
    onForceDisconnect: handleForceDisconnect,
    onToast: showToast,
  });

  const game = useGameSync({
    roomId,
    volume: sync.volume,
    isMuted: sync.isMuted,
    onToast: showToast,
  });

  useEffect(() => {
    setMaskMediaMetadata(game.isGtsMasked);
  }, [game.isGtsMasked]);

  // Smoothly duck background room music while any game is active (never cuts abruptly when game starts)
  const shouldDuckMusic = Boolean(game.gameState);
  useEffect(() => {
    setMusicVolumeScale(shouldDuckMusic ? 0.25 : 1);
  }, [shouldDuckMusic]);

  // Automatically reveal the game board when a new game starts or switches mode
  useEffect(() => {
    const nextType = game.gameState?.type ?? null;
    if (nextType && nextType !== prevGameTypeRef.current) {
      setIsPeekingDeck(false);
      setShowLyrics(false);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsSidebarOpen(false);
        setMobileTab('player');
        setMobilePeopleOpen(false);
      }
    }
    if (!nextType) {
      setIsPeekingDeck(false);
    }
    prevGameTypeRef.current = nextType;
  }, [game.gameState?.type]);

  // Mark room chat messages as read while viewing Chat tab (desktop sidebar or mobile Chat tab)
  const isViewingChat =
    !isMinimized &&
    (isMobileViewport ? mobileTab === 'chat' : isSidebarOpen && sidebarTab === 'chat');
  useEffect(() => {
    if (isViewingChat) {
      setReadChatCount(sync.messages.length);
    }
  }, [isViewingChat, sync.messages.length]);

  const unreadChatCount = isViewingChat
    ? 0
    : Math.max(0, sync.messages.length - readChatCount);

  const {
    reactions,
    isOpen: reactionOpen,
    setIsOpen: setReactionOpen,
    sendReaction,
    popoverRef,
  } = useFloatingReactions(roomId, identity?.username);

  const thumbnailError = Boolean(sync.videoId && failedThumbVideoId === sync.videoId);
  const thumbnailUrl = sync.videoId
    ? thumbnailError
      ? sync.currentTrack?.thumbnail || `https://img.youtube.com/vi/${sync.videoId}/hqdefault.jpg`
      : `https://img.youtube.com/vi/${sync.videoId}/maxresdefault.jpg`
    : sync.currentTrack?.thumbnail || null;

  // CORS-safe backend proxy URL guarantees FastAverageColor ALWAYS extracts true cover colors!
  const colorSampleUrl = sync.videoId
    ? `${BACKEND_URL}/api/thumbnail/${sync.videoId}`
    : sync.currentTrack?.thumbnail || null;

  const isGtsActive = Boolean(
    game.gameState &&
      game.gameState.type === 'guess_the_song' &&
      game.gameState.phase !== 'finished'
  );
  const showGameBoard = Boolean(game.gameState && !isPeekingDeck);

  // Neutral dark mineral atmosphere during Guess the Song so blurred art never spoils anything
  const activePalette =
    colorSampleUrl && !game.isGtsMasked ? ambientPalette : DEFAULT_PALETTE;

  // Dynamic two-stop ambient chromatic extraction from active album cover
  useEffect(() => {
    if (!colorSampleUrl) {
      setAmbientPalette(DEFAULT_PALETTE);
      return;
    }
    const fac = new FastAverageColor();
    let cancelled = false;
    fac
      .getColorAsync(colorSampleUrl, {
        algorithm: 'dominant',
        crossOrigin: 'anonymous',
        ignoredColor: [
          [0, 0, 0, 255, 22],
          [255, 255, 255, 255, 22],
        ],
      })
      .then((color) => {
        if (!cancelled && color?.value) {
          const [r, g, b] = color.value;
          setAmbientPalette(buildAmbientPalette(r, g, b));
        }
      })
      .catch(() => {
        if (!cancelled) setAmbientPalette(DEFAULT_PALETTE);
      });
    return () => {
      cancelled = true;
      fac.destroy();
    };
  }, [colorSampleUrl]);

  // Dual-buffer smooth opacity crossfade for blurred album-art backdrop (eliminates background-image pop!)
  useEffect(() => {
    if (!thumbnailUrl) {
      currentVeilUrlRef.current = null;
      return;
    }
    if (thumbnailUrl === currentVeilUrlRef.current) return;
    currentVeilUrlRef.current = thumbnailUrl;

    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let committed = false;

    const commitSwap = () => {
      if (cancelled || committed) return;
      committed = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);

      const nextIdx: 0 | 1 = activeVeilIdxRef.current === 0 ? 1 : 0;
      setVeilLayers((prev) =>
        nextIdx === 0 ? [thumbnailUrl, prev[1]] : [prev[0], thumbnailUrl]
      );
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (cancelled) return;
          activeVeilIdxRef.current = nextIdx;
          setActiveVeilIdx(nextIdx);
        });
      });
    };

    const img = new Image();
    img.onload = commitSwap;
    img.onerror = commitSwap;
    img.src = thumbnailUrl;
    if (img.complete) {
      commitSwap();
    } else {
      fallbackTimer = setTimeout(commitSwap, 450);
    }

    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (raf1 !== null) cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [thumbnailUrl]);

  const handleParallaxMove = useCallback((nx: number, ny: number) => {
    const veil = ambientVeilRef.current;
    if (!veil) return;
    veil.style.setProperty('--bg-x', `${(-nx * 24).toFixed(2)}px`);
    veil.style.setProperty('--bg-y', `${(-ny * 18).toFixed(2)}px`);
  }, []);

  const focusSearch = useCallback(() => {
    if (isGtsActive) {
      showToast('Adding songs is disabled while playing Guess the Song.', 'warning', 2600);
      return;
    }
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      desktopSearchInputRef.current?.focus();
    } else {
      setMobilePeopleOpen(false);
      setMobileTab('search');
      setTimeout(() => mobileSearchInputRef.current?.focus(), 100);
    }
  }, [isGtsActive, showToast]);

  const guardedAddToQueue = useCallback(
    (track: Track, playNext?: boolean) => {
      if (isGtsActive) {
        showToast('Adding songs is disabled while playing Guess the Song.', 'warning', 2600);
        return;
      }
      sync.addToQueue(track, playNext);
    },
    [isGtsActive, showToast, sync]
  );

  const guardedAddBulkToQueue = useCallback(
    (tracks: Track[]) => {
      if (isGtsActive) {
        showToast('Adding songs is disabled while playing Guess the Song.', 'warning', 2600);
        return;
      }
      sync.addBulkToQueue(tracks);
    },
    [isGtsActive, showToast, sync]
  );

  const guardedSuggestTrack = useCallback(
    (track: Track) => {
      if (isGtsActive) {
        showToast('Suggesting songs is disabled while playing Guess the Song.', 'warning', 2600);
        return;
      }
      sync.suggestTrack(track);
    },
    [isGtsActive, showToast, sync]
  );

  const guardedSuggestPlaylist = useCallback(
    (title: string, tracks: Track[]) => {
      if (isGtsActive) {
        showToast('Suggesting songs is disabled while playing Guess the Song.', 'warning', 2600);
        return;
      }
      sync.suggestPlaylist(title, tracks);
    },
    [isGtsActive, showToast, sync]
  );

  const guardedVoteSuggestion = useCallback(
    (suggestionId: string) => {
      if (isGtsActive) {
        showToast('Voting on song requests is paused during Guess the Song.', 'warning', 2600);
        return;
      }
      sync.voteSuggestion(suggestionId);
    },
    [isGtsActive, showToast, sync]
  );

  const guardedApproveSuggestion = useCallback(
    (suggestionId: string, playNext?: boolean) => {
      if (isGtsActive) {
        showToast('Approving song requests is disabled during Guess the Song.', 'warning', 2600);
        return;
      }
      sync.approveSuggestion(suggestionId, playNext);
    },
    [isGtsActive, showToast, sync]
  );

  const openChat = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobilePeopleOpen(false);
      setMobileTab('chat');
      setTimeout(() => chatInputRef.current?.focus(), 100);
    } else {
      setSidebarTab('chat');
      setIsSidebarOpen(true);
      setTimeout(() => chatInputRef.current?.focus(), 80);
    }
  }, []);

  // Auto-focus chat input & type directly whenever the Chat window is open (paused when a game board or modal is active or player is minimized)
  useEffect(() => {
    if (isMinimized || !isViewingChat || showGameBoard || needsNickname || showProfileModal || showLeaveModal) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Only auto-capture printable characters (ignore navigation/modifier keys)
      if (e.key.length !== 1) return;

      const target = e.target as HTMLElement | null;
      const isAlreadyTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isAlreadyTyping) return;

      const input = chatInputRef.current;
      if (input) {
        // Focusing during keydown without preventDefault lets the browser insert this first keystroke directly!
        input.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMinimized, isViewingChat, showGameBoard, needsNickname, showProfileModal, showLeaveModal]);

  const handleCopyInvite = useCallback(() => {
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    navigator.clipboard.writeText(inviteUrl);
    showToast('Room invite link copied. Send it to friends!', 'success', 2600);
  }, [roomId, showToast]);

  const handleOpenLeaveModal = useCallback(() => {
    setShowLeaveModal(true);
  }, []);

  const handleMinimize = useCallback(() => {
    setShowLeaveModal(false);
    if (onMinimize) {
      onMinimize();
    } else {
      navigate('/');
    }
  }, [navigate, onMinimize]);

  const handleConfirmLeave = useCallback(() => {
    setShowLeaveModal(false);
    sync.leaveRoom();
    exitToLobby();
  }, [exitToLobby, sync]);

  const handleConfirmEndRoom = useCallback(() => {
    setShowLeaveModal(false);
    sync.deleteRoom();
    exitToLobby();
  }, [exitToLobby, sync]);

  const handleOpenPeople = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobilePeopleOpen(true);
    } else {
      setSidebarTab('people');
      setIsSidebarOpen(true);
    }
  }, []);

  const handleMobileTabChange = useCallback((tab: MobileTab) => {
    setMobilePeopleOpen(false);
    setMobileTab(tab);
  }, []);

  const handleMobileOpenSheet = (mode: 'search' | 'queue' | 'chat' | 'people' | 'games') => {
    if (mode === 'people') {
      setMobilePeopleOpen(true);
    } else if (mode === 'search') {
      setMobileTab('search');
      if (!isGtsActive) {
        setTimeout(() => mobileSearchInputRef.current?.focus(), 100);
      }
    } else {
      setMobileTab(mode);
    }
  };

  const activeSuggestionCount = sync.allowGuestControl ? 0 : sync.suggestions.length;
  const leaderboardLeaderId =
    game.leaderboard.length > 0 && game.leaderboard[0].totalScore > 0
      ? game.leaderboard[0].userId
      : null;
  const mysteryTitle =
    game.gameState?.type === 'guess_the_song' &&
    game.gameState.phase === 'reveal' &&
    game.gameState.revealTrack
      ? game.gameState.revealTrack.title
      : 'Mystery Track Playing';
  const mysteryRoundLabel =
    game.gameState?.type === 'guess_the_song'
      ? game.gameState.phase === 'reveal' && game.gameState.revealTrack
        ? `${game.gameState.revealTrack.artist} · Round ${game.gameState.roundIndex} of ${game.gameState.totalRounds}`
        : game.gameState.phase === 'countdown'
        ? `${game.gameState.poolLabel} · Starting soon`
        : game.gameState.roundIndex > 0
        ? `${game.gameState.poolLabel} · Round ${game.gameState.roundIndex} of ${game.gameState.totalRounds}`
        : `Loading ${game.gameState.poolLabel}`
      : '';

  return (
    <>
      {/* Hidden audio engines ALWAYS mounted in stable top-level positions so minimizing never interrupts audio */}
      <audio ref={sync.audioRef} preload="auto" playsInline className="hidden" />
      <audio ref={game.gameAudioRef} preload="auto" playsInline className="hidden" />
      <audio ref={game.preloadAudioRef} preload="auto" playsInline muted className="hidden" />
      <div
        ref={sync.ytContainerRef}
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-px h-px opacity-[0.01] pointer-events-none overflow-hidden"
      />

      {isMinimized ? (
        <MiniPlayerBar
          roomId={roomId}
          currentTrack={sync.currentTrack}
          thumbnailUrl={thumbnailUrl}
          isPlaying={sync.isPlaying}
          isMuted={sync.isMuted}
          canControl={sync.canControl}
          listenerCount={sync.users.length}
          gameState={game.gameState}
          isGtsActive={isGtsActive}
          gtsAudioPlaying={game.gtsAudioPlaying}
          mysteryTitle={mysteryTitle}
          mysteryRoundLabel={mysteryRoundLabel}
          onTogglePlay={sync.togglePlay}
          onToggleMute={sync.toggleMute}
          onExpand={() => onExpand?.()}
          onRequestLeave={handleOpenLeaveModal}
        />
      ) : (
        <div
          className="ambient-theme-root h-[100dvh] w-full flex flex-col bg-[#0B0E12] text-[#F5F7FA] relative overflow-hidden"
          style={
            {
              '--ambient-primary': activePalette.primary,
              '--ambient-secondary': activePalette.secondary,
              '--ambient-tertiary': activePalette.tertiary,
            } as React.CSSProperties
          }
        >
          {/* Calm Dark Mineral Obsidian Atmosphere with Ultra-Subtle Album-Art Tinting */}
          <div className="ambient-stage" aria-hidden="true">
            <div ref={ambientVeilRef} className="ambient-parallax-layer">
              {veilLayers.map((layerUrl, idx) => (
                <div
                  key={idx}
                  className={`ambient-art-veil ${
                    !game.isGtsMasked && thumbnailUrl && activeVeilIdx === idx && layerUrl
                      ? 'is-active'
                      : ''
                  }`}
                  style={layerUrl ? { backgroundImage: `url(${layerUrl})` } : undefined}
                />
              ))}
              <div className={`ambient-aurora ${!sync.isPlaying ? 'is-paused' : ''}`}>
                <div
                  className="ambient-orb ambient-orb-1"
                  style={{ backgroundColor: activePalette.primary }}
                />
                <div
                  className="ambient-orb ambient-orb-2"
                  style={{ backgroundColor: activePalette.secondary }}
                />
                <div
                  className="ambient-orb ambient-orb-3"
                  style={{ backgroundColor: activePalette.tertiary }}
                />
              </div>
            </div>
            <div className="ambient-vignette" />
            <div className="mist-grain" />
          </div>

          {/* Top Navigation & Desktop Frosted Command Search */}
          <TopBar
            roomId={roomId}
            isHost={sync.isHost}
            canControl={sync.canControl}
            allowGuestControl={sync.allowGuestControl}
            isSongAddingLocked={isGtsActive}
            queueCount={sync.queue.length}
            suggestionCount={activeSuggestionCount}
            listenerCount={sync.users.length}
            isSidebarOpen={isSidebarOpen}
            isBuffering={sync.isBuffering}
            clockStats={sync.clockStats}
            driftMs={sync.driftMs}
            identity={identity}
            searchInputRef={desktopSearchInputRef}
            onGoHome={handleOpenLeaveModal}
            onMinimize={handleMinimize}
            onCopyInvite={handleCopyInvite}
            onToggleGuestControl={sync.toggleGuestControl}
            onForceResync={sync.forceResync}
            onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
            onOpenPeople={handleOpenPeople}
            onOpenProfileModal={() => setShowProfileModal(true)}
            onLeaveOrDelete={handleOpenLeaveModal}
            onAddToQueue={guardedAddToQueue}
            onAddBulkToQueue={guardedAddBulkToQueue}
            onSuggestTrack={guardedSuggestTrack}
            onSuggestPlaylist={guardedSuggestPlaylist}
            onAfterSearchAction={() => {
              setSidebarTab('queue');
              setQueueView('upnext');
            }}
            onAfterSuggestAction={() => {
              setIsSidebarOpen(true);
              setSidebarTab('queue');
              setQueueView('requests');
            }}
            onToast={showToast}
          />

          {/* Free-tier server wake-up pill (only visible while backend cold-starts) */}
          {serverStatus === 'waking' && !sync.clockStats.connected && (
            <div className="relative z-30 mt-1 mx-auto max-w-[calc(100%-2rem)] px-3.5 py-1.5 rounded-full frosted-anchor text-[11.5px] sm:text-xs font-medium text-amber-200/90 flex items-center gap-2 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="truncate">Waking audio server (20 to 30s on first visit)…</span>
            </div>
          )}

          {/* Middle Workspace: Centered Stage (Vinyl Deck or Live Game Board) + Playback Dock + Floating Airy Glass Sidebar */}
          <div className="flex-1 min-h-0 w-full flex md:px-6 md:pb-4 md:pt-1 md:gap-5 overflow-hidden">
            <main className="relative z-20 flex-1 min-w-0 h-full flex flex-col">
              {/* Desktop always shows Stage + PlaybackBar; Mobile shows them on the 'player' tab */}
              <div
                className={`${
                  mobileTab === 'player' ? 'flex' : 'hidden md:flex'
                } flex-1 min-h-0 w-full flex-col`}
              >
                {showGameBoard && game.gameState?.type === 'globle' ? (
                  <GlobleBoard
                    game={game.gameState}
                    canControl={sync.canControl}
                    duplicateNotice={game.duplicateNotice}
                    onSubmitGuess={game.submitGlobleGuess}
                    onRevealAnswer={game.revealGloble}
                    onNextCountry={game.nextGlobleCountry}
                    onBackToDeck={() => setIsPeekingDeck(true)}
                    onEndGame={game.endGame}
                  />
                ) : showGameBoard && game.gameState?.type === 'guess_the_song' ? (
                  <GuessTheSongBoard
                    game={game.gameState}
                    identity={identity}
                    users={sync.users}
                    canControl={sync.canControl}
                    audioPlaying={game.gtsAudioPlaying}
                    autoplayBlocked={game.gtsAudioAutoplayBlocked}
                    lastGuessFeedback={game.lastGtsGuessFeedback}
                    lastChoiceFeedback={game.lastGtsChoiceFeedback}
                    onUnlockAudio={game.unlockGameAudio}
                    onSubmitGuess={game.submitGtsGuess}
                    onSubmitChoice={game.submitGtsChoice}
                    onSkipRound={game.skipGtsRound}
                    onPlayAgain={(opts) => game.startGuessTheSong(opts)}
                    onBackToDeck={() => setIsPeekingDeck(true)}
                    onEndGame={game.endGame}
                  />
                ) : (
                  <div className="relative flex-1 min-h-0 w-full flex flex-col">
                    {game.gameState && isPeekingDeck && (
                      <div className="absolute top-1 left-3 sm:left-6 z-30">
                        <button
                          type="button"
                          onClick={() => setIsPeekingDeck(false)}
                          className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Gamepad2 className="w-3.5 h-3.5 text-emerald-300" />
                          <span>
                            Return to {game.gameState.type === 'globle' ? 'Globle' : 'Guess the Song'}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#F5F7FA]/65" />
                        </button>
                      </div>
                    )}

                    <PlayerStage
                      currentTrack={sync.currentTrack}
                      videoId={sync.videoId}
                      thumbnailUrl={thumbnailUrl}
                      onThumbnailError={() => setFailedThumbVideoId(sync.videoId)}
                      queue={sync.queue}
                      history={sync.history}
                      suggestions={sync.suggestions}
                      voteThreshold={sync.voteThreshold}
                      identity={identity}
                      isPlaying={sync.isPlaying}
                      isBuffering={sync.isBuffering}
                      autoplayBlocked={sync.autoplayBlocked}
                      roomStatus={sync.roomStatus}
                      canControl={sync.canControl}
                      allowGuestControl={sync.allowGuestControl}
                      isSongAddingLocked={isGtsActive}
                      showLyrics={showLyrics}
                      progress={sync.progress}
                      duration={sync.duration}
                      users={sync.users}
                      reactions={reactions}
                      reactionOpen={reactionOpen}
                      setReactionOpen={setReactionOpen}
                      sendReaction={sendReaction}
                      popoverRef={popoverRef}
                      onTogglePlay={sync.togglePlay}
                      onPlayTrack={sync.playTrack}
                      onPlayNext={sync.playNext}
                      onPlayPrevious={sync.playPrevious}
                      onSuggestTrack={guardedSuggestTrack}
                      onUnlockAudio={sync.unlockAudio}
                      onOpenSearch={focusSearch}
                      onToggleLyrics={() => setShowLyrics((v) => !v)}
                      onOpenPeople={handleOpenPeople}
                      onCopyInvite={handleCopyInvite}
                      onSeek={sync.seekTo}
                      onVoteSuggestion={guardedVoteSuggestion}
                      onApproveSuggestion={guardedApproveSuggestion}
                      onRejectSuggestion={sync.rejectSuggestion}
                      onParallaxMove={handleParallaxMove}
                      onToast={showToast}
                    />
                  </div>
                )}

                {/* Floating Dark Satin Frosted Playback Dock (Masks smoothly into Mystery Track Equalizer during Guess the Song) */}
                <PlaybackBar
                  currentTrack={sync.currentTrack}
                  videoId={sync.videoId}
                  thumbnailUrl={thumbnailUrl}
                  isPlaying={sync.isPlaying}
                  isBuffering={sync.isBuffering}
                  canControl={sync.canControl}
                  progress={sync.progress}
                  duration={sync.duration}
                  bufferedEnd={sync.bufferedEnd}
                  volume={sync.volume}
                  isMuted={sync.isMuted}
                  loopMode={sync.loopMode}
                  isShuffle={sync.isShuffle}
                  showLyrics={showLyrics}
                  queueCount={sync.queue.length}
                  suggestionCount={activeSuggestionCount}
                  unreadChatCount={unreadChatCount}
                  hasActiveGame={Boolean(game.gameState)}
                  isPeekingDeck={isPeekingDeck}
                  isMysteryAudioActive={isGtsActive}
                  mysteryAudioPlaying={game.gtsAudioPlaying}
                  mysteryTitle={mysteryTitle}
                  mysteryRoundLabel={mysteryRoundLabel}
                  clockStats={sync.clockStats}
                  canGoPrevious={sync.history.length > 0}
                  canGoNext={Boolean(sync.currentTrack || sync.queue.length > 0)}
                  isUserSeekingRef={sync.isUserSeekingRef}
                  onProgressPreview={sync.setProgress}
                  onSeekCommit={sync.seekTo}
                  onTogglePlay={sync.togglePlay}
                  onPlayPrevious={sync.playPrevious}
                  onPlayNext={sync.playNext}
                  onCycleLoop={sync.cycleLoopMode}
                  onToggleShuffle={sync.toggleShuffle}
                  onToggleLyrics={() => setShowLyrics((v) => !v)}
                  onOpenChat={openChat}
                  onVolumeChange={sync.setVolume}
                  onToggleMute={sync.toggleMute}
                  onForceResync={sync.forceResync}
                  onMobileOpenSheet={handleMobileOpenSheet}
                />
              </div>

              {/* Mobile-Only Dedicated Search & Link Import Tab */}
              {mobileTab === 'search' && (
                <MobileSearchView
                  inputRef={mobileSearchInputRef}
                  canControl={sync.canControl}
                  identity={identity}
                  disabled={isGtsActive}
                  onAddToQueue={guardedAddToQueue}
                  onAddBulkToQueue={guardedAddBulkToQueue}
                  onSuggestTrack={guardedSuggestTrack}
                  onSuggestPlaylist={guardedSuggestPlaylist}
                  onAfterPlaylistImport={() => {
                    setQueueView('upnext');
                    setMobileTab('queue');
                  }}
                  onAfterSuggest={() => {
                    setQueueView('requests');
                    setMobileTab('queue');
                  }}
                  onToast={showToast}
                />
              )}

              {/* Mobile-Only Full-Height Queue / Chat / Games Tab Views */}
              {(mobileTab === 'queue' || mobileTab === 'chat' || mobileTab === 'games') && (
                <Sidebar
                  variant="mobile-tab"
                  isOpen
                  activeTab={mobileTab}
                  onTabChange={(nextTab) => {
                    if (nextTab === 'queue' || nextTab === 'chat' || nextTab === 'games') {
                      setMobileTab(nextTab);
                    }
                  }}
                  queueView={queueView}
                  onQueueViewChange={setQueueView}
                  onClose={() => setMobileTab('player')}
                  mobileSearchInputRef={mobileSearchInputRef}
                  chatInputRef={chatInputRef}
                  isHost={sync.isHost}
                  canControl={sync.canControl}
                  allowGuestControl={sync.allowGuestControl}
                  identity={identity}
                  currentTrack={sync.currentTrack}
                  isPlaying={sync.isPlaying}
                  progress={sync.progress}
                  duration={sync.duration}
                  showStageLyrics={showLyrics}
                  queue={sync.queue}
                  history={sync.history}
                  suggestions={sync.suggestions}
                  messages={sync.messages}
                  unreadChatCount={unreadChatCount}
                  voteThreshold={sync.voteThreshold}
                  users={sync.users}
                  gameState={game.gameState}
                  gameLeaderboard={game.leaderboard}
                  leaderboardLeaderId={leaderboardLeaderId}
                  isGtsMasked={isGtsActive}
                  isPeekingDeck={isPeekingDeck}
                  onReturnToGame={() => {
                    setIsPeekingDeck(false);
                    setMobileTab('player');
                  }}
                  onStartGloble={() => {
                    game.startGloble();
                    setMobileTab('player');
                  }}
                  onStartGuessTheSong={(opts) => {
                    game.startGuessTheSong(opts);
                    setMobileTab('player');
                  }}
                  onEndGame={game.endGame}
                  onTogglePlay={sync.togglePlay}
                  onPlayTrack={sync.playTrack}
                  onAddToQueue={guardedAddToQueue}
                  onAddBulkToQueue={guardedAddBulkToQueue}
                  onSuggestTrack={guardedSuggestTrack}
                  onSuggestPlaylist={guardedSuggestPlaylist}
                  onVoteSuggestion={guardedVoteSuggestion}
                  onApproveSuggestion={guardedApproveSuggestion}
                  onRejectSuggestion={sync.rejectSuggestion}
                  onSendChatMessage={sync.sendChatMessage}
                  onReactChatMessage={sync.reactToChatMessage}
                  onReorderQueue={sync.reorderQueue}
                  onRemoveFromQueue={sync.removeFromQueue}
                  onClearQueue={sync.clearQueue}
                  onKickUser={sync.kickUser}
                  onBanUser={sync.banUser}
                  onTransferHost={sync.transferHost}
                  onCopyInvite={handleCopyInvite}
                  onSeek={sync.seekTo}
                  onToggleStageLyrics={() => setShowLyrics((v) => !v)}
                  onFocusSearch={focusSearch}
                  onToast={showToast}
                />
              )}
            </main>

            {/* Desktop Floating Right Glass Sidebar (100% untouched on >=768px) */}
            <Sidebar
              variant="desktop"
              isOpen={isSidebarOpen}
              activeTab={sidebarTab}
              onTabChange={setSidebarTab}
              queueView={queueView}
              onQueueViewChange={setQueueView}
              onClose={() => setIsSidebarOpen(false)}
              mobileSearchInputRef={mobileSearchInputRef}
              chatInputRef={chatInputRef}
              isHost={sync.isHost}
              canControl={sync.canControl}
              allowGuestControl={sync.allowGuestControl}
              identity={identity}
              currentTrack={sync.currentTrack}
              isPlaying={sync.isPlaying}
              progress={sync.progress}
              duration={sync.duration}
              showStageLyrics={showLyrics}
              queue={sync.queue}
              history={sync.history}
              suggestions={sync.suggestions}
              messages={sync.messages}
              unreadChatCount={unreadChatCount}
              voteThreshold={sync.voteThreshold}
              users={sync.users}
              gameState={game.gameState}
              gameLeaderboard={game.leaderboard}
              leaderboardLeaderId={leaderboardLeaderId}
              isGtsMasked={isGtsActive}
              isPeekingDeck={isPeekingDeck}
              onReturnToGame={() => setIsPeekingDeck(false)}
              onStartGloble={() => {
                game.startGloble();
                setSidebarTab('games');
              }}
              onStartGuessTheSong={(opts) => {
                game.startGuessTheSong(opts);
                setSidebarTab('games');
              }}
              onEndGame={game.endGame}
              onTogglePlay={sync.togglePlay}
              onPlayTrack={sync.playTrack}
              onAddToQueue={guardedAddToQueue}
              onAddBulkToQueue={guardedAddBulkToQueue}
              onSuggestTrack={guardedSuggestTrack}
              onSuggestPlaylist={guardedSuggestPlaylist}
              onVoteSuggestion={guardedVoteSuggestion}
              onApproveSuggestion={guardedApproveSuggestion}
              onRejectSuggestion={sync.rejectSuggestion}
              onSendChatMessage={sync.sendChatMessage}
              onReactChatMessage={sync.reactToChatMessage}
              onReorderQueue={sync.reorderQueue}
              onRemoveFromQueue={sync.removeFromQueue}
              onClearQueue={sync.clearQueue}
              onKickUser={sync.kickUser}
              onBanUser={sync.banUser}
              onTransferHost={sync.transferHost}
              onCopyInvite={handleCopyInvite}
              onSeek={sync.seekTo}
              onToggleStageLyrics={() => setShowLyrics((v) => !v)}
              onFocusSearch={focusSearch}
              onToast={showToast}
            />
          </div>

          {/* Mobile-Only Labeled 5-Tab Bottom Navigation Bar + Compact Now Playing Mini-Bar */}
          <MobileBottomNav
            activeTab={mobileTab}
            onTabChange={handleMobileTabChange}
            currentTrack={sync.currentTrack}
            thumbnailUrl={thumbnailUrl}
            isPlaying={sync.isPlaying}
            isMuted={sync.isMuted}
            canControl={sync.canControl}
            progress={sync.progress}
            duration={sync.duration}
            queueCount={sync.queue.length}
            suggestionCount={activeSuggestionCount}
            unreadChatCount={unreadChatCount}
            gameState={game.gameState}
            isGtsActive={isGtsActive}
            gtsAudioPlaying={game.gtsAudioPlaying}
            mysteryTitle={mysteryTitle}
            mysteryRoundLabel={mysteryRoundLabel}
            onTogglePlay={sync.togglePlay}
            onToggleMute={sync.toggleMute}
            onReturnToGame={() => setIsPeekingDeck(false)}
          />

          {/* Mobile-Only Swipe-to-Dismiss People & Invite Sheet */}
          <MobilePeopleSheet
            isOpen={mobilePeopleOpen}
            onClose={() => setMobilePeopleOpen(false)}
            roomId={roomId}
            users={sync.users}
            identity={identity}
            isHost={sync.isHost}
            allowGuestControl={sync.allowGuestControl}
            leaderboardLeaderId={leaderboardLeaderId}
            onCopyInvite={handleCopyInvite}
            onTransferHost={sync.transferHost}
            onKickUser={sync.kickUser}
            onBanUser={sync.banUser}
            onToast={showToast}
          />

          {/* First-time Guest Nickname Modal */}
          {needsNickname && (
            <GuestNameModal
              title="Pick a nickname to join"
              subtitle={`Joining room ${roomId.toUpperCase()}. Saved on this device for future sessions.`}
              submitLabel="Join Room"
              onSubmit={(nickname, color) => {
                setGuestNickname(nickname, color);
              }}
            />
          )}

          {/* Optional Profile & Nickname Editor Modal */}
          {showProfileModal && identity && (
            <GuestNameModal
              initialName={identity.username}
              initialColor={identity.avatarColor}
              title="Update your nickname"
              subtitle="Updates live for everyone in the room."
              submitLabel="Save"
              allowClose
              onClose={() => setShowProfileModal(false)}
              onSubmit={(nickname, color) => {
                setGuestNickname(nickname, color);
                sync.updateRoomProfile(nickname, color);
                setShowProfileModal(false);
                showToast('Profile updated', 'success', 2000);
              }}
            />
          )}
        </div>
      )}

      {/* Confirmation Popup when attempting to leave or end the room */}
      {showLeaveModal && (
        <LeaveRoomModal
          roomId={roomId}
          isHost={sync.isHost}
          hasOtherListeners={sync.users.length > 1}
          isMinimized={isMinimized}
          onStay={() => setShowLeaveModal(false)}
          onMinimize={handleMinimize}
          onExpand={
            onExpand
              ? () => {
                  setShowLeaveModal(false);
                  onExpand();
                }
              : undefined
          }
          onLeave={handleConfirmLeave}
          onEndRoom={handleConfirmEndRoom}
        />
      )}
    </>
  );
};

export default Room;
