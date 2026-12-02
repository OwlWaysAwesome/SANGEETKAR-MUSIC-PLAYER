import React, { useRef } from 'react';
import {
  Disc3,
  Link2,
  Loader2,
  Mic2,
  Minimize2,
  Play,
  Plus,
  Users,
  Volume2,
} from 'lucide-react';
import LyricsPanel from '../LyricsPanel';
import { ReactionButton, ReactionOverlay, type FloatingReaction } from '../FloatingReactions';
import type { RoomUser, Track } from '../../types/room';

interface PlayerStageProps {
  currentTrack: Track | null;
  videoId: string | null;
  thumbnailUrl: string | null;
  onThumbnailError: () => void;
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
  onUnlockAudio: () => void;
  onOpenSearch: () => void;
  onToggleLyrics: () => void;
  onOpenPeople: () => void;
  onCopyInvite: () => void;
  onSeek: (sec: number) => void;
}

const PlayerStage: React.FC<PlayerStageProps> = ({
  currentTrack,
  videoId,
  thumbnailUrl,
  onThumbnailError,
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
  onUnlockAudio,
  onOpenSearch,
  onToggleLyrics,
  onOpenPeople,
  onCopyInvite,
  onSeek,
}) => {
  const artworkRef = useRef<HTMLDivElement>(null);
  const showAutoplayOverlay = Boolean(videoId && roomStatus === 'playing' && autoplayBlocked);

  const handleArtworkMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = artworkRef.current;
    if (!el || e.pointerType !== 'mouse') return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const ry = (x - 0.5) * 9;
    const rx = (0.5 - y) * 9;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };

  const handleArtworkLeave = () => {
    const el = artworkRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '24%');
  };

  const visibleListeners = users.slice(0, 4);
  const extraListeners = Math.max(0, users.length - visibleListeners.length);

  return (
    <section className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative z-10 px-5 sm:px-6 md:px-8 py-2">
      <ReactionOverlay reactions={reactions} />

      {/* ================================================================
          EMPTY ROOM STATE
          ================================================================ */}
      {!currentTrack && !videoId ? (
        <div className="flex flex-col items-center text-center max-w-md px-4">
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 rounded-[32px] glass-panel flex items-center justify-center mb-7">
            <div
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center ring-1 ring-white/15"
              style={{
                background:
                  'radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ambient-primary) 34%, transparent), rgba(10,11,18,0.6))',
              }}
            >
              <Disc3 className="w-8 h-8 sm:w-10 sm:h-10 text-white/65" strokeWidth={1.5} />
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#f5f6fa] text-balance">
            The room is quiet
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mt-2.5 max-w-[320px] leading-relaxed">
            {canControl
              ? 'Search any track or paste a Spotify, YouTube, or Apple Music link to start listening together.'
              : 'Suggest a track or paste a playlist link — room votes or the host will kick off the music.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-7">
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
      ) : showLyrics ? (
        /* ================================================================
           FULL-STAGE CINEMA LYRICS VIEW (Desktop & Mobile)
           ================================================================ */
        <div className="w-full max-w-3xl h-full min-h-0 flex flex-col glass-panel rounded-[26px] overflow-hidden">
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
              <span>Artwork</span>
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
        /* ================================================================
           HERO NOW PLAYING STAGE (Desktop Editorial Split + Mobile Full-Bleed)
           ================================================================ */
        <div className="w-full max-w-4xl mx-auto flex flex-col lg:flex-row items-center justify-center gap-5 sm:gap-7 lg:gap-12">
          {/* Sculpted Liquid-Glass Artwork Frame */}
          <div className="w-[min(80vw,332px)] sm:w-[330px] lg:w-[clamp(280px,38vh,400px)] aspect-square shrink-0">
            <div
              ref={artworkRef}
              onPointerMove={handleArtworkMove}
              onPointerLeave={handleArtworkLeave}
              onClick={canControl && !showAutoplayOverlay ? onTogglePlay : undefined}
              className={`artwork-frame w-full h-full rounded-[24px] sm:rounded-[28px] overflow-hidden bg-[#10121c] select-none transition-[transform,opacity] duration-500 ${
                canControl && !showAutoplayOverlay ? 'cursor-pointer' : ''
              } ${isPlaying ? 'scale-100' : 'scale-[0.96]'}`}
            >
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  crossOrigin="anonymous"
                  onLoad={(e) => {
                    // YouTube returns a 120x90 grey stub with HTTP 200 when maxresdefault is missing
                    if (e.currentTarget.naturalWidth <= 120) {
                      onThumbnailError();
                    }
                  }}
                  onError={onThumbnailError}
                  alt={currentTrack?.title || 'Album art'}
                  className={`w-full h-full object-cover transition-all duration-700 ${
                    isPlaying ? 'scale-[1.02] brightness-100' : 'scale-100 brightness-90'
                  }`}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Disc3 className="w-20 h-20 text-white/15" />
                </div>
              )}

              {/* Subtle Glass Buffering Pill (keeps artwork visible!) */}
              {isBuffering && !showAutoplayOverlay && (
                <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 glass-popover px-3.5 py-1.5 rounded-full flex items-center gap-2 z-20">
                  <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
                  <span className="text-[11px] font-medium tracking-wide text-white/90 whitespace-nowrap">
                    Syncing audio…
                  </span>
                </div>
              )}

              {/* Subtle Paused Center Play Glass Disc */}
              {!isPlaying && !isBuffering && !showAutoplayOverlay && videoId && (
                <div className="absolute inset-0 bg-black/18 flex items-center justify-center z-10">
                  <div className="w-15 h-15 rounded-full glass-play-ring flex items-center justify-center">
                    <Play className="w-6 h-6 text-white fill-current ml-0.5" />
                  </div>
                </div>
              )}

              {/* Browser Autoplay Unlock Gate */}
              {showAutoplayOverlay && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUnlockAudio();
                  }}
                  className="absolute inset-0 z-30 bg-black/72 backdrop-blur-xl flex flex-col items-center justify-center gap-3 px-6 text-center cursor-pointer hover:bg-black/65 transition-colors"
                >
                  <div className="w-15 h-15 rounded-full glass-cta flex items-center justify-center">
                    <Volume2 className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-white">Tap to Join Audio</p>
                    <p className="text-xs text-white/65 mt-1 leading-relaxed">
                      One tap unlocks synced live playback
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* DESKTOP Track Metadata & Live Room Presence Column */}
          <div className="hidden md:flex flex-col items-center lg:items-start text-center lg:text-left min-w-0 max-w-md flex-1">
            {/* Live Playback State + Attribution */}
            <div className="flex items-center gap-2.5 mb-3">
              <span className="flex items-end gap-[2.5px] h-3" aria-hidden="true">
                <span
                  className={`w-[2.5px] h-full rounded-full eq-bar ${!isPlaying ? 'eq-paused' : ''}`}
                  style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 72%, #ffffff)' }}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-2 ${!isPlaying ? 'eq-paused' : ''}`}
                  style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 72%, #ffffff)' }}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-3 ${!isPlaying ? 'eq-paused' : ''}`}
                  style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 72%, #ffffff)' }}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-4 ${!isPlaying ? 'eq-paused' : ''}`}
                  style={{ backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 72%, #ffffff)' }}
                />
              </span>
              <span className="text-xs font-medium text-[var(--ink-secondary)]">
                {isBuffering ? 'Syncing stream' : isPlaying ? 'Playing in sync' : 'Paused'}
                {currentTrack?.addedBy ? (
                  <span className="text-[var(--ink-tertiary)]"> · via {currentTrack.addedBy}</span>
                ) : null}
              </span>
            </div>

            <h1 className="text-2xl lg:text-3xl xl:text-[36px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#f5f6fa] text-balance line-clamp-2 w-full">
              {currentTrack?.title}
            </h1>

            <p className="text-base xl:text-lg text-[var(--ink-secondary)] mt-2 truncate max-w-full">
              {currentTrack?.author}
            </p>

            {/* Social Room Presence & Quick Stage Controls */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 mt-6">
              {users.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenPeople}
                  className="glass-pill pl-2 pr-3 py-1.5 rounded-full flex items-center gap-2 cursor-pointer"
                  title="View everyone listening in this room"
                >
                  <div className="flex -space-x-2">
                    {visibleListeners.map((u) =>
                      u.avatar ? (
                        <img
                          key={u.socketId || u.id}
                          src={u.avatar}
                          alt={u.username}
                          className="w-6 h-6 rounded-full object-cover ring-2 ring-[#0c0d16]"
                        />
                      ) : (
                        <span
                          key={u.socketId || u.id}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white ring-2 ring-[#0c0d16]"
                          style={{ backgroundColor: u.avatarColor || '#6c7cf0' }}
                        >
                          {(u.username || 'L').slice(0, 1).toUpperCase()}
                        </span>
                      )
                    )}
                    {extraListeners > 0 && (
                      <span className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center font-mono-num text-[10px] text-white ring-2 ring-[#0c0d16]">
                        +{extraListeners}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-medium text-white/85">
                    {users.length === 1 ? '1 listening' : `${users.length} listening`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleLyrics}
                className="glass-pill px-3.5 py-2 rounded-full flex items-center gap-2 text-xs font-medium text-white/85 hover:text-white cursor-pointer"
                title="Open full-stage synced lyrics (L)"
              >
                <Mic2 className="w-3.5 h-3.5 text-[var(--ink-tertiary)]" />
                <span>Lyrics</span>
              </button>

              {users.length <= 1 && (
                <button
                  type="button"
                  onClick={onCopyInvite}
                  className="glass-pill px-3.5 py-2 rounded-full flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-white cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Invite</span>
                </button>
              )}
            </div>
          </div>

          {/* MOBILE Track Metadata Strip directly below Artwork */}
          <div className="flex md:hidden items-center justify-between gap-3 w-full max-w-[340px] mt-1">
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-semibold tracking-[-0.025em] text-[#f5f6fa] truncate leading-tight">
                {currentTrack?.title}
              </h1>
              <p className="text-sm text-[var(--ink-secondary)] truncate mt-0.5">
                {currentTrack?.author}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <ReactionButton
                isOpen={reactionOpen}
                setIsOpen={setReactionOpen}
                sendReaction={sendReaction}
                popoverRef={popoverRef}
                align="right"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default PlayerStage;
