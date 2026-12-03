import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Disc3,
  Loader2,
  Music,
  RotateCcw,
  Send,
  SkipForward,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import { getServerTime } from '../../lib/socket';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { GtsGuessFeedback } from '../../hooks/useGameSync';
import type { GtsClientState, GtsPoolId, RoomUser } from '../../types/room';

interface GuessTheSongBoardProps {
  game: GtsClientState;
  identity: ActiveIdentity | null;
  users: RoomUser[];
  canControl: boolean;
  audioPlaying: boolean;
  autoplayBlocked: boolean;
  lastGuessFeedback: GtsGuessFeedback | null;
  onUnlockAudio: () => void;
  onSubmitGuess: (guess: string) => void;
  onSkipRound: () => void;
  onPlayAgain: (poolId: GtsPoolId, rounds: number) => void;
  onBackToDeck: () => void;
  onEndGame: () => void;
}

const RING_RADIUS = 94;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const GuessTheSongBoard: React.FC<GuessTheSongBoardProps> = ({
  game,
  identity,
  users,
  canControl,
  audioPlaying,
  autoplayBlocked,
  lastGuessFeedback,
  onUnlockAudio,
  onSubmitGuess,
  onSkipRound,
  onPlayAgain,
  onBackToDeck,
  onEndGame,
}) => {
  const [draft, setDraft] = useState('');
  const [remainingMs, setRemainingMs] = useState(game.roundDurationMs);
  const [revealSecLeft, setRevealSecLeft] = useState(5);
  const [missPulse, setMissPulse] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const myStatus = useMemo(
    () =>
      identity
        ? game.playerStatuses.find((p) => p.userId === identity.id) || null
        : null,
    [game.playerStatuses, identity]
  );

  // Clear input and focus cleanly at start of each new round
  useEffect(() => {
    setDraft('');
    setMissPulse(false);
    if (game.phase === 'playing') {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [game.roundIndex, game.phase]);

  // Brief subtle feedback when a guess misses
  useEffect(() => {
    if (!lastGuessFeedback) return;
    if (
      lastGuessFeedback.accepted &&
      !lastGuessFeedback.matchedArtist &&
      !lastGuessFeedback.matchedTitle
    ) {
      setMissPulse(true);
      const t = setTimeout(() => setMissPulse(false), 600);
      return () => clearTimeout(t);
    }
  }, [lastGuessFeedback]);

  // Smooth 60fps NTP-aligned countdown ring ticker during playing & reveal phases
  useEffect(() => {
    if (game.phase !== 'playing' && game.phase !== 'reveal') return;
    let rafId = 0;

    const tick = () => {
      const now = getServerTime();
      if (game.phase === 'playing') {
        const endAt = game.roundStartServerTime + game.roundDurationMs;
        const left = Math.max(0, Math.min(game.roundDurationMs, endAt - now));
        setRemainingMs(left);
      } else if (game.phase === 'reveal' && game.revealEndsServerTime) {
        const leftSec = Math.max(0, Math.ceil((game.revealEndsServerTime - now) / 1000));
        setRevealSecLeft(leftSec);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [game.phase, game.roundStartServerTime, game.roundDurationMs, game.revealEndsServerTime]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (game.phase !== 'playing' || myStatus?.solved) return;
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSubmitGuess(cleaned);
    setDraft('');
  };

  const progressRatio =
    game.roundDurationMs > 0
      ? Math.max(0, Math.min(1, remainingMs / game.roundDurationMs))
      : 0;
  const strokeOffset = RING_CIRCUMFERENCE * (1 - progressRatio);
  const secondsDisplay = Math.ceil(remainingMs / 1000);

  // Build final standings sorted by points scored in this match
  const finalStandings = useMemo(() => {
    const userMap = new Map<string, RoomUser>();
    for (const u of users) userMap.set(u.id, u);

    const statusMap = new Map<
      string,
      { username: string; avatar?: string; avatarColor?: string }
    >();
    for (const p of game.playerStatuses) {
      statusMap.set(p.userId, {
        username: p.username,
        avatar: p.avatar,
        avatarColor: p.avatarColor,
      });
    }

    const ids = new Set<string>([
      ...Object.keys(game.roundScores || {}),
      ...users.map((u) => u.id),
    ]);

    return Array.from(ids)
      .map((uid) => {
        const u = userMap.get(uid);
        const s = statusMap.get(uid);
        return {
          userId: uid,
          username: u?.username || s?.username || 'Listener',
          avatar: u?.avatar || s?.avatar,
          avatarColor: u?.avatarColor || s?.avatarColor || '#5D7B93',
          score: game.roundScores?.[uid] || 0,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [game.roundScores, game.playerStatuses, users]);

  return (
    <section className="flex-1 min-h-0 w-full flex flex-col justify-between relative px-3 sm:px-6 pt-1 pb-2 overflow-hidden">
      {/* Top Bar: Back to Deck + Round Pill + Skip & End Game */}
      <div className="w-full flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToDeck}
            className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA]/85 hover:text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back to Deck</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 px-3 h-8 rounded-full bg-white/[0.045] border border-white/[0.08] text-[11.5px] text-[#F5F7FA]/75 min-w-0">
            <Music className="w-3.5 h-3.5 text-[#8FA3B8] shrink-0" />
            <span className="font-semibold text-[#F5F7FA] truncate max-w-[160px]">
              {game.poolLabel}
            </span>
            {game.roundIndex > 0 && (
              <>
                <span className="text-[#F5F7FA]/35">·</span>
                <span className="font-mono-num shrink-0">
                  Round {game.roundIndex} of {game.totalRounds}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {game.phase === 'playing' && canControl && (
            <button
              type="button"
              onClick={onSkipRound}
              className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA]/75 hover:text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
              title="Reveal and skip to the next track"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Skip</span>
            </button>
          )}

          {canControl && (
            <button
              type="button"
              onClick={onEndGame}
              className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA]/72 hover:text-rose-200 flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>End Game</span>
            </button>
          )}
        </div>
      </div>

      {/* Center Stage Content */}
      <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative py-2">
        {game.phase === 'finished' ? (
          /* ================= FINISHED PODIUM VIEW ================= */
          <div className="w-full max-w-md frosted-anchor rounded-[26px] p-5 sm:p-6 flex flex-col items-center text-center gap-4 popover-enter">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.11] flex items-center justify-center text-[#F5F7FA]">
              <Trophy className="w-5 h-5" strokeWidth={1.7} />
            </div>

            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#F5F7FA]">
                Match Complete
              </h2>
              <p className="text-xs text-[#F5F7FA]/55 mt-1">
                {game.poolLabel} · {game.totalRounds} rounds played
              </p>
            </div>

            <div className="w-full flex flex-col gap-1.5 max-h-[210px] overflow-y-auto thin-scroll">
              {finalStandings.map((entry, idx) => (
                <div
                  key={entry.userId}
                  className={`flex items-center justify-between gap-3 px-3 py-2 rounded-2xl border ${
                    idx === 0
                      ? 'bg-white/[0.09] border-white/[0.18]'
                      : 'bg-white/[0.035] border-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-num text-xs font-semibold text-[#F5F7FA]/60 w-4 text-center">
                      {idx + 1}
                    </span>
                    {entry.avatar ? (
                      <img
                        src={entry.avatar}
                        alt={entry.username}
                        className="w-7 h-7 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                      />
                    ) : (
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
                        style={{ backgroundColor: entry.avatarColor }}
                      >
                        {entry.username.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="text-[13px] font-medium text-[#F5F7FA] truncate">
                      {entry.username}
                    </span>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[#F5F7FA] shrink-0">
                    {entry.score.toLocaleString()} pts
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-1 w-full">
              {canControl && game.poolId !== 'custom' && (
                <button
                  type="button"
                  onClick={() => onPlayAgain(game.poolId, game.totalRounds)}
                  className="glass-cta px-5 py-2.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Play Again</span>
                </button>
              )}
              {canControl && (
                <button
                  type="button"
                  onClick={onEndGame}
                  className={`${
                    game.poolId === 'custom' ? 'glass-cta font-semibold' : 'glass-pill font-medium text-[#F5F7FA]/85'
                  } px-4 py-2.5 rounded-full text-xs cursor-pointer`}
                >
                  Return to Room
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ================= LOADING, PLAYING & REVEAL DISC STAGE ================= */
          <div className="flex flex-col items-center justify-center gap-4 w-full max-w-lg">
            {/* Mobile compact round indicator */}
            <div className="sm:hidden flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.045] border border-white/[0.08] text-[11px] text-[#F5F7FA]/75">
              <span className="font-semibold text-[#F5F7FA] truncate max-w-[140px]">
                {game.poolLabel}
              </span>
              {game.roundIndex > 0 && (
                <>
                  <span className="text-[#F5F7FA]/35">·</span>
                  <span className="font-mono-num">
                    Round {game.roundIndex} of {game.totalRounds}
                  </span>
                </>
              )}
            </div>

            {/* Mystery Vinyl Disc + Smooth 60fps SVG Circular Countdown Ring */}
            <div className="relative w-[216px] h-[216px] sm:w-[236px] sm:h-[236px] flex items-center justify-center">
              {/* Circular SVG Countdown Ring */}
              <svg
                viewBox="0 0 216 216"
                className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="108"
                  cy="108"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(245, 247, 250, 0.08)"
                  strokeWidth="3.5"
                />
                {game.phase === 'playing' && (
                  <circle
                    cx="108"
                    cy="108"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={secondsDisplay <= 5 ? '#E05245' : '#F2F5F8'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeOffset}
                    style={{ transition: 'stroke 240ms ease' }}
                  />
                )}
                {game.phase === 'reveal' && (
                  <circle
                    cx="108"
                    cy="108"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="3.5"
                  />
                )}
              </svg>

              {/* Center Vinyl Disc (Blurred Mystery -> Unblurred Artwork on Reveal) */}
              <div
                className={`relative w-[172px] h-[172px] sm:w-[186px] sm:h-[186px] rounded-full overflow-hidden border border-white/[0.14] shadow-[0_24px_56px_rgba(4,7,11,0.62)] flex items-center justify-center bg-gradient-to-br from-[#1D252E] via-[#141A22] to-[#0B0E12] transition-all duration-700 ${
                  audioPlaying && game.phase === 'playing' ? 'hero-vinyl-spin' : ''
                }`}
                style={{ transitionTimingFunction: 'var(--ease-sanctuary)' }}
              >
                {/* Concentric vinyl grooves */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full opacity-45 pointer-events-none"
                  style={{
                    background:
                      'repeating-radial-gradient(circle at center, rgba(245,247,250,0.06) 0px, rgba(245,247,250,0.06) 1px, transparent 1px, transparent 6px)',
                  }}
                />

                {game.phase === 'reveal' && game.revealTrack?.thumbnail ? (
                  <img
                    src={game.revealTrack.thumbnail}
                    alt={game.revealTrack.title}
                    className="w-full h-full object-cover transition-all duration-700"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-radial from-[#26313E]/60 via-[#151B22]/85 to-[#0B0E12]">
                    <div className="w-20 h-20 rounded-full bg-white/[0.06] border border-white/[0.12] backdrop-blur-xl flex items-center justify-center">
                      {game.phase === 'loading' ? (
                        <Loader2 className="w-7 h-7 text-[#F5F7FA]/75 animate-spin" />
                      ) : (
                        <Disc3 className="w-8 h-8 text-[#F5F7FA]/65" strokeWidth={1.6} />
                      )}
                    </div>
                  </div>
                )}

                {/* Center spindle dot */}
                <div className="absolute w-3.5 h-3.5 rounded-full bg-[#0B0E12] border border-white/25 pointer-events-none" />
              </div>

              {/* Countdown Seconds Pill anchored cleanly at bottom edge of ring */}
              {game.phase === 'playing' && (
                <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full frosted-anchor font-mono-num text-xs font-semibold text-[#F5F7FA] tabular-nums">
                  {secondsDisplay}s
                </div>
              )}

              {/* Autoplay Blocked One-Tap Unlock Overlay */}
              {game.phase === 'playing' && autoplayBlocked && (
                <button
                  type="button"
                  onClick={onUnlockAudio}
                  className="absolute inset-0 rounded-full bg-[#0B0E12]/70 backdrop-blur-md flex flex-col items-center justify-center gap-1.5 text-[#F5F7FA] cursor-pointer z-20"
                >
                  <Volume2 className="w-6 h-6" />
                  <span className="text-xs font-semibold">Tap to play clip</span>
                </button>
              )}
            </div>

            {/* Phase Metadata / Reveal Track Banner */}
            {game.phase === 'loading' ? (
              <div className="text-center">
                <p className="text-base font-semibold text-[#F5F7FA]">
                  Preparing next track
                </p>
                <p className="text-xs text-[#F5F7FA]/52 mt-1">
                  Loading masked audio snippet for the room
                </p>
              </div>
            ) : game.phase === 'reveal' && game.revealTrack ? (
              <div className="text-center flex flex-col items-center gap-1.5 popover-enter">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#F5F7FA] max-w-md text-balance">
                  {game.revealTrack.title}
                </h2>
                <p className="text-sm text-[#F5F7FA]/65">{game.revealTrack.artist}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                  {game.fastestSolver ? (
                    <span className="px-3 py-1 rounded-full bg-emerald-400/12 border border-emerald-400/30 text-[11.5px] font-medium text-emerald-200 font-mono-num">
                      Fastest: {game.fastestSolver.username} in{' '}
                      {(game.fastestSolver.solveTimeMs / 1000).toFixed(1)}s
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[11.5px] text-[#F5F7FA]/60">
                      Nobody solved both this round
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[11.5px] text-[#F5F7FA]/65 font-mono-num">
                    {game.roundIndex < game.totalRounds
                      ? `Next song in ${revealSecLeft}s`
                      : `Final results in ${revealSecLeft}s`}
                  </span>
                </div>
              </div>
            ) : (
              /* Playing phase: Live status chips (e.g. "owlie guessed the artist", "Alex solved it in 6.4s") */
              <div className="flex flex-col items-center gap-2 w-full">
                <div className="flex items-center justify-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border flex items-center gap-1 transition-colors ${
                      myStatus?.guessedArtist
                        ? 'bg-emerald-400/14 border-emerald-400/35 text-emerald-200'
                        : 'bg-white/[0.04] border-white/[0.08] text-[#F5F7FA]/55'
                    }`}
                  >
                    {myStatus?.guessedArtist && <Check className="w-3 h-3" />}
                    <span>Artist +50</span>
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border flex items-center gap-1 transition-colors ${
                      myStatus?.guessedTitle
                        ? 'bg-emerald-400/14 border-emerald-400/35 text-emerald-200'
                        : 'bg-white/[0.04] border-white/[0.08] text-[#F5F7FA]/55'
                    }`}
                  >
                    {myStatus?.guessedTitle && <Check className="w-3 h-3" />}
                    <span>Title +100</span>
                  </span>
                </div>

                {game.statusFeed.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-md max-h-[54px] overflow-hidden">
                    {game.statusFeed.slice(-4).map((chip) => (
                      <span
                        key={chip.id}
                        className={`popover-enter px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                          chip.kind === 'solved'
                            ? 'bg-emerald-400/12 border-emerald-400/30 text-emerald-200'
                            : 'bg-white/[0.05] border-white/[0.1] text-[#F5F7FA]/80'
                        }`}
                      >
                        {chip.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Guess Input Bar (locked with quiet emerald checkmark once solved) */}
      <div className="w-full max-w-[460px] mx-auto shrink-0 z-20 pt-1">
        {game.phase === 'playing' &&
          (myStatus?.solved ? (
            <div className="frosted-anchor rounded-full px-4 py-2.5 flex items-center justify-between gap-3 border border-emerald-400/25 popover-enter">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-full bg-emerald-400/18 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <Check className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] font-medium text-emerald-100 truncate">
                  Solved in {((myStatus.solveTimeMs || 0) / 1000).toFixed(1)}s
                </span>
              </div>
              <span className="font-mono-num text-xs font-semibold text-emerald-300 shrink-0">
                +{myStatus.pointsEarnedThisRound} pts
              </span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="w-full">
              <div
                className={`glass-input rounded-full pl-4 pr-1.5 py-1.5 flex items-center gap-2 transition-colors ${
                  missPulse ? 'border-rose-400/45' : ''
                }`}
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={140}
                  autoComplete="off"
                  placeholder={
                    myStatus?.guessedArtist
                      ? 'Now type the song title...'
                      : myStatus?.guessedTitle
                      ? 'Now type the artist name...'
                      : 'Type artist name or song title...'
                  }
                  aria-label="Submit song or artist guess"
                  className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="glass-cta h-8 px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-default"
                >
                  <Send className="w-3 h-3" />
                  <span>Guess</span>
                </button>
              </div>
            </form>
          ))}
      </div>
    </section>
  );
};

export default GuessTheSongBoard;
