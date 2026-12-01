import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FastAverageColor } from 'fast-average-color';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { useFloatingReactions } from './FloatingReactions';
import { useRoomSync } from '../hooks/useRoomSync';
import TopBar from './room/TopBar';
import PlayerStage from './room/PlayerStage';
import PlaybackBar from './room/PlaybackBar';
import Sidebar from './room/Sidebar';
import GuestNameModal from './GuestNameModal';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';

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
    serverStatus,
    setGuestNickname,
    loginWithDiscord,
  } = useAuth();

  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [showLyrics, setShowLyrics] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [failedThumbVideoId, setFailedThumbVideoId] = useState<string | null>(null);
  const [extractedColor, setExtractedColor] = useState('#e5a94c');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
    onForceDisconnect: handleForceDisconnect,
    onToast: showToast,
  });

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
      ? `https://img.youtube.com/vi/${sync.videoId}/hqdefault.jpg`
      : `https://img.youtube.com/vi/${sync.videoId}/maxresdefault.jpg`
    : null;

  const dominantColor = thumbnailUrl ? extractedColor : '#e5a94c';

  // Tasteful ambient color extraction from album art
  useEffect(() => {
    if (!thumbnailUrl) return;
    const fac = new FastAverageColor();
    let cancelled = false;
    fac
      .getColorAsync(thumbnailUrl, { algorithm: 'dominant', crossOrigin: 'anonymous' })
      .then((color) => {
        if (!cancelled && color?.hex) setExtractedColor(color.hex);
      })
      .catch(() => {
        if (!cancelled) setExtractedColor('#e5a94c');
      });
    return () => {
      cancelled = true;
      fac.destroy();
    };
  }, [thumbnailUrl]);

  // Global keyboard shortcuts (Space, Left/Right seek, Up/Down volume, M mute, L lyrics, / or Cmd+K search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSidebarOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        sync.togglePlay();
      } else if (e.key === 'ArrowRight' && sync.canControl) {
        e.preventDefault();
        sync.seekTo(Math.min(sync.duration || sync.progress + 5, sync.progress + 5));
      } else if (e.key === 'ArrowLeft' && sync.canControl) {
        e.preventDefault();
        sync.seekTo(Math.max(0, sync.progress - 5));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        sync.setVolume(sync.volume + 5);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        sync.setVolume(sync.volume - 5);
      } else if (e.key.toLowerCase() === 'm') {
        sync.toggleMute();
      } else if (e.key.toLowerCase() === 'l') {
        setShowLyrics((v) => !v);
      } else if (e.key === '/') {
        e.preventDefault();
        setIsSidebarOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 60);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sync]);

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(window.location.href);
    showToast('Room invite link copied — send it to friends!', 'success', 2600);
  };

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

  const handleOpenSearch = () => {
    setIsSidebarOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 80);
  };

  return (
    <div
      className="h-[100dvh] w-full flex bg-[#0a0a0c] relative overflow-hidden"
      style={{ '--theme-color': dominantColor } as React.CSSProperties}
    >
      <div className="ambient-backdrop" />
      <div className="surface-grain" />

      {/* Hidden HTML5 audio element managed exclusively by useRoomSync */}
      <audio ref={sync.audioRef} preload="auto" playsInline className="hidden" />

      {/* Main Stage Column */}
      <main className="flex-1 min-w-0 h-full flex flex-col p-4 sm:p-6 lg:p-8 relative z-10">
        <TopBar
          roomId={roomId}
          isHost={sync.isHost}
          allowGuestControl={sync.allowGuestControl}
          listenerCount={sync.users.length}
          queueCount={sync.queue.length}
          isSidebarOpen={isSidebarOpen}
          isBuffering={sync.isBuffering}
          clockStats={sync.clockStats}
          driftMs={sync.driftMs}
          identity={identity}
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
        />

        {/* Free-tier server wake-up banner (only visible while backend cold-starts) */}
        {serverStatus === 'waking' && !sync.clockStats.connected && (
          <div className="mt-3 mx-auto px-4 py-2 rounded-full studio-surface text-xs text-amber-200/90 flex items-center gap-2 z-20">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            Waking up audio server — usually takes 20–30s on first visit…
          </div>
        )}

        <PlayerStage
          currentTrack={sync.currentTrack}
          videoId={sync.videoId}
          thumbnailUrl={thumbnailUrl}
          onThumbnailError={() => setFailedThumbVideoId(sync.videoId)}
          isPlaying={sync.isPlaying}
          isBuffering={sync.isBuffering}
          autoplayBlocked={sync.autoplayBlocked}
          roomStatus={sync.roomStatus}
          canControl={sync.canControl}
          showLyrics={showLyrics}
          progress={sync.progress}
          reactions={reactions}
          onTogglePlay={sync.togglePlay}
          onUnlockAudio={sync.unlockAudio}
          onOpenSearch={handleOpenSearch}
        />

        <PlaybackBar
          currentTrack={sync.currentTrack}
          videoId={sync.videoId}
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
          canGoPrevious={sync.history.length > 0}
          canGoNext={Boolean(sync.currentTrack || sync.queue.length > 0)}
          isUserSeekingRef={sync.isUserSeekingRef}
          reactionOpen={reactionOpen}
          setReactionOpen={setReactionOpen}
          sendReaction={sendReaction}
          popoverRef={popoverRef}
          onProgressPreview={sync.setProgress}
          onSeekCommit={sync.seekTo}
          onTogglePlay={sync.togglePlay}
          onPlayPrevious={sync.playPrevious}
          onPlayNext={sync.playNext}
          onCycleLoop={sync.cycleLoopMode}
          onToggleShuffle={sync.toggleShuffle}
          onToggleLyrics={() => setShowLyrics((v) => !v)}
          onVolumeChange={sync.setVolume}
          onToggleMute={sync.toggleMute}
        />
      </main>

      {/* Right Rail / Mobile Slide-Over Sidebar */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        searchInputRef={searchInputRef}
        isHost={sync.isHost}
        canControl={sync.canControl}
        identity={identity}
        discordAuthEnabled={discordAuthEnabled}
        currentTrack={sync.currentTrack}
        isPlaying={sync.isPlaying}
        queue={sync.queue}
        history={sync.history}
        users={sync.users}
        onTogglePlay={sync.togglePlay}
        onPlayTrack={sync.playTrack}
        onAddToQueue={sync.addToQueue}
        onAddBulkToQueue={sync.addBulkToQueue}
        onReorderQueue={sync.reorderQueue}
        onRemoveFromQueue={sync.removeFromQueue}
        onClearQueue={sync.clearQueue}
        onKickUser={sync.kickUser}
        onBanUser={sync.banUser}
        onLoginDiscord={() => loginWithDiscord(`/room/${roomId}`)}
        onToast={showToast}
      />

      {/* First-time Guest Nickname Modal (never shown again once saved in localStorage) */}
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
