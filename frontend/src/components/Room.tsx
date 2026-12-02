import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FastAverageColor } from 'fast-average-color';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { useFloatingReactions } from './FloatingReactions';
import { useRoomSync } from '../hooks/useRoomSync';
import TopBar from './room/TopBar';
import PlayerStage from './room/PlayerStage';
import PlaybackBar from './room/PlaybackBar';
import Sidebar, { type QueueSubView, type SidebarTab } from './room/Sidebar';
import GuestNameModal from './GuestNameModal';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';
const DEFAULT_PALETTE = { primary: '#7c6bf0', secondary: '#3b6ef5', tertiary: '#c056d8' };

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
 * Derives a vivid, contrast-safe three-stop harmonic ambient palette from raw RGB.
 * Ensures every album cover projects a lush, living chromatic aurora across the room.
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

  let h = 250;
  if (delta > 0.01) {
    if (max === rn) h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / delta + 2) * 60;
    else h = ((rn - gn) / delta + 4) * 60;
  }

  const lRaw = (max + min) / 2;
  const sRaw = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lRaw - 1));

  // If artwork is nearly monochrome, fall back to a cool silver-slate midnight glow
  if (sRaw < 0.06) {
    return { primary: '#7884b8', secondary: '#3d4c7a', tertiary: '#5a6ea8' };
  }

  const s = Math.round(Math.min(86, Math.max(56, sRaw * 114)));
  const l = Math.round(Math.min(60, Math.max(45, lRaw * 100)));
  const h2 = Math.round((h + 36) % 360);
  const h3 = Math.round((h + 324) % 360);
  const l2 = Math.max(38, l - 8);
  const l3 = Math.min(62, l + 4);

  return {
    primary: `hsl(${Math.round(h)} ${s}% ${l}%)`,
    secondary: `hsl(${h2} ${Math.max(48, s - 6)}% ${l2}%)`,
    tertiary: `hsl(${h3} ${Math.max(46, s - 10)}% ${l3}%)`,
  };
}

interface RoomProps {
  roomId: string;
}

const Room: React.FC<RoomProps> = ({ roomId }) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    identity,
    needsNickname,
    discordAuthEnabled,
    directStreamAvailable,
    serverStatus,
    setGuestNickname,
    loginWithDiscord,
  } = useAuth();

  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('queue');
  const [queueView, setQueueView] = useState<QueueSubView>('upnext');
  const [showLyrics, setShowLyrics] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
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

  useEffect(() => {
    recordRecentRoom(roomId);
  }, [roomId]);

  const handleForceDisconnect = useCallback(
    (reason: string) => {
      const msg =
        reason === 'banned'
          ? 'You have been banned from this room.'
          : reason === 'room_deleted'
          ? 'The host ended this listening room.'
          : 'You were removed from the room.';
      showToast(msg, 'warning', 4500);
      navigate('/');
    },
    [navigate, showToast]
  );

  const sync = useRoomSync({
    roomId,
    identity,
    directStreamAvailable,
    onForceDisconnect: handleForceDisconnect,
    onToast: showToast,
  });

  // Mark room chat messages as read while viewing Chat tab
  const isViewingChat = isSidebarOpen && sidebarTab === 'chat';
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

  const activePalette = colorSampleUrl ? ambientPalette : DEFAULT_PALETTE;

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
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      desktopSearchInputRef.current?.focus();
    } else {
      setIsSidebarOpen(true);
      setSidebarTab('queue');
      setTimeout(() => mobileSearchInputRef.current?.focus(), 100);
    }
  }, []);

  const openChat = useCallback(() => {
    setSidebarTab('chat');
    setIsSidebarOpen(true);
    setTimeout(() => chatInputRef.current?.focus(), 80);
  }, []);

  // Auto-focus chat input & type directly whenever the Chat window is open (all shortcuts removed!)
  useEffect(() => {
    if (!isViewingChat || needsNickname || showProfileModal) return;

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
  }, [isViewingChat, needsNickname, showProfileModal]);

  const handleCopyInvite = useCallback(() => {
    navigator.clipboard.writeText(window.location.href);
    showToast('Room invite link copied — send it to friends!', 'success', 2600);
  }, [showToast]);

  const handleLeaveOrDelete = () => {
    if (sync.isHost) {
      if (window.confirm('End this room for everyone?')) {
        sync.deleteRoom();
        navigate('/');
      }
    } else {
      sync.leaveRoom();
      navigate('/');
    }
  };

  const handleOpenPeople = () => {
    setSidebarTab('people');
    setIsSidebarOpen(true);
  };

  const handleMobileOpenSheet = (mode: 'search' | 'queue' | 'chat' | 'people') => {
    if (mode === 'people') {
      setSidebarTab('people');
      setIsSidebarOpen(true);
    } else if (mode === 'chat') {
      setSidebarTab('chat');
      setIsSidebarOpen(true);
      setTimeout(() => chatInputRef.current?.focus(), 120);
    } else if (mode === 'search') {
      setSidebarTab('queue');
      setIsSidebarOpen(true);
      setTimeout(() => mobileSearchInputRef.current?.focus(), 120);
    } else {
      setSidebarTab('queue');
      setIsSidebarOpen(true);
    }
  };

  const activeSuggestionCount = sync.allowGuestControl ? 0 : sync.suggestions.length;

  return (
    <div
      className="ambient-theme-root h-[100dvh] w-full flex flex-col bg-[#07070b] relative overflow-hidden"
      style={
        {
          '--ambient-primary': activePalette.primary,
          '--ambient-secondary': activePalette.secondary,
          '--ambient-tertiary': activePalette.tertiary,
        } as React.CSSProperties
      }
    >
      {/* Living Multi-Layered Animated Chromatic Ambient Atmosphere */}
      <div className="ambient-stage" aria-hidden="true">
        <div ref={ambientVeilRef} className="ambient-parallax-layer">
          {veilLayers.map((layerUrl, idx) => (
            <div
              key={idx}
              className={`ambient-art-veil ${
                thumbnailUrl && activeVeilIdx === idx && layerUrl ? 'is-active' : ''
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
      </div>

      {/* Hidden audio engines managed exclusively by useRoomSync */}
      <audio ref={sync.audioRef} preload="auto" playsInline className="hidden" />
      <div
        ref={sync.ytContainerRef}
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-px h-px opacity-[0.01] pointer-events-none overflow-hidden"
      />

      {/* Top Navigation & Desktop Liquid-Glass Command Search */}
      <TopBar
        roomId={roomId}
        isHost={sync.isHost}
        canControl={sync.canControl}
        allowGuestControl={sync.allowGuestControl}
        queueCount={sync.queue.length}
        suggestionCount={activeSuggestionCount}
        isSidebarOpen={isSidebarOpen}
        isBuffering={sync.isBuffering}
        clockStats={sync.clockStats}
        driftMs={sync.driftMs}
        identity={identity}
        searchInputRef={desktopSearchInputRef}
        onGoHome={() => {
          sync.leaveRoom();
          navigate('/');
        }}
        onCopyInvite={handleCopyInvite}
        onToggleGuestControl={sync.toggleGuestControl}
        onForceResync={sync.forceResync}
        onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
        onOpenProfileModal={() => setShowProfileModal(true)}
        onLeaveOrDelete={handleLeaveOrDelete}
        onAddToQueue={sync.addToQueue}
        onAddBulkToQueue={sync.addBulkToQueue}
        onSuggestTrack={sync.suggestTrack}
        onSuggestPlaylist={sync.suggestPlaylist}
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
        <div className="relative z-30 mt-1 mx-auto px-4 py-1.5 rounded-full glass-pill text-xs text-amber-200/95 flex items-center gap-2 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          <span>Waking up audio server — usually takes 20–30s on first visit…</span>
        </div>
      )}

      {/* Middle Workspace: Centered Stage + Capsule Column + Floating Full-Height Glass Sidebar */}
      <div className="flex-1 min-h-0 w-full flex md:px-6 md:pb-3.5 md:pt-0.5 md:gap-5 overflow-hidden">
        <main className="relative z-20 flex-1 min-w-0 h-full flex flex-col">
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
            onSuggestTrack={sync.suggestTrack}
            onUnlockAudio={sync.unlockAudio}
            onOpenSearch={focusSearch}
            onToggleLyrics={() => setShowLyrics((v) => !v)}
            onOpenPeople={handleOpenPeople}
            onCopyInvite={handleCopyInvite}
            onSeek={sync.seekTo}
            onVoteSuggestion={sync.voteSuggestion}
            onApproveSuggestion={sync.approveSuggestion}
            onRejectSuggestion={sync.rejectSuggestion}
            onParallaxMove={handleParallaxMove}
            onToast={showToast}
          />

          {/* Floating Top-Beam Glass Capsule & Sculpted Transport (razor-aligned with 3D deck!) */}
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
            isSidebarOpen={isSidebarOpen}
            queueCount={sync.queue.length}
            suggestionCount={activeSuggestionCount}
            unreadChatCount={unreadChatCount}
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
            onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
            onVolumeChange={sync.setVolume}
            onToggleMute={sync.toggleMute}
            onForceResync={sync.forceResync}
            onMobileOpenSheet={handleMobileOpenSheet}
          />
        </main>

        <Sidebar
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
          discordAuthEnabled={discordAuthEnabled}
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
          onTogglePlay={sync.togglePlay}
          onPlayTrack={sync.playTrack}
          onAddToQueue={sync.addToQueue}
          onAddBulkToQueue={sync.addBulkToQueue}
          onSuggestTrack={sync.suggestTrack}
          onSuggestPlaylist={sync.suggestPlaylist}
          onVoteSuggestion={sync.voteSuggestion}
          onApproveSuggestion={sync.approveSuggestion}
          onRejectSuggestion={sync.rejectSuggestion}
          onSendChatMessage={sync.sendChatMessage}
          onReactChatMessage={sync.reactToChatMessage}
          onReorderQueue={sync.reorderQueue}
          onRemoveFromQueue={sync.removeFromQueue}
          onClearQueue={sync.clearQueue}
          onKickUser={sync.kickUser}
          onBanUser={sync.banUser}
          onTransferHost={sync.transferHost}
          onLoginDiscord={() => loginWithDiscord(`/room/${roomId}`)}
          onCopyInvite={handleCopyInvite}
          onSeek={sync.seekTo}
          onToggleStageLyrics={() => setShowLyrics((v) => !v)}
          onFocusSearch={focusSearch}
          onToast={showToast}
        />
      </div>

      {/* First-time Guest Nickname Modal */}
      {needsNickname && (
        <GuestNameModal
          title="Pick a nickname to join"
          subtitle={`Joining room ${roomId.toUpperCase()} — saved on this device for future jams.`}
          submitLabel="Join Room"
          discordAuthEnabled={discordAuthEnabled}
          onSubmit={(nickname, color) => {
            setGuestNickname(nickname, color);
          }}
          onDiscordLogin={() => loginWithDiscord(`/room/${roomId}`)}
        />
      )}

      {/* Optional Profile / Nickname Editor Modal */}
      {showProfileModal && identity && (
        <GuestNameModal
          initialName={identity.username}
          initialColor={identity.avatarColor}
          title="Edit your display name"
          subtitle={
            identity.isDiscord
              ? 'Signed in with Discord. You can still update your guest color.'
              : 'Updates live for everyone in the room.'
          }
          submitLabel="Save"
          allowClose
          discordAuthEnabled={discordAuthEnabled && !identity.isDiscord}
          onClose={() => setShowProfileModal(false)}
          onSubmit={(nickname, color) => {
            setGuestNickname(nickname, color);
            sync.updateRoomProfile(nickname, color);
            setShowProfileModal(false);
            showToast('Profile updated', 'success', 2000);
          }}
          onDiscordLogin={() => loginWithDiscord(`/room/${roomId}`)}
        />
      )}
    </div>
  );
};

export default Room;
