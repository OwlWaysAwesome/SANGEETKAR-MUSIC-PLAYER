import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  Compass,
  Disc3,
  Globe,
  Link2,
  Music,
  Play,
  Trophy,
} from 'lucide-react';
import type {
  ClientGameState,
  GameLeaderboardEntry,
  GtsPoolId,
} from '../../types/room';

interface GamesDrawerPanelProps {
  gameState: ClientGameState | null;
  leaderboard: GameLeaderboardEntry[];
  canControl: boolean;
  isPeekingDeck: boolean;
  onReturnToGame: () => void;
  onStartGloble: () => void;
  onStartGuessTheSong: (poolId: GtsPoolId, rounds: number, customUrl?: string) => void;
  onEndGame: () => void;
}

const ROUND_OPTIONS = [5, 10, 15] as const;

const CURATED_POOLS: { id: GtsPoolId; label: string }[] = [
  { id: 'global-hits', label: 'Global Hits' },
  { id: 'bollywood-desi', label: 'Bollywood & Desi' },
  { id: '2000s-throwbacks', label: '2000s Throwbacks' },
  { id: 'hiphop-rnb', label: 'Hip-Hop & R&B' },
  { id: 'indie-chill', label: 'Indie & Chill' },
  { id: 'pop-classics', label: 'Pop Classics' },
  { id: 'custom', label: 'Custom Playlist' },
];

const GamesDrawerPanel: React.FC<GamesDrawerPanelProps> = ({
  gameState,
  leaderboard,
  canControl,
  isPeekingDeck,
  onReturnToGame,
  onStartGloble,
  onStartGuessTheSong,
  onEndGame,
}) => {
  const [gtsExpanded, setGtsExpanded] = useState(false);
  const [selectedPool, setSelectedPool] = useState<GtsPoolId>('global-hits');
  const [selectedRounds, setSelectedRounds] = useState<number>(10);
  const [customUrl, setCustomUrl] = useState('');

  const handleLaunchGts = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canControl) return;
    if (selectedPool === 'custom' && !customUrl.trim()) return;
    onStartGuessTheSong(selectedPool, selectedRounds, customUrl.trim() || undefined);
  };

  // ============================================================================
  // ACTIVE GAME SIDEBAR VIEW
  // ============================================================================
  if (gameState) {
    return (
      <div className="px-3 pb-4 flex flex-col gap-3">
        {isPeekingDeck && (
          <button
            type="button"
            onClick={onReturnToGame}
            className="glass-cta w-full py-2.5 px-4 rounded-2xl text-xs font-semibold flex items-center justify-between cursor-pointer"
          >
            <span>
              Return to {gameState.type === 'globle' ? 'Globle' : 'Guess the Song'}
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        {/* Active Globle: Live-sorted Closest Guesses list */}
        {gameState.type === 'globle' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[#8FA3B8]" />
                <span className="text-xs font-semibold text-[#F5F7FA]">
                  Closest Guesses
                </span>
              </div>
              <span className="font-mono-num text-[11px] text-[#F5F7FA]/50">
                Round {gameState.roundNumber}
              </span>
            </div>

            {gameState.guesses.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-5 text-center">
                <p className="text-xs font-medium text-[#F5F7FA]/80">No guesses yet</p>
                <p className="text-[11px] text-[#F5F7FA]/48 mt-1 leading-relaxed">
                  Type any country below the globe to start narrowing down the hidden nation.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {gameState.guesses.map((g) => (
                  <div
                    key={g.countryCode}
                    className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl border ${
                      g.tier === 'correct'
                        ? 'bg-emerald-400/10 border-emerald-400/30'
                        : 'bg-white/[0.04] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: g.colorHex }}
                      />
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium text-[#F5F7FA] truncate leading-snug">
                          {g.countryName}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {g.guessedBy.avatar ? (
                            <img
                              src={g.guessedBy.avatar}
                              alt={g.guessedBy.username}
                              className="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <span
                              className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-[7px] font-semibold text-white shrink-0"
                              style={{
                                backgroundColor: g.guessedBy.avatarColor || '#5D7B93',
                              }}
                            >
                              {g.guessedBy.username.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="text-[10.5px] text-[#F5F7FA]/52 truncate">
                            {g.guessedBy.username}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`font-mono-num text-[11.5px] font-semibold shrink-0 ${
                        g.tier === 'correct'
                          ? 'text-emerald-300'
                          : g.isAdjacent
                          ? 'text-[#E05245]'
                          : 'text-[#F5F7FA]/82'
                      }`}
                    >
                      {g.tier === 'correct'
                        ? gameState.revealedByGiveUp
                          ? 'Revealed'
                          : 'Found'
                        : g.isAdjacent
                        ? 'Adjacent'
                        : `${g.distanceKm.toLocaleString()} km`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Guess the Song: Live Round Scoreboard + Played Rounds */}
        {gameState.type === 'guess_the_song' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-[#8FA3B8]" />
                <span className="text-xs font-semibold text-[#F5F7FA]">
                  Live Match
                </span>
              </div>
              <span className="font-mono-num text-[11px] text-[#F5F7FA]/55">
                Round {Math.max(1, gameState.roundIndex)} of {gameState.totalRounds}
              </span>
            </div>

            {gameState.playerStatuses.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {[...gameState.playerStatuses]
                  .sort(
                    (a, b) =>
                      (gameState.roundScores[b.userId] || 0) -
                      (gameState.roundScores[a.userId] || 0)
                  )
                  .map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {p.avatar ? (
                          <img
                            src={p.avatar}
                            alt={p.username}
                            className="w-6 h-6 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                          />
                        ) : (
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                            style={{ backgroundColor: p.avatarColor || '#5D7B93' }}
                          >
                            {p.username.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-[12px] font-medium text-[#F5F7FA] truncate">
                            {p.username}
                          </p>
                          <div className="flex items-center gap-1 mt-0.5">
                            {p.solved ? (
                              <span className="text-[10px] text-emerald-300 font-medium flex items-center gap-0.5">
                                <Check className="w-2.5 h-2.5" />
                                <span>
                                  Solved in {((p.solveTimeMs || 0) / 1000).toFixed(1)}s
                                </span>
                              </span>
                            ) : (
                              <>
                                {p.guessedArtist && (
                                  <span className="text-[10px] text-emerald-300/90">
                                    Artist
                                  </span>
                                )}
                                {p.guessedTitle && (
                                  <span className="text-[10px] text-emerald-300/90">
                                    Title
                                  </span>
                                )}
                                {!p.guessedArtist && !p.guessedTitle && (
                                  <span className="text-[10px] text-[#F5F7FA]/45">
                                    Listening
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="font-mono-num text-xs font-semibold text-[#F5F7FA] shrink-0">
                        {(gameState.roundScores[p.userId] || 0).toLocaleString()} pts
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {gameState.roundHistory.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-1">
                <p className="text-[11px] font-medium text-[#F5F7FA]/50 px-1">
                  Revealed Tracks
                </p>
                {[...gameState.roundHistory].reverse().map((r) => (
                  <div
                    key={r.roundIndex}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.035] border border-white/[0.07]"
                  >
                    {r.thumbnail ? (
                      <img
                        src={r.thumbnail}
                        alt={r.title}
                        className="w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                        <Disc3 className="w-3.5 h-3.5 text-[#F5F7FA]/45" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium text-[#F5F7FA] truncate">
                        {r.title}
                      </p>
                      <p className="text-[10.5px] text-[#F5F7FA]/52 truncate">
                        {r.artist}
                      </p>
                    </div>
                    {r.fastestSolver && (
                      <span className="font-mono-num text-[10px] text-emerald-300 shrink-0">
                        {(r.fastestSolver.solveTimeMs / 1000).toFixed(1)}s
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Compact Room Leaderboard */}
        {leaderboard.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]">
            <div className="flex items-center gap-1.5 px-1">
              <Trophy className="w-3.5 h-3.5 text-[#8FA3B8]" />
              <span className="text-xs font-semibold text-[#F5F7FA]">
                Room Leaderboard
              </span>
            </div>
            {leaderboard.slice(0, 6).map((entry, idx) => (
              <div
                key={entry.userId}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.035]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num text-[11px] font-semibold text-[#F5F7FA]/45 w-4">
                    {idx + 1}
                  </span>
                  <span className="text-[12px] font-medium text-[#F5F7FA]/88 truncate">
                    {entry.username}
                  </span>
                </div>
                <span className="font-mono-num text-[11.5px] font-semibold text-[#F5F7FA]">
                  {entry.totalScore.toLocaleString()} pts
                </span>
              </div>
            ))}
          </div>
        )}

        {canControl && (
          <button
            type="button"
            onClick={onEndGame}
            className="glass-pill w-full py-2 rounded-xl text-xs font-medium text-[#F5F7FA]/70 hover:text-rose-200 cursor-pointer mt-1"
          >
            End Active Game
          </button>
        )}
      </div>
    );
  }

  // ============================================================================
  // GAMES LOBBY VIEW (Two Dark Frosted Launch Cards + Compact Leaderboard)
  // ============================================================================
  return (
    <div className="px-3 pb-4 flex flex-col gap-3">
      {!canControl && (
        <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#F5F7FA]/60 leading-relaxed">
          Host Only controls are active. Ask the host to launch a game, and everyone can play together.
        </div>
      )}

      {/* Launch Card 1: Globle */}
      <div className="lobby-satin-card rounded-[20px] p-4 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/[0.06] border border-white/[0.11] flex items-center justify-center text-[#F5F7FA] shrink-0">
            <Globe className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold text-[#F5F7FA] leading-snug">
              Globle
            </h3>
            <p className="text-[11.5px] text-[#F5F7FA]/58 mt-0.5 leading-relaxed">
              Pinpoint the hidden country on a 3D globe using border distance heat clues while music keeps playing.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canControl}
          onClick={onStartGloble}
          className={`w-full py-2.5 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-default ${
            !gtsExpanded ? 'glass-cta' : 'glass-pill text-[#F5F7FA]'
          }`}
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Play Globle</span>
        </button>
      </div>

      {/* Launch Card 2: Guess the Song */}
      <div className="lobby-satin-card rounded-[20px] p-4 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/[0.06] border border-white/[0.11] flex items-center justify-center text-[#F5F7FA] shrink-0">
            <Music className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold text-[#F5F7FA] leading-snug">
              Guess the Song
            </h3>
            <p className="text-[11.5px] text-[#F5F7FA]/58 mt-0.5 leading-relaxed">
              Race to name the artist and title from synchronized 25s clips. Pauses and restores your queue cleanly.
            </p>
          </div>
        </div>

        {!gtsExpanded ? (
          <button
            type="button"
            disabled={!canControl}
            onClick={() => setGtsExpanded(true)}
            className="glass-pill w-full py-2.5 px-4 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-default"
          >
            <span>Configure &amp; Play</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <form onSubmit={handleLaunchGts} className="flex flex-col gap-3 pt-1 border-t border-white/[0.08]">
            {/* Round Count Picker */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#F5F7FA]/58">Rounds</span>
              <div className="grid grid-cols-3 gap-1.5">
                {ROUND_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setSelectedRounds(count)}
                    className={`py-1.5 rounded-xl font-mono-num text-xs font-semibold border transition-colors cursor-pointer ${
                      selectedRounds === count
                        ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                        : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/60 hover:text-[#F5F7FA]'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            {/* Category & Custom Playlist Picker */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#F5F7FA]/58">Music Pool</span>
              <div className="flex flex-wrap gap-1.5">
                {CURATED_POOLS.map((pool) => (
                  <button
                    key={pool.id}
                    type="button"
                    onClick={() => setSelectedPool(pool.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                      selectedPool === pool.id
                        ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                        : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/62 hover:text-[#F5F7FA]'
                    }`}
                  >
                    {pool.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Playlist URL Input */}
            {selectedPool === 'custom' && (
              <div className="glass-input rounded-xl px-3 py-2 flex items-center gap-2">
                <Link2 className="w-3.5 h-3.5 text-[#F5F7FA]/45 shrink-0" />
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="Paste Spotify, YouTube, or Apple playlist link..."
                  aria-label="Custom playlist URL"
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#F5F7FA] placeholder:text-[#F5F7FA]/40 focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setGtsExpanded(false)}
                className="glass-pill px-3.5 py-2 rounded-full text-xs font-medium text-[#F5F7FA]/75 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !canControl || (selectedPool === 'custom' && !customUrl.trim())
                }
                className="glass-cta flex-1 py-2 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Game</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Compact Room Leaderboard (shown once rounds have been played) */}
      {leaderboard.length > 0 && (
        <div className="rounded-[20px] bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#8FA3B8]" />
              <span className="text-xs font-semibold text-[#F5F7FA]">
                Room Leaderboard
              </span>
            </div>
            <span className="font-mono-num text-[10.5px] text-[#F5F7FA]/48">
              Session Points
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {leaderboard.slice(0, 6).map((entry, idx) => (
              <div
                key={entry.userId}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.035]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num text-[11px] font-semibold text-[#F5F7FA]/50 w-4">
                    {idx + 1}
                  </span>
                  {entry.avatar ? (
                    <img
                      src={entry.avatar}
                      alt={entry.username}
                      className="w-5 h-5 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                    />
                  ) : (
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-semibold text-white shrink-0"
                      style={{ backgroundColor: entry.avatarColor || '#5D7B93' }}
                    >
                      {entry.username.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="text-[12px] font-medium text-[#F5F7FA] truncate">
                    {entry.username}
                  </span>
                </div>
                <span className="font-mono-num text-xs font-semibold text-[#F5F7FA] shrink-0">
                  {entry.totalScore.toLocaleString()} pts
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GamesDrawerPanel;
