import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Crown,
  Eye,
  RotateCcw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { getServerTime } from '../../lib/socket';
import { searchClientCountries, type ClientCountry } from '../../lib/globleCountries';
import type { GlobleDuplicateNotice } from '../../hooks/useGameSync';
import type { GlobleClientState, GlobleGuess } from '../../types/room';
import { ConfettiBurst } from './ConfettiBurst';
import GameCountdown from './GameCountdown';
import GlobleGlobeCanvas from './GlobleGlobeCanvas';

interface GlobleBoardProps {
  game: GlobleClientState;
  canControl: boolean;
  duplicateNotice: GlobleDuplicateNotice | null;
  onSubmitGuess: (country: string) => void;
  onRevealAnswer: () => void;
  onNextCountry: () => void;
  onBackToDeck: () => void;
  onEndGame: () => void;
}

const THERMAL_LEGEND = [
  { label: 'Far', color: '#39485A' },
  { label: 'Mid', color: '#9E7B4F' },
  { label: 'Warm', color: '#D9823B' },
  { label: 'Hot', color: '#E05245' },
  { label: 'Found', color: '#34D399' },
];

function formatRoundTimer(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const GlobleBoard: React.FC<GlobleBoardProps> = ({
  game,
  canControl,
  duplicateNotice,
  onSubmitGuess,
  onRevealAnswer,
  onNextCountry,
  onBackToDeck,
  onEndGame,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    game.roundEndsServerTime
      ? Math.max(0, Math.ceil((game.roundEndsServerTime - getServerTime()) / 1000))
      : Math.round((game.roundDurationMs || 180_000) / 1000)
  );
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    nonce: number;
    pulse?: boolean;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastGuessTimestampRef = useRef<number>(0);

  // Live NTP-synced 3-minute round countdown ticker (updates state only when integer second changes)
  useEffect(() => {
    if (game.phase !== 'playing' || !game.roundEndsServerTime) return;
    const syncTimer = () => {
      const left = Math.max(0, Math.ceil((game.roundEndsServerTime! - getServerTime()) / 1000));
      setRemainingSec((prev) => (prev === left ? prev : left));
    };
    syncTimer();
    const id = window.setInterval(syncTimer, 350);
    return () => window.clearInterval(id);
  }, [game.phase, game.roundEndsServerTime]);

  const guessedCodeSet = useMemo(
    () => new Set(game.myGuesses.map((g) => g.countryCode)),
    [game.myGuesses]
  );

  // Merge revealed country into globe display whenever revealed (round reveal OR personal reveal/exhausted turn)
  const displayGuesses: GlobleGuess[] = useMemo(() => {
    if (
      game.revealedCountry &&
      !game.myGuesses.some((g) => g.countryCode === game.revealedCountry?.code)
    ) {
      return [
        {
          countryCode: game.revealedCountry.code,
          countryName: game.revealedCountry.name,
          lat: game.revealedCountry.lat,
          lng: game.revealedCountry.lng,
          distanceKm: 0,
          isAdjacent: false,
          tier: 'correct',
          colorHex: '#34D399',
          guessedBy: { userId: 'reveal', username: 'Answer' },
          timestamp: Date.now(),
        },
        ...game.myGuesses,
      ];
    }
    return game.myGuesses;
  }, [game.revealedCountry, game.myGuesses]);

  const suggestions = useMemo(() => searchClientCountries(query, 6), [query]);

  // Reset input & focus on new round
  useEffect(() => {
    setQuery('');
    setSelectedIndex(0);
    setDropdownOpen(false);
    setFlashMessage(null);
    lastGuessTimestampRef.current = 0;
  }, [game.roundNumber, game.startedAt]);

  // Auto-rotate globe smoothly toward the latest private guess or revealed country
  useEffect(() => {
    if (game.revealedCountry && (game.phase === 'round_reveal' || game.myFinished)) {
      setFocusTarget({
        lat: game.revealedCountry.lat,
        lng: game.revealedCountry.lng,
        nonce: Date.now(),
        pulse: true,
      });
      return;
    }

    if (game.myGuesses.length === 0) return;
    let latest = game.myGuesses[0];
    for (const g of game.myGuesses) {
      if (g.timestamp > latest.timestamp) latest = g;
    }
    if (latest.timestamp > lastGuessTimestampRef.current) {
      lastGuessTimestampRef.current = latest.timestamp;
      setFocusTarget({
        lat: latest.lat,
        lng: latest.lng,
        nonce: latest.timestamp,
        pulse: latest.tier === 'correct',
      });
    }
  }, [game.myGuesses, game.myFinished, game.phase, game.revealedCountry]);

  // Gently flash "Already guessed" and rotate globe to duplicate country
  useEffect(() => {
    if (!duplicateNotice) return;
    setFlashMessage(`Already guessed ${duplicateNotice.name}`);
    setFocusTarget({
      lat: duplicateNotice.lat,
      lng: duplicateNotice.lng,
      nonce: duplicateNotice.nonce,
      pulse: false,
    });
    const timer = setTimeout(() => setFlashMessage(null), 2200);
    return () => clearTimeout(timer);
  }, [duplicateNotice]);

  const handleSelectCountry = (country: ClientCountry) => {
    if (game.phase !== 'playing' || game.myFinished) return;
    onSubmitGuess(country.code);
    setQuery('');
    setSelectedIndex(0);
    setDropdownOpen(false);
    inputRef.current?.focus();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (game.phase !== 'playing' || game.myFinished) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    const picked = suggestions[selectedIndex] || suggestions[0];
    if (picked) {
      handleSelectCountry(picked);
    } else {
      onSubmitGuess(trimmed);
      setQuery('');
      setDropdownOpen(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const closestGuess = useMemo(
    () => game.myGuesses.find((g) => g.tier !== 'correct') || null,
    [game.myGuesses]
  );

  const finishedPlayersCount = useMemo(
    () => game.playerProgress.filter((p) => p.finished).length,
    [game.playerProgress]
  );

  const confettiKey =
    game.phase === 'finished' && game.winner
      ? `globle-win-${game.startedAt}-${game.winner.userId}`
      : null;

  return (
    <section className="flex-1 min-h-0 w-full flex flex-col justify-between relative px-3 sm:px-6 pt-1 pb-2 overflow-hidden">
      <ConfettiBurst triggerKey={confettiKey} />

      {/* Top Bar: Back to Deck + Round & Private Guess Counter + Reveal & End Game */}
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

          <div className="hidden sm:flex items-center gap-2 px-3 h-8 rounded-full bg-white/[0.045] border border-white/[0.08] text-[11.5px] text-[#F5F7FA]/75">
            <Compass className="w-3.5 h-3.5 text-[#8FA3B8]" />
            <span className="font-semibold text-[#F5F7FA]">Globle</span>
            <span className="text-[#F5F7FA]/35">·</span>
            <span className="font-mono-num">
              Round {game.roundNumber} of {game.totalRounds}
            </span>
            {game.phase === 'playing' && (
              <>
                <span className="text-[#F5F7FA]/35">·</span>
                <span
                  className={`font-mono-num ${
                    game.guessesRemaining <= 2 && !game.mySolved
                      ? 'text-amber-300 font-semibold'
                      : ''
                  }`}
                >
                  {game.guessesRemaining} of {game.maxGuesses} left
                </span>
                <span className="text-[#F5F7FA]/35">·</span>
                <span
                  className={`font-mono-num flex items-center gap-1 ${
                    remainingSec <= 10
                      ? 'text-rose-300 font-semibold'
                      : remainingSec <= 30
                      ? 'text-amber-300 font-semibold'
                      : 'text-[#F5F7FA]'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>{formatRoundTimer(remainingSec)}</span>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {game.phase === 'playing' && !game.myFinished && (
            <button
              type="button"
              onClick={onRevealAnswer}
              className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA]/75 hover:text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
              title="Reveal the country for yourself and end your turn with 0 points"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Reveal</span>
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

      {/* Center Stage: Pre-game 3-2-1 Countdown, 3-Round Final Podium, OR Interactive Dark-Mode Globe */}
      {game.phase === 'countdown' ? (
        <GameCountdown
          title="Globle"
          subtitle={`${game.totalRounds} rounds · ${game.maxGuesses} guesses · 3:00 per round`}
          countdownEndsServerTime={game.countdownEndsServerTime}
        />
      ) : game.phase === 'finished' ? (
        <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2">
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
                {game.winner ? `${game.winner.username} wins Globle` : 'Globle Complete'}
              </h2>
              <p className="text-xs text-[#F5F7FA]/55 mt-1 font-mono-num">
                {game.winner
                  ? `${game.winner.countriesSolved} of ${game.totalRounds} countries in ${game.winner.totalGuesses} ${
                      game.winner.totalGuesses === 1 ? 'guess' : 'guesses'
                    }`
                  : `${game.totalRounds} rounds completed`}
              </p>
            </div>

            <div className="w-full flex flex-col gap-1.5 max-h-[220px] overflow-y-auto thin-scroll">
              {game.standings.map((entry, idx) => {
                const isWinner = idx === 0 && entry.countriesSolved > 0;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl border ${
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
                          style={{ backgroundColor: entry.avatarColor || '#5D7B93' }}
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

                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-xs font-semibold text-[#F5F7FA]">
                        {entry.countriesSolved} of {game.totalRounds} found
                      </p>
                      <p className="font-mono-num text-[10.5px] text-[#F5F7FA]/55">
                        {entry.totalGuesses} {entry.totalGuesses === 1 ? 'guess' : 'guesses'} ·{' '}
                        {entry.totalPoints.toLocaleString()} pts
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-2.5 pt-1 w-full">
              {canControl && (
                <button
                  type="button"
                  onClick={onNextCountry}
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
                  className="glass-pill px-4 py-2.5 rounded-full text-xs font-medium text-[#F5F7FA]/85 cursor-pointer"
                >
                  Return to Room
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative my-1">
            {flashMessage && (
              <div className="popover-enter absolute top-1 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full glass-popover text-[11.5px] font-medium text-amber-200 whitespace-nowrap pointer-events-none">
                {flashMessage}
              </div>
            )}

            {/* Mobile compact status pill */}
            <div className="sm:hidden flex items-center gap-2 px-3 py-1 mb-1 rounded-full bg-white/[0.045] border border-white/[0.08] text-[11px] text-[#F5F7FA]/75 font-mono-num">
              <span>
                Round {game.roundNumber} of {game.totalRounds}
              </span>
              {game.phase === 'playing' && (
                <>
                  <span className="text-[#F5F7FA]/35">·</span>
                  <span>
                    {game.guessesRemaining} left
                  </span>
                  <span className="text-[#F5F7FA]/35">·</span>
                  <span
                    className={`flex items-center gap-1 ${
                      remainingSec <= 10
                        ? 'text-rose-300 font-semibold'
                        : remainingSec <= 30
                        ? 'text-amber-300 font-semibold'
                        : 'text-[#F5F7FA]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{formatRoundTimer(remainingSec)}</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex-1 min-h-0 w-full max-w-[440px] max-h-[440px] flex items-center justify-center relative">
              <GlobleGlobeCanvas
                guesses={displayGuesses}
                focusTarget={focusTarget}
                solvedCode={
                  game.phase === 'round_reveal' || game.myFinished
                    ? game.revealedCountry?.code ?? null
                    : null
                }
              />
            </div>

            {/* Quiet Floating Thermal Legend + Closest Indicator */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1 shrink-0">
              <div className="flex items-center gap-2.5 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-[10.5px] text-[#F5F7FA]/60">
                {THERMAL_LEGEND.map((item) => (
                  <span key={item.label} className="flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>

              {game.phase === 'playing' && !game.myFinished && closestGuess && (
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[11px] text-[#F5F7FA]/85">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: closestGuess.colorHex }}
                  />
                  <span>Closest: {closestGuess.countryName}</span>
                  <span className="font-mono-num text-[#F5F7FA]/60">
                    {closestGuess.isAdjacent
                      ? 'Adjacent'
                      : `${closestGuess.distanceKm.toLocaleString()} km`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Interactive Zone: Country Input, Waiting Banner, OR Round Reveal Banner */}
          <div className="w-full max-w-[500px] mx-auto shrink-0 z-30 pt-1">
            {game.phase === 'round_reveal' && game.revealedCountry ? (
              <div className="frosted-anchor rounded-[20px] px-4 py-3 flex flex-col gap-2.5 popover-enter">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-emerald-400/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                      {game.timedOut ? <Clock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#F5F7FA] truncate">
                        {game.timedOut ? "Time's up · " : ''}Round {game.roundNumber} answer: {game.revealedCountry.name}
                      </p>
                      <p className="text-[11px] text-[#F5F7FA]/55 mt-0.5">
                        {game.roundResults && game.roundResults.some((r) => r.solved)
                          ? `${game.roundResults.filter((r) => r.solved).length} of ${
                              game.roundResults.length
                            } players found it`
                          : 'Nobody found this country'}
                      </p>
                    </div>
                  </div>

                  {canControl && (
                    <button
                      type="button"
                      onClick={onNextCountry}
                      className="glass-cta px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <span>
                        {game.roundNumber < game.totalRounds ? 'Next Round' : 'Final Results'}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {game.roundResults && game.roundResults.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.08]">
                    {game.roundResults.map((res) => (
                      <span
                        key={res.userId}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border font-mono-num ${
                          res.solved
                            ? 'bg-emerald-400/12 border-emerald-400/30 text-emerald-200'
                            : 'bg-white/[0.04] border-white/[0.08] text-[#F5F7FA]/55'
                        }`}
                      >
                        {res.username} ·{' '}
                        {res.solved
                          ? `${res.guessCount} ${res.guessCount === 1 ? 'guess' : 'guesses'}`
                          : 'Missed'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : game.myFinished ? (
              <div className="frosted-anchor rounded-[20px] px-4 py-3 flex items-center justify-between gap-3 popover-enter">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      game.mySolved
                        ? 'bg-emerald-400/15 border border-emerald-400/35 text-emerald-300'
                        : 'bg-white/[0.07] border border-white/[0.14] text-[#F5F7FA]/75'
                    }`}
                  >
                    {game.mySolved ? (
                      <Check className="w-4 h-4" />
                    ) : game.myGaveUp ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#F5F7FA] truncate">
                      {game.mySolved
                        ? `Found ${game.revealedCountry?.name || 'it'} in ${game.myGuesses.length} ${
                            game.myGuesses.length === 1 ? 'guess' : 'guesses'
                          }`
                        : game.myGaveUp
                        ? `Answer was ${game.revealedCountry?.name || 'revealed'} · 0 pts`
                        : `Out of guesses · Answer was ${game.revealedCountry?.name || 'hidden'}`}
                    </p>
                    <p className="font-mono-num text-[11px] text-[#F5F7FA]/55 mt-0.5">
                      Waiting for others · {finishedPlayersCount} of {game.playerProgress.length}{' '}
                      done
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative">
                {/* Fuzzy Autocomplete Popover */}
                {dropdownOpen && suggestions.length > 0 && (
                  <div className="popover-enter absolute bottom-full inset-x-0 mb-2 rounded-[18px] glass-popover p-1.5 z-40 flex flex-col gap-0.5 max-h-[224px] overflow-y-auto thin-scroll">
                    {suggestions.map((country, idx) => {
                      const already = guessedCodeSet.has(country.code);
                      const active = idx === selectedIndex;
                      return (
                        <button
                          key={country.code}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectCountry(country);
                          }}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`w-full px-3 py-2 rounded-xl text-left text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-white/[0.12] text-[#F5F7FA]'
                              : 'text-[#F5F7FA]/82 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="font-medium truncate">{country.name}</span>
                          {already && (
                            <span className="text-[10.5px] text-[#F5F7FA]/45 shrink-0">
                              Already guessed
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <form onSubmit={handleFormSubmit} className="w-full">
                  <div className="glass-input rounded-full pl-3.5 pr-1.5 py-1.5 flex items-center gap-2">
                    <Search className="w-4 h-4 text-[#F5F7FA]/45 shrink-0" />
                    <input
                      ref={inputRef}
                      type="text"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setSelectedIndex(0);
                        setDropdownOpen(true);
                      }}
                      onFocus={() => setDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setDropdownOpen(false), 140)}
                      onKeyDown={handleKeyDown}
                      placeholder={`Guess a country (${game.guessesRemaining} left)...`}
                      aria-label="Guess a country"
                      autoComplete="off"
                      className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!query.trim()}
                      className="glass-cta h-8 px-4 rounded-full text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-default"
                    >
                      Guess
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default React.memo(GlobleBoard);
