import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Crown,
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
import type {
  GtsChoiceFeedback,
  GtsGuessFeedback,
  StartGtsOptions,
} from '../../hooks/useGameSync';
import type { GtsClientState, RoomUser } from '../../types/room';
import { ConfettiBurst } from './ConfettiBurst';
import GameCountdown from './GameCountdown';

interface GuessTheSongBoardProps {
  game: GtsClientState;
  identity: ActiveIdentity | null;
  users: RoomUser[];
  canControl: boolean;
  audioPlaying: boolean;
  autoplayBlocked: boolean;
  lastGuessFeedback: GtsGuessFeedback | null;
  lastChoiceFeedback: GtsChoiceFeedback | null;
  onUnlockAudio: () => void;
  onSubmitGuess: (guess: string) => void;
  onSubmitChoice: (choiceId: string) => void;
  onSkipRound: () => void;
  onPlayAgain: (opts: StartGtsOptions) => void;
  onBackToDeck: () => void;
  onEndGame: () => void;
}

const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const DIFFICULTY_LABEL: Record<string, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  custom: 'Custom',
};

const GuessTheSongBoard: React.FC<GuessTheSongBoardProps> = ({
  game,
  identity,
  users,
  canControl,
  audioPlaying,
  autoplayBlocked,
  lastGuessFeedback,
  lastChoiceFeedback,
  onUnlockAudio,
  onSubmitGuess,
  onSubmitChoice,
  onSkipRound,
  onPlayAgain,
  onBackToDeck,
  onEndGame,
}) => {
  const [draft, setDraft] = useState('');
  const [secondsDisplay, setSecondsDisplay] = useState(() =>
    Math.ceil((game.roundDurationMs || 25_000) / 1000)
  );
  const [revealSecLeft, setRevealSecLeft] = useState(5);
  const [missPulse, setMissPulse] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const ringCircleRef = useRef<SVGCircleElement | null>(null);

  const myStatus = useMemo(
    () =>
      identity
        ? game.playerStatuses.find((p) => p.userId === identity.id) || null
        : null,
    [game.playerStatuses, identity]
  );

  // Clear input and focus cleanly at start of each new round (manual mode)
  useEffect(() => {
    setDraft('');
    setMissPulse(false);
    if (game.phase === 'playing' && game.answerMode === 'manual') {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [game.roundIndex, game.phase, game.answerMode]);

  // Brief subtle feedback when a manual guess misses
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

  // Brief subtle feedback if a choice was wrong
  useEffect(() => {
    if (!lastChoiceFeedback) return;
    if (lastChoiceFeedback.accepted && !lastChoiceFeedback.correct) {
      setMissPulse(true);
      const t = setTimeout(() => setMissPulse(false), 600);
      return () => clearTimeout(t);
    }
  }, [lastChoiceFeedback]);

  // Smooth 60fps NTP-aligned countdown ring: mutates SVG strokeDashoffset via ref (zero 60fps React re-renders!)
  // and only triggers a React state update when the displayed integer second changes.
  useEffect(() => {
    if (game.phase !== 'playing' && game.phase !== 'reveal') return;
    let rafId = 0;

    const tick = () => {
      const now = getServerTime();
      if (game.phase === 'playing') {
        const endAt = game.roundStartServerTime + game.roundDurationMs;
        const left = Math.max(0, Math.min(game.roundDurationMs, endAt - now));
        const nextSec = Math.ceil(left / 1000);
        setSecondsDisplay((prev) => (prev === nextSec ? prev : nextSec));

        if (ringCircleRef.current && game.roundDurationMs > 0) {
          const ratio = Math.max(0, Math.min(1, left / game.roundDurationMs));
          ringCircleRef.current.style.strokeDashoffset = String(
            RING_CIRCUMFERENCE * (1 - ratio)
          );
        }
      } else if (game.phase === 'reveal' && game.revealEndsServerTime) {
        const leftSec = Math.max(0, Math.ceil((game.revealEndsServerTime - now) / 1000));
        setRevealSecLeft((prev) => (prev === leftSec ? prev : leftSec));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [game.phase, game.roundStartServerTime, game.roundDurationMs, game.revealEndsServerTime]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (game.phase !== 'playing' || game.answerMode !== 'manual' || myStatus?.solved) return;
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSubmitGuess(cleaned);
    setDraft('');
  };

  const promptHeading = useMemo(() => {
    if (game.roundPromptType === 'artist') return 'Name the artist';
    if (game.roundPromptType === 'title') return 'Name the song';
    return 'Name the artist and song';
  }, [game.roundPromptType]);

  const manualPlaceholder = useMemo(() => {
    if (game.roundPromptType === 'artist') return 'Type the artist name...';
    if (game.roundPromptType === 'title') return 'Type the song title...';
    if (myStatus?.guessedArtist) return 'Now type the song title...';
    if (myStatus?.guessedTitle) return 'Now type the artist name...';
    return 'Type artist name or song title...';
  }, [game.roundPromptType, myStatus?.guessedArtist, myStatus?.guessedTitle]);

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

  const confettiKey =
    game.phase === 'finished' && game.winner
      ? `gts-win-${game.startedAt}-${game.winner.userId}`
      : null;

  const isMultipleChoice = game.answerMode === 'multiple_choice';
  const myChoiceLocked = Boolean(myStatus?.solved || myStatus?.answeredWrong);

  return (
    <section className="flex-1 min-h-0 w-full flex flex-col justify-between relative px-3 sm:px-6 pt-1 pb-2 overflow-hidden">
      <ConfettiBurst triggerKey={confettiKey} />

      {/* Top Bar: Back to Deck + Round & Mode Pill + Skip & End Game */}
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
            <span className="font-semibold text-[#F5F7FA] truncate max-w-[140px]">
              {game.poolLabel}
            </span>
            <span className="text-[#F5F7FA]/35">·</span>
            <span className="shrink-0 text-[#F5F7FA]/80">
              {DIFFICULTY_LABEL[game.difficulty] || 'Hard'}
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
      <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative py-1">
        {game.phase === 'countdown' ? (
          <GameCountdown
            title="Guess the Song"
            subtitle={`${game.poolLabel} · ${DIFFICULTY_LABEL[game.difficulty] || 'Hard'} · ${game.totalRounds} rounds`}
            countdownEndsServerTime={game.countdownEndsServerTime}
          />
        ) : game.phase === 'finished' ? (
          /* ================= FINISHED PODIUM VIEW ================= */
          <div className="w-full max-w-md frosted-anchor rounded-[26px] p-5 sm:p-6 flex flex-col items-center text-center gap-4 popover-enter">
            <div className="relative flex flex-col items-center">
              {game.winner && (
                <Crown
                  className="w-6 h-6 text-amber-300 fill-amber-300/25 mb-1"
                  strokeWidth={1.8}
                />
              )}
              <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.11] flex items-center justify-center text-[#F5F7FA]">
                <Trophy className="w-5 h-5" strokeWidth={1.7} />
              </div>
            </div>

            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#F5F7FA]">
                {game.winner ? `${game.winner.username} wins` : 'Match Complete'}
              </h2>
              <p className="text-xs text-[#F5F7FA]/55 mt-1">
                {game.poolLabel} · {DIFFICULTY_LABEL[game.difficulty] || 'Hard'} ·{' '}
                {game.totalRounds} rounds
              </p>
            </div>

            <div className="w-full flex flex-col gap-1.5 max-h-[210px] overflow-y-auto thin-scroll">
              {finalStandings.map((entry, idx) => {
                const isWinner = idx === 0 && entry.score > 0;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-3 py-2 rounded-2xl border ${
                      isWinner
                        ? 'bg-white/[0.09] border-amber-300/30'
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
                      <div className="flex flex-col items-start min-w-0">
                        {isWinner && (
                          <Crown className="w-3 h-3 text-amber-300 fill-amber-300/25 -mb-0.5" />
                        )}
                        <span className="text-[13px] font-medium text-[#F5F7FA] truncate">
                          {entry.username}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-semibold text-[#F5F7FA] shrink-0">
                      {entry.score.toLocaleString()} pts
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-1 w-full">
              {canControl && game.poolId !== 'custom' && (
                <button
                  type="button"
                  onClick={() =>
                    onPlayAgain({
                      poolId: game.poolId,
                      rounds: game.totalRounds,
                      difficulty: game.difficulty,
                      answerMode: game.answerMode,
                      guessTarget: game.guessTarget,
                    })
                  }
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
                    game.poolId === 'custom'
                      ? 'glass-cta font-semibold'
                      : 'glass-pill font-medium text-[#F5F7FA]/85'
                  } px-4 py-2.5 rounded-full text-xs cursor-pointer`}
                >
                  Return to Room
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ================= LOADING, PLAYING & REVEAL DISC STAGE ================= */
          <div className="flex flex-col items-center justify-center gap-3 w-full max-w-xl">
            {/* Mobile compact round indicator */}
            <div className="sm:hidden flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.045] border border-white/[0.08] text-[11px] text-[#F5F7FA]/75">
              <span className="font-semibold text-[#F5F7FA] truncate max-w-[120px]">
                {game.poolLabel}
              </span>
              <span className="text-[#F5F7FA]/35">·</span>
              <span>{DIFFICULTY_LABEL[game.difficulty] || 'Hard'}</span>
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
            <div
              className={`relative flex items-center justify-center ${
                isMultipleChoice
                  ? 'w-[176px] h-[176px] sm:w-[196px] sm:h-[196px]'
                  : 'w-[208px] h-[208px] sm:w-[228px] sm:h-[228px]'
              }`}
            >
              {/* Circular SVG Countdown Ring */}
              <svg
                viewBox="0 0 204 204"
                className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="102"
                  cy="102"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(245, 247, 250, 0.08)"
                  strokeWidth="3.5"
                />
                {game.phase === 'playing' && (
                  <circle
                    ref={ringCircleRef}
                    cx="102"
                    cy="102"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={secondsDisplay <= 5 ? '#E05245' : '#F2F5F8'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={0}
                    style={{ transition: 'stroke 240ms ease' }}
                  />
                )}
                {game.phase === 'reveal' && (
                  <circle
                    cx="102"
                    cy="102"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="3.5"
                  />
                )}
              </svg>

              {/* Center Vinyl Disc */}
              <div
                className={`relative rounded-full overflow-hidden border border-white/[0.14] shadow-[0_24px_56px_rgba(4,7,11,0.62)] flex items-center justify-center bg-gradient-to-br from-[#1D252E] via-[#141A22] to-[#0B0E12] transition-all duration-700 ${
                  isMultipleChoice
                    ? 'w-[140px] h-[140px] sm:w-[154px] sm:h-[154px]'
                    : 'w-[164px] h-[164px] sm:w-[180px] sm:h-[180px]'
                } ${audioPlaying && game.phase === 'playing' ? 'hero-vinyl-spin' : ''}`}
                style={{ transitionTimingFunction: 'var(--ease-sanctuary)' }}
              >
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
                    <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-full bg-white/[0.06] border border-white/[0.12] backdrop-blur-xl flex items-center justify-center">
                      {game.phase === 'loading' ? (
                        <Loader2 className="w-6 h-6 text-[#F5F7FA]/75 animate-spin" />
                      ) : (
                        <Disc3 className="w-7 h-7 text-[#F5F7FA]/65" strokeWidth={1.6} />
                      )}
                    </div>
                  </div>
                )}

                <div className="absolute w-3.5 h-3.5 rounded-full bg-[#0B0E12] border border-white/25 pointer-events-none" />
              </div>

              {/* Countdown Seconds Pill */}
              {game.phase === 'playing' && (
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full frosted-anchor font-mono-num text-xs font-semibold text-[#F5F7FA] tabular-nums">
                  {secondsDisplay}s
                </div>
              )}

              {/* Autoplay Blocked Unlock Overlay */}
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

            {/* Phase Metadata / Reveal Banner / Prompt Pills */}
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
                <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.025em] text-[#F5F7FA] max-w-md text-balance">
                  {game.revealTrack.title}
                </h2>
                <p className="text-sm text-[#F5F7FA]/65">{game.revealTrack.artist}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-0.5">
                  {game.fastestSolver ? (
                    <span className="px-3 py-1 rounded-full bg-emerald-400/12 border border-emerald-400/30 text-[11.5px] font-medium text-emerald-200 font-mono-num">
                      Fastest: {game.fastestSolver.username} in{' '}
                      {(game.fastestSolver.solveTimeMs / 1000).toFixed(1)}s
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[11.5px] text-[#F5F7FA]/60">
                      Nobody got it this round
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
              /* Playing phase: Prompt pill + scoring pills + live status chips */
              <div className="flex flex-col items-center gap-2 w-full">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="px-3 py-0.5 rounded-full text-[11.5px] font-semibold bg-white/[0.07] border border-white/[0.12] text-[#F5F7FA]">
                    {promptHeading}
                  </span>

                  {!isMultipleChoice && game.roundPromptType === 'both' && (
                    <>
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
                    </>
                  )}
                </div>

                {game.statusFeed.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-md max-h-[48px] overflow-hidden">
                    {game.statusFeed.slice(-4).map((chip) => (
                      <span
                        key={chip.id}
                        className={`popover-enter px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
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

      {/* Bottom Interactive Zone: Multiple Choice 2x2 Grid OR Manual Typing Input */}
      <div
        className={`w-full mx-auto shrink-0 z-20 pt-1 ${
          isMultipleChoice ? 'max-w-[560px]' : 'max-w-[460px]'
        }`}
      >
        {isMultipleChoice &&
          (game.phase === 'playing' || game.phase === 'reveal') &&
          game.choices &&
          game.choices.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {game.choices.map((opt) => {
                  const isPicked = myStatus?.selectedChoiceId === opt.id;
                  const isRevealedCorrect =
                    game.phase === 'reveal' && game.correctChoiceId === opt.id;
                  const isPickedCorrect =
                    isPicked && (myStatus?.solved || isRevealedCorrect);
                  const isPickedWrong =
                    isPicked &&
                    (myStatus?.answeredWrong ||
                      (game.phase === 'reveal' &&
                        game.correctChoiceId &&
                        game.correctChoiceId !== opt.id));

                  let cardClasses =
                    'bg-white/[0.05] border-white/[0.1] text-[#F5F7FA]/90 hover:bg-white/[0.1] hover:border-white/[0.18]';
                  if (isPickedCorrect || isRevealedCorrect) {
                    cardClasses =
                      'bg-emerald-400/16 border-emerald-400/45 text-emerald-100';
                  } else if (isPickedWrong) {
                    cardClasses =
                      'bg-rose-400/14 border-rose-400/40 text-rose-100';
                  } else if (myChoiceLocked || game.phase === 'reveal') {
                    cardClasses =
                      'bg-white/[0.03] border-white/[0.06] text-[#F5F7FA]/45';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={game.phase !== 'playing' || myChoiceLocked}
                      onClick={() => onSubmitChoice(opt.id)}
                      className={`px-3.5 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition-all duration-200 cursor-pointer disabled:cursor-default ${cardClasses}`}
                    >
                      <span className="font-mono-num w-6 h-6 rounded-full bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-[11px] font-semibold uppercase shrink-0">
                        {opt.id}
                      </span>
                      <span className="text-[13px] font-medium truncate flex-1">
                        {opt.label}
                      </span>
                      {(isPickedCorrect || isRevealedCorrect) && (
                        <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                      )}
                      {isPickedWrong && (
                        <X className="w-4 h-4 text-rose-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {game.phase === 'playing' && myChoiceLocked && (
                <div className="flex items-center justify-center">
                  <span
                    className={`font-mono-num text-[11.5px] font-medium px-3 py-1 rounded-full border ${
                      myStatus?.solved
                        ? 'bg-emerald-400/12 border-emerald-400/30 text-emerald-200'
                        : 'bg-white/[0.04] border-white/[0.08] text-[#F5F7FA]/60'
                    }`}
                  >
                    {myStatus?.solved
                      ? `Correct · +${myStatus.pointsEarnedThisRound} pts`
                      : 'Locked in · Waiting for reveal'}
                  </span>
                </div>
              )}
            </div>
          )}

        {!isMultipleChoice &&
          game.phase === 'playing' &&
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
                  placeholder={manualPlaceholder}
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

export default React.memo(GuessTheSongBoard);
