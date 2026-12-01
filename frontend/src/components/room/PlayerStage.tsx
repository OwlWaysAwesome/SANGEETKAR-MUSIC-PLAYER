import React from 'react';
import { Disc3, Loader2, Play, Plus, Volume2 } from 'lucide-react';
import LyricsPanel from '../LyricsPanel';
import { ReactionOverlay, type FloatingReaction } from '../FloatingReactions';
import type { Track } from '../../types/room';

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
  reactions: FloatingReaction[];
  onTogglePlay: () => void;
  onUnlockAudio: () => void;
  onOpenSearch: () => void;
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
  reactions,
  onTogglePlay,
  onUnlockAudio,
  onOpenSearch,
}) => {
  const showAutoplayOverlay = Boolean(videoId && roomStatus === 'playing' && autoplayBlocked);

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative z-10 py-3 sm:py-5">
      <ReactionOverlay reactions={reactions} />

      {!currentTrack && !videoId ? (
        /* Clean Empty Room State */
        <div className="flex flex-col items-center text-center max-w-sm px-6">
          <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-3xl studio-surface flex items-center justify-center mb-6 relative">
            <div className="artwork-aura opacity-40" />
            <Disc3 className="w-12 h-12 sm:w-14 sm:h-14 text-white/25" strokeWidth={1.4} />
          </div>
          <h2 className="font-display text-3xl sm:text-4xl text-[#f4f1ea] tracking-tight">
            The room is quiet
          </h2>
          <p className="text-sm text-[#9a9790] mt-2 leading-relaxed">
            Search any song or paste a Spotify, YouTube, or Apple Music link to start listening together.
          </p>
          {canControl && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="mt-6 px-5 py-2.5 rounded-full bg-[#f4f1ea] text-[#0a0a0c] text-sm font-semibold flex items-center gap-2 hover:bg-white active:scale-[0.98] transition-all"
            >
              <Plus className="w-4 h-4" />
              Add first track
            </button>
          )}
        </div>
      ) : (
        /* Album Artwork <-> Synced Lyrics 3D Flip Card */
        <div className="w-full max-w-[300px] sm:max-w-[370px] lg:max-w-[420px] aspect-square perspective-1000 mx-auto">
          <div
            className={`relative w-full h-full transition-transform duration-700 ease-out transform-style-3d ${
              showLyrics ? 'rotate-y-180' : ''
            }`}
          >
            {/* FRONT FACE: Album Artwork */}
            <div
              className={`absolute inset-0 backface-hidden rounded-2xl ${
                canControl && !showLyrics ? 'cursor-pointer' : ''
              }`}
              onClick={canControl && !showLyrics && !showAutoplayOverlay ? onTogglePlay : undefined}
            >
              <div
                className={`artwork-aura rounded-3xl ${
                  isPlaying ? 'scale-105 opacity-75' : 'scale-95 opacity-35'
                }`}
              />

              <div className="relative w-full h-full rounded-2xl overflow-hidden border border-white/10 shadow-[0_24px_70px_rgba(0,0,0,0.65)] bg-[#141418]">
                {thumbnailUrl ? (
                  <img
                    src={thumbnailUrl}
                    crossOrigin="anonymous"
                    onError={onThumbnailError}
                    alt={currentTrack?.title || 'Album art'}
                    className={`w-full h-full object-cover transition-transform duration-700 ${
                      isPlaying ? 'scale-[1.03]' : 'scale-100'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Disc3 className="w-20 h-20 text-white/15" />
                  </div>
                )}

                {/* Buffering indicator */}
                {isBuffering && !showAutoplayOverlay && (
                  <div className="absolute inset-0 bg-black/45 backdrop-blur-[3px] flex flex-col items-center justify-center gap-2.5 z-20">
                    <Loader2 className="w-9 h-9 text-[#f4f1ea] animate-spin" />
                    <span className="text-xs font-medium tracking-wide text-white/80">
                      Buffering audio…
                    </span>
                  </div>
                )}

                {/* Paused subtle play cue */}
                {!isPlaying && !isBuffering && !showAutoplayOverlay && videoId && (
                  <div className="absolute inset-0 bg-black/25 flex items-center justify-center z-10 transition-opacity">
                    <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center">
                      <Play className="w-7 h-7 text-[#f4f1ea] fill-current ml-0.5" />
                    </div>
                  </div>
                )}

                {/* Browser autoplay unlock overlay */}
                {showAutoplayOverlay && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnlockAudio();
                    }}
                    className="absolute inset-0 z-30 bg-black/75 backdrop-blur-md flex flex-col items-center justify-center gap-3 px-6 text-center cursor-pointer hover:bg-black/70 transition-colors"
                  >
                    <div className="w-16 h-16 rounded-full bg-[#f4f1ea] text-[#0a0a0c] flex items-center justify-center shadow-lg">
                      <Volume2 className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-base font-semibold text-[#f4f1ea]">Tap to Join Audio</p>
                      <p className="text-xs text-white/60 mt-1">
                        Your browser requires one tap to sync live playback
                      </p>
                    </div>
                  </button>
                )}
              </div>
            </div>

            {/* BACK FACE: Synced Lyrics */}
            <div className="absolute inset-0 backface-hidden rotate-y-180 studio-panel rounded-2xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
              <LyricsPanel currentTrack={currentTrack} progress={progress} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PlayerStage;
