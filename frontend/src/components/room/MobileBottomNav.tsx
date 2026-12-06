import React from 'react';
import {
  Disc3,
  Gamepad2,
  ListMusic,
  MessageCircle,
  Pause,
  Play,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ClientGameState, Track } from '../../types/room';

export type MobileTab = 'player' | 'search' | 'queue' | 'chat' | 'games';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  currentTrack: Track | null;
  thumbnailUrl: string | null;
  isPlaying: boolean;
  isMuted: boolean;
  canControl: boolean;
  progress: number;
  duration: number;
  queueCount: number;
  suggestionCount: number;
  unreadChatCount: number;
  gameState: ClientGameState | null;
  isGtsActive: boolean;
  gtsAudioPlaying: boolean;
  mysteryTitle: string;
  mysteryRoundLabel: string;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onReturnToGame: () => void;
}

const NAV_ITEMS: {
  id: MobileTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'player', label: 'Player', icon: Disc3 },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'queue', label: 'Queue', icon: ListMusic },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'games', label: 'Games', icon: Gamepad2 },
];

const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onTabChange,
  currentTrack,
  thumbnailUrl,
  isPlaying,
  isMuted,
  canControl,
  progress,
  duration,
  queueCount,
  suggestionCount,
  unreadChatCount,
  gameState,
  isGtsActive,
  gtsAudioPlaying,
  mysteryTitle,
  mysteryRoundLabel,
  onTogglePlay,
  onToggleMute,
  onReturnToGame,
}) => {
  const hasActiveGame = Boolean(gameState);
  const showMiniBar = activeTab !== 'player' && Boolean(currentTrack || hasActiveGame);
  const progressPct =
    !isGtsActive && duration > 0 ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 0;
  const totalQueueBadge = queueCount + suggestionCount;

  const miniTitle = isGtsActive
    ? mysteryTitle
    : gameState?.type === 'globle'
    ? `Globle · Round ${gameState.roundNumber} of ${gameState.totalRounds}`
    : currentTrack?.title || 'Now Playing';

  const miniSubtitle = isGtsActive
    ? mysteryRoundLabel || 'Tap to return to Guess the Song'
    : gameState?.type === 'globle'
    ? 'Tap to return to game'
    : currentTrack?.author || 'Tap to open player';

  const handleOpenPlayer = () => {
    if (hasActiveGame) {
      onReturnToGame();
    }
    onTabChange('player');
  };

  return (
    <div className="md:hidden shrink-0 z-30 flex flex-col w-full">
      {/* Compact Now Playing / Active Game Mini-Bar when browsing other tabs */}
      {showMiniBar && (
        <div className="px-3 pb-2">
          <div className="frosted-anchor relative overflow-hidden rounded-[18px] px-2.5 py-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenPlayer}
              className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer active:opacity-80"
              aria-label={hasActiveGame ? 'Return to active game' : 'Open full player'}
            >
              <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-white/[0.06] ring-1 ring-white/[0.1] shrink-0 flex items-center justify-center">
                {hasActiveGame && !currentTrack ? (
                  <Gamepad2 className="w-4 h-4 text-emerald-300" />
                ) : isGtsActive ? (
                  <Disc3
                    className={`w-4 h-4 text-[#F5F7FA]/80 ${gtsAudioPlaying ? 'animate-spin' : ''}`}
                    style={{ animationDuration: '5s' }}
                  />
                ) : thumbnailUrl ? (
                  <img
                    src={thumbnailUrl}
                    alt={currentTrack?.title || 'Album art'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-4 h-4 text-[#F5F7FA]/45" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {hasActiveGame && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  )}
                  <p className="text-[12.5px] font-semibold text-[#F5F7FA] truncate leading-snug">
                    {miniTitle}
                  </p>
                </div>
                <p className="text-[11px] text-[#F5F7FA]/58 truncate mt-0.5">{miniSubtitle}</p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasActiveGame ? (
                <>
                  {isGtsActive && (
                    <button
                      type="button"
                      onClick={onToggleMute}
                      className="tactile-icon w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#F5F7FA]/80"
                      aria-label={isMuted ? 'Unmute game audio' : 'Mute game audio'}
                    >
                      {isMuted ? (
                        <VolumeX className="w-4 h-4 text-rose-300" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenPlayer}
                    className="glass-cta h-8 px-3 rounded-full text-[11.5px] font-semibold cursor-pointer"
                  >
                    Return
                  </button>
                </>
              ) : (
                canControl &&
                currentTrack && (
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="glass-play-ring w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                )
              )}
            </div>

            {/* Subtle live track progress hairline */}
            {!isGtsActive && currentTrack && (
              <div
                className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.08]"
                aria-hidden="true"
              >
                <div
                  className="h-full bg-[#F2F5F8] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Labeled 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Mobile room navigation"
        className="mobile-bottom-nav w-full px-2 pt-1.5 pb-[max(0.55rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1 max-w-[460px] mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            const showQueueCount = item.id === 'queue' && totalQueueBadge > 0;
            const showChatUnread = item.id === 'chat' && unreadChatCount > 0 && !isActive;
            const showGameLive = item.id === 'games' && hasActiveGame;
            const showPlayerPlaying =
              item.id === 'player' && !isActive && (isPlaying || hasActiveGame);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-colors cursor-pointer select-none ${
                  isActive
                    ? 'text-[#F5F7FA]'
                    : 'text-[#F5F7FA]/54 active:text-[#F5F7FA]/85'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-all duration-200 ${
                    isActive
                      ? 'bg-white/[0.15] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                      : 'border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-[18px] h-[18px] ${
                      item.id === 'player' && isPlaying && !isGtsActive
                        ? 'animate-spin'
                        : ''
                    }`}
                  />

                  {showQueueCount && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono-num text-[9.5px] font-semibold bg-white/[0.18] border border-white/[0.2] text-[#F5F7FA] flex items-center justify-center">
                      {totalQueueBadge > 99 ? '99+' : totalQueueBadge}
                    </span>
                  )}

                  {showChatUnread && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono-num text-[9.5px] font-semibold bg-[#F2F5F8] text-[#0C1015] flex items-center justify-center">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}

                  {showGameLive && (
                    <span className="absolute top-0.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#11161D]" />
                  )}

                  {showPlayerPlaying && !showGameLive && (
                    <span className="absolute top-0.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                </span>

                <span
                  className={`text-[10.5px] leading-none tracking-[-0.01em] ${
                    isActive ? 'font-semibold text-[#F5F7FA]' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default React.memo(MobileBottomNav);
