import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  Clock,
  Compass,
  Crown,
  Disc3,
  Globe,
  Link2,
  Music,
  Play,
  Trophy,
} from 'lucide-react';
import type { StartGtsOptions } from '../../hooks/useGameSync';
import type {
  ClientGameState,
  GameLeaderboardEntry,
  GtsAnswerMode,
  GtsDifficulty,
  GtsGuessTarget,
  GtsPoolId,
} from '../../types/room';

interface GamesDrawerPanelProps {
  gameState: ClientGameState | null;
  leaderboard: GameLeaderboardEntry[];
  leaderboardLeaderId: string | null;
  canControl: boolean;
  isPeekingDeck: boolean;
  onReturnToGame: () => void;
  onStartGloble: () => void;
  onStartGuessTheSong: (opts: StartGtsOptions) => void;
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

const DIFFICULTY_PRESETS: {
  id: Exclude<GtsDifficulty, 'custom'>;
  label: string;
  hint: string;
  answerMode: GtsAnswerMode;
  guessTarget: GtsGuessTarget;
}[] = [
  {
    id: 'easy',
    label: 'Easy',
    hint: 'Multiple choice · Song titles only',
    answerMode: 'multiple_choice',
    guessTarget: 'title',
  },
  {
    id: 'medium',
    label: 'Medium',
    hint: 'Multiple choice · Mixed titles & artists',
    answerMode: 'multiple_choice',
    guessTarget: 'mixed',
  },
  {
    id: 'hard',
    label: 'Hard',
    hint: 'Type manually · Both artist & song',
    answerMode: 'manual',
    guessTarget: 'both',
  },
];

function inferDifficulty(
  answerMode: GtsAnswerMode,
  guessTarget: GtsGuessTarget
): GtsDifficulty {
  if (answerMode === 'multiple_choice' && guessTarget === 'title') return 'easy';
  if (
    answerMode === 'multiple_choice' &&
    (guessTarget === 'mixed' || guessTarget === 'both')
  ) {
    return 'medium';
  }
  if (answerMode === 'manual' && guessTarget === 'both') return 'hard';
  return 'custom';
}

const GamesDrawerPanel: React.FC<GamesDrawerPanelProps> = ({
  gameState,
  leaderboard,
  leaderboardLeaderId,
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
  const [answerMode, setAnswerMode] = useState<GtsAnswerMode>('multiple_choice');
  const [guessTarget, setGuessTarget] = useState<GtsGuessTarget>('mixed');
  const [customUrl, setCustomUrl] = useState('');

  const activeDifficulty = inferDifficulty(answerMode, guessTarget);

  const handleSelectDifficulty = (preset: (typeof DIFFICULTY_PRESETS)[number]) => {
    setAnswerMode(preset.answerMode);
    setGuessTarget(preset.guessTarget);
  };

  const handleSelectAnswerMode = (mode: GtsAnswerMode) => {
    setAnswerMode(mode);
    if (mode === 'multiple_choice' && guessTarget === 'both') {
      setGuessTarget('mixed');
    } else if (mode === 'manual' && guessTarget === 'mixed') {
      setGuessTarget('both');
    }
  };

  const handleSelectTarget = (target: 'title' | 'artist' | 'both') => {
    if (target === 'both') {
      setGuessTarget(answerMode === 'multiple_choice' ? 'mixed' : 'both');
    } else {
      setGuessTarget(target);
    }
  };

  const handleLaunchGts = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canControl) return;
    if (selectedPool === 'custom' && !customUrl.trim()) return;
    onStartGuessTheSong({
      poolId: selectedPool,
      rounds: selectedRounds,
      difficulty: activeDifficulty,
      answerMode,
      guessTarget,
      customPlaylistUrl: customUrl.trim() || undefined,
    });
  };

  const renderLeaderboardSection = (compact = false) => {
    if (leaderboard.length === 0) return null;
    return (
      <div
        className={
          compact
            ? 'flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]'
            : 'rounded-[20px] bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col gap-2'
        }
      >
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#8FA3B8]" />
            <span className="text-xs font-semibold text-[#F5F7FA]">
              Room Leaderboard
            </span>
          </div>
          {!compact && (
            <span className="font-mono-num text-[10.5px] text-[#F5F7FA]/48">
              Session Points
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {leaderboard.slice(0, 6).map((entry, idx) => {
            const isChampion = leaderboardLeaderId === entry.userId;
            return (
              <div
                key={entry.userId}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${
                  isChampion
                    ? 'bg-white/[0.075] border-amber-300/25'
                    : 'bg-white/[0.035] border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num text-[11px] font-semibold text-[#F5F7FA]/50 w-4">
                    {idx + 1}
                  </span>
                  {!compact &&
                    (entry.avatar ? (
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
                    ))}
                  <div className="flex flex-col items-start min-w-0">
                    {isChampion && (
                      <Crown className="w-3 h-3 text-amber-300 fill-amber-300/25 -mb-0.5" />
                    )}
                    <span className="text-[12px] font-medium text-[#F5F7FA] truncate">
                      {entry.username}
                    </span>
                  </div>
                </div>
                <span className="font-mono-num text-[11.5px] font-semibold text-[#F5F7FA] shrink-0">
                  {entry.totalScore.toLocaleString()} pts
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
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

        {/* Active Globle: Private Guesses + Spoiler-Free Room Status + 3-Round Standings */}
        {gameState.type === 'globle' && (
          <div className="flex flex-col gap-3">
            {/* Your Private Guesses */}
            {gameState.phase !== 'finished' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-[#8FA3B8]" />
                    <span className="text-xs font-semibold text-[#F5F7FA]">
                      Your Guesses
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#F5F7FA]/55">
                    {gameState.myGuesses.length} of {gameState.maxGuesses}
                  </span>
                </div>

                {gameState.myGuesses.length === 0 ? (
                  <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 text-center">
                    <p className="text-xs font-medium text-[#F5F7FA]/80">
                      Private board ready
                    </p>
                    <p className="text-[11px] text-[#F5F7FA]/48 mt-1 leading-relaxed">
                      Everyone guesses the same country privately. Others cannot see your guesses until the round ends.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {gameState.myGuesses.map((g) => (
                      <div
                        key={g.countryCode}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-2xl border ${
                          g.tier === 'correct'
                            ? 'bg-emerald-400/10 border-emerald-400/30'
                            : 'bg-white/[0.04] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: g.colorHex }}
                          />
                          <span className="text-[12.5px] font-medium text-[#F5F7FA] truncate">
                            {g.countryName}
                          </span>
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
                            ? 'Found'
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

            {/* During Playing: Spoiler-free Room Progress */}
            {gameState.phase === 'playing' && gameState.playerProgress.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#F5F7FA]">
                    Room Progress
                  </span>
                  <span className="font-mono-num text-[10.5px] text-[#F5F7FA]/48">
                    Round {gameState.roundNumber} of {gameState.totalRounds}
                  </span>
                </div>
                {gameState.playerProgress.map((p) => (
                  <div
                    key={p.userId}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.035]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {p.avatar ? (
                        <img
                          src={p.avatar}
                          alt={p.username}
                          className="w-5 h-5 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                        />
                      ) : (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-semibold text-white shrink-0"
                          style={{ backgroundColor: p.avatarColor || '#5D7B93' }}
                        >
                          {p.username.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="text-[12px] font-medium text-[#F5F7FA]/88 truncate">
                        {p.username}
                      </span>
                    </div>
                    <span
                      className={`text-[10.5px] font-medium flex items-center gap-1 shrink-0 ${
                        p.finished ? 'text-emerald-300' : 'text-[#F5F7FA]/45'
                      }`}
                    >
                      {p.finished ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Done</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          <span>Guessing</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Match Standings across the 3 Rounds */}
            {gameState.standings.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#F5F7FA]">
                    Match Standings
                  </span>
                  <span className="font-mono-num text-[10.5px] text-[#F5F7FA]/48">
                    {gameState.totalRounds} Rounds
                  </span>
                </div>
                {gameState.standings.map((s, idx) => {
                  const isLeading = idx === 0 && s.countriesSolved > 0;
                  return (
                    <div
                      key={s.userId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.035]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-num text-[11px] font-semibold text-[#F5F7FA]/45 w-4">
                          {idx + 1}
                        </span>
                        <div className="flex flex-col items-start min-w-0">
                          {isLeading && (
                            <Crown className="w-2.5 h-2.5 text-amber-300 fill-amber-300/25 -mb-0.5" />
                          )}
                          <span className="text-[12px] font-medium text-[#F5F7FA]/88 truncate">
                            {s.username}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#F5F7FA]/75 shrink-0">
                        {s.countriesSolved} found · {s.totalGuesses}g
                      </span>
                    </div>
                  );
                })}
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
                                  Got it in {((p.solveTimeMs || 0) / 1000).toFixed(1)}s
                                </span>
                              </span>
                            ) : p.answeredWrong ? (
                              <span className="text-[10px] text-rose-300/80">
                                Missed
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

        {renderLeaderboardSection(true)}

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
  const normalizedTargetTab: 'title' | 'artist' | 'both' =
    guessTarget === 'title'
      ? 'title'
      : guessTarget === 'artist'
      ? 'artist'
      : 'both';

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
              3 rounds · 10 private guesses per country. Everyone gets the same hidden nation while music keeps playing.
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
              Pick Easy, Medium, or Hard with multiple choice or manual typing. Pauses and restores your queue cleanly.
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
            {/* Difficulty Preset Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#F5F7FA]/58">Difficulty</span>
                {activeDifficulty === 'custom' && (
                  <span className="text-[10px] font-medium text-[#8FA3B8]">Custom mix</span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {DIFFICULTY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectDifficulty(preset)}
                    className={`py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      activeDifficulty === preset.id
                        ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                        : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/60 hover:text-[#F5F7FA]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-[10.5px] text-[#F5F7FA]/48 leading-snug">
                {activeDifficulty === 'easy'
                  ? 'Multiple choice · Song titles only'
                  : activeDifficulty === 'medium'
                  ? 'Multiple choice · Mixed song titles and artists'
                  : activeDifficulty === 'hard'
                  ? 'Type manually · Artist and song with speed bonuses'
                  : `${answerMode === 'multiple_choice' ? 'Multiple choice' : 'Type manually'} · ${
                      normalizedTargetTab === 'title'
                        ? 'Songs only'
                        : normalizedTargetTab === 'artist'
                        ? 'Artists only'
                        : 'Both'
                    }`}
              </p>
            </div>

            {/* Answer Style Toggle (Multiple Choice vs Type Manually) */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#F5F7FA]/58">Answer Style</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectAnswerMode('multiple_choice')}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                    answerMode === 'multiple_choice'
                      ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                      : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/60 hover:text-[#F5F7FA]'
                  }`}
                >
                  Multiple Choice
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAnswerMode('manual')}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                    answerMode === 'manual'
                      ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                      : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/60 hover:text-[#F5F7FA]'
                  }`}
                >
                  Type Manually
                </button>
              </div>
            </div>

            {/* What to Guess Selector (Songs Only, Artists Only, Both) */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#F5F7FA]/58">What to Guess</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'title', label: 'Songs' },
                    { id: 'artist', label: 'Artists' },
                    { id: 'both', label: 'Both' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTarget(item.id)}
                    className={`py-1.5 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                      normalizedTargetTab === item.id
                        ? 'bg-white/[0.14] border-white/[0.24] text-[#F5F7FA]'
                        : 'bg-white/[0.035] border-white/[0.08] text-[#F5F7FA]/60 hover:text-[#F5F7FA]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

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

      {renderLeaderboardSection(false)}
    </div>
  );
};

export default GamesDrawerPanel;
