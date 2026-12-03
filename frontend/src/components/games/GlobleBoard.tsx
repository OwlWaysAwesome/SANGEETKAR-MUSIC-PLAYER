import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Search,
  X,
} from 'lucide-react';
import { searchClientCountries, type ClientCountry } from '../../lib/globleCountries';
import type { GlobleDuplicateNotice } from '../../hooks/useGameSync';
import type { GlobleClientState } from '../../types/room';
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
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    nonce: number;
    pulse?: boolean;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastGuessTimestampRef = useRef<number>(0);

  const guessedCodeSet = useMemo(
    () => new Set(game.guesses.map((g) => g.countryCode)),
    [game.guesses]
  );

  const suggestions = useMemo(() => searchClientCountries(query, 6), [query]);

  // Reset input & focus on new round
  useEffect(() => {
    setQuery('');
    setSelectedIndex(0);
    setDropdownOpen(false);
    setFlashMessage(null);
    lastGuessTimestampRef.current = 0;
  }, [game.roundNumber]);

  // Auto-rotate globe smoothly toward the latest guess or solved/revealed country
  useEffect(() => {
    if (game.solved && game.solvedCountry) {
      setFocusTarget({
        lat: game.solvedCountry.lat,
        lng: game.solvedCountry.lng,
        nonce: Date.now(),
        pulse: true,
      });
      return;
    }

    if (game.guesses.length === 0) return;
    let latest = game.guesses[0];
    for (const g of game.guesses) {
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
  }, [game.guesses, game.solved, game.solvedCountry]);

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
    onSubmitGuess(country.code);
    setQuery('');
    setSelectedIndex(0);
    setDropdownOpen(false);
    inputRef.current?.focus();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (game.solved) return;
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
    () => game.guesses.find((g) => g.tier !== 'correct') || null,
    [game.guesses]
  );

  return (
    <section className="flex-1 min-h-0 w-full flex flex-col justify-between relative px-3 sm:px-6 pt-1 pb-2 overflow-hidden">
      {/* Top Bar: Back to Deck + Round Pill + Reveal & End Game */}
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
            <span className="font-mono-num">Round {game.roundNumber}</span>
            <span className="text-[#F5F7FA]/35">·</span>
            <span className="font-mono-num">
              {game.guesses.filter((g) => !(game.revealedByGiveUp && g.tier === 'correct')).length}{' '}
              guesses
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!game.solved && canControl && (
            <button
              type="button"
              onClick={onRevealAnswer}
              className="glass-pill h-8 px-3 rounded-full text-xs font-medium text-[#F5F7FA]/75 hover:text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
              title="Reveal the mystery country with 0 points"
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

      {/* Center Interactive 3D Dark-Mode Globe */}
      <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center relative my-1">
        {flashMessage && (
          <div className="popover-enter absolute top-1 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full glass-popover text-[11.5px] font-medium text-amber-200 whitespace-nowrap pointer-events-none">
            {flashMessage}
          </div>
        )}

        <div className="w-full h-full max-w-[460px] max-h-[460px] flex items-center justify-center relative">
          <GlobleGlobeCanvas
            guesses={game.guesses}
            focusTarget={focusTarget}
            solvedCode={game.solvedCountry?.code ?? null}
          />
        </div>

        {/* Quiet Floating Thermal Legend + Closest Indicator */}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-1 shrink-0">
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

          {!game.solved && closestGuess && (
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

      {/* Bottom Interactive Zone: Country Autocomplete Input OR Post-Solve Summary Banner */}
      <div className="w-full max-w-[460px] mx-auto shrink-0 z-30 pt-1">
        {game.solved && game.solvedCountry ? (
          <div className="frosted-anchor rounded-[20px] px-4 py-3 flex items-center justify-between gap-3 popover-enter">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  game.revealedByGiveUp
                    ? 'bg-white/[0.08] border border-white/[0.14] text-[#F5F7FA]/80'
                    : 'bg-emerald-400/15 border border-emerald-400/35 text-emerald-300'
                }`}
              >
                {game.revealedByGiveUp ? (
                  <Eye className="w-4 h-4" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#F5F7FA] truncate">
                  {game.revealedByGiveUp
                    ? `Mystery country was ${game.solvedCountry.name}`
                    : `${game.solvedBy?.username || 'Someone'} found ${game.solvedCountry.name} in ${
                        game.solvedInGuesses || 1
                      } ${(game.solvedInGuesses || 1) === 1 ? 'guess' : 'guesses'}`}
                </p>
                <p className="font-mono-num text-[11px] text-[#F5F7FA]/55 mt-0.5">
                  {game.revealedByGiveUp
                    ? '0 pts awarded'
                    : `+${game.pointsAwarded || 0} pts awarded`}
                </p>
              </div>
            </div>

            {canControl && (
              <button
                type="button"
                onClick={onNextCountry}
                className="glass-cta px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span>Next Country</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div className="relative">
            {/* Fuzzy Autocomplete Popover (opens upward cleanly above input) */}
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
                  placeholder="Guess any sovereign country..."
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
    </section>
  );
};

export default GlobleBoard;
