import crypto from 'crypto';
import type {
  ClientGameState,
  GameLeaderboardEntry,
  GamePlayerRef,
  GlobleClientState,
  GlobleGuess,
  GloblePhase,
  GloblePlayerProgress,
  GloblePlayerRoundResult,
  GlobleStandingEntry,
  GtsAnswerMode,
  GtsChoiceOption,
  GtsClientState,
  GtsDifficulty,
  GtsGuessTarget,
  GtsPlayerRoundStatus,
  GtsPoolId,
  GtsRoundHistoryEntry,
  GtsRoundPromptType,
  GtsStatusChip,
  Room,
  User,
} from '../models';
import { parseAnyUrl } from '../utils/importer';
import { fisherYatesShuffle, ShuffledDeck } from './shuffledDeck';
import {
  classifyGlobleThermal,
  computeCountryDistance,
  CountryEntry,
  resolveCountryInput,
  SOVEREIGN_COUNTRIES,
} from './countriesData';
import { GTS_CURATED_POOLS } from './gtsPools';
import {
  buildSongDedupKey,
  cleanArtistName,
  cleanSongTitle,
  evaluateSongGuess,
  extractCleanTrackMeta,
  normalizeText,
} from './textNormalize';
import {
  GameTrackInput,
  prepareGameTrackAudio,
  PreparedGameAudio,
  revokeAudioToken,
  revokeRoomAudioTokens,
} from './gameAudioService';

const GLOBLE_TOTAL_ROUNDS = 3;
const GLOBLE_MAX_GUESSES = 10;
const GLOBLE_ROUND_DURATION_MS = 3 * 60 * 1000; // 3 minutes per Globle round
const GAME_COUNTDOWN_DURATION_MS = 3_000; // 3-2-1 countdown before any game begins

const GTS_ROUND_DURATION_MS = 25_000;
const GTS_REVEAL_DURATION_MS = 5_000;
const GTS_START_LEAD_MS = 450;

/**
 * Non-linear time bonus curve for Guess the Song:
 * - Fast answers under 3 seconds earn a substantial extra reflex bonus
 * - As guessing time increases, the time bonus decays steeply and becomes minimal late in the round
 */
function computeGtsSpeedBonus(
  elapsedMs: number,
  roundDurationMs: number
): { speedBonus: number; isLightning: boolean } {
  const safeDuration = Math.max(1000, roundDurationMs);
  const clampedElapsed = Math.max(0, Math.min(safeDuration, elapsedMs));
  const remainingRatio = Math.max(0, Math.min(1, (safeDuration - clampedElapsed) / safeDuration));
  const baseCurve = 100 * Math.pow(remainingRatio, 2.5);
  const isLightning = clampedElapsed <= 3000;
  const lightningExtra = isLightning
    ? 25 + 50 * Math.pow(1 - clampedElapsed / 3000, 1.2)
    : 0;
  return {
    speedBonus: Math.round(baseCurve + lightningExtra),
    isLightning,
  };
}

interface InternalGloblePlayerBoard {
  user: GamePlayerRef;
  guesses: GlobleGuess[];
  solved: boolean;
  finished: boolean;
  gaveUp?: boolean;
  pointsEarned: number;
}

interface InternalGlobleState {
  type: 'globle';
  sessionId: string;
  phase: GloblePhase;
  roundNumber: number; // 1..3
  totalRounds: number;
  maxGuesses: number;
  target: CountryEntry;
  playerBoards: Map<string, InternalGloblePlayerBoard>;
  standings: Map<string, GlobleStandingEntry>;
  roundFinalized: boolean;
  matchFinalized: boolean;
  startedAt: number;
  countdownEndsServerTime?: number;
  roundEndsServerTime?: number;
  roundDurationMs: number;
  timedOut: boolean;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
}

interface InternalGtsPreparedRound {
  track: GameTrackInput;
  audio: PreparedGameAudio;
  dedupKey: string;
  promptType: GtsRoundPromptType;
  choices?: GtsChoiceOption[];
  correctChoiceId?: string;
}

interface InternalGtsState {
  type: 'guess_the_song';
  sessionId: string;
  phase: 'loading' | 'countdown' | 'playing' | 'reveal' | 'finished';
  poolId: GtsPoolId;
  poolLabel: string;
  difficulty: GtsDifficulty;
  answerMode: GtsAnswerMode;
  guessTarget: GtsGuessTarget;
  deckKey: string;
  poolCandidates: GameTrackInput[];
  roundIndex: number; // 1-based once started
  totalRounds: number;
  currentRound: InternalGtsPreparedRound | null;
  pendingFirstRound: InternalGtsPreparedRound | null;
  nextPreloadPromise: Promise<InternalGtsPreparedRound | null> | null;
  nextPreloaded: InternalGtsPreparedRound | null;
  usedDedupKeys: Set<string>;
  advancingRound: boolean;
  roundStartServerTime: number;
  roundDurationMs: number;
  countdownEndsServerTime?: number;
  revealEndsServerTime?: number;
  playerStatuses: Map<string, GtsPlayerRoundStatus>;
  statusFeed: GtsStatusChip[];
  fastestSolver?: {
    userId: string;
    username: string;
    solveTimeMs: number;
  };
  roundHistory: GtsRoundHistoryEntry[];
  roundScores: Record<string, number>;
  startedAt: number;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  revealTimer: ReturnType<typeof setTimeout> | null;
  earlyRevealTimer: ReturnType<typeof setTimeout> | null;
}

type InternalActiveGame = InternalGlobleState | InternalGtsState;

interface RoomGameSession {
  activeGame: InternalActiveGame | null;
  globleDeck: ShuffledDeck<CountryEntry>;
  gtsDecks: Map<string, ShuffledDeck<GameTrackInput>>;
  gtsSeededHistory: Set<string>;
  leaderboard: Map<string, GameLeaderboardEntry>;
}

export interface GameManagerCallbacks {
  /** Broadcast personalized game state to each user in the room (strict privacy for Globle) */
  onSyncRoomGameState: (room: Room) => void;
  /** Send updated game state to a single user (e.g. private Globle guess while round is still active) */
  onSyncUserGameState: (room: Room, user: User) => void;
  onBroadcastLeaderboard: (roomId: string, leaderboard: GameLeaderboardEntry[]) => void;
  onRecordHistory: (roomId: string, gameType: 'globle' | 'guess_the_song', key: string) => void;
  onGtsSuspendPlayback: (room: Room) => void;
  onGtsRestorePlayback: (room: Room) => void;
  onGameError: (roomId: string, message: string, targetSocketId?: string) => void;
}

function toPlayerRef(user: User): GamePlayerRef {
  return {
    userId: user.id,
    username: user.username,
    avatar: user.avatar,
    avatarColor: user.avatarColor,
  };
}

function sortGlobleStandings(entries: GlobleStandingEntry[]): GlobleStandingEntry[] {
  return [...entries].sort(
    (a, b) =>
      b.countriesSolved - a.countriesSolved ||
      a.totalGuesses - b.totalGuesses ||
      a.allGuesses - b.allGuesses ||
      b.totalPoints - a.totalPoints
  );
}

export class GameManager {
  private sessions = new Map<string, RoomGameSession>();
  private callbacks: GameManagerCallbacks;

  constructor(callbacks: GameManagerCallbacks) {
    this.callbacks = callbacks;
  }

  private getOrCreateSession(roomId: string): RoomGameSession {
    let session = this.sessions.get(roomId);
    if (!session) {
      session = {
        activeGame: null,
        globleDeck: new ShuffledDeck<CountryEntry>(SOVEREIGN_COUNTRIES, {
          getKeys: (c) => [c.code],
          getPrimaryKey: (c) => c.code,
          boundaryExcludeCount: 25,
        }),
        gtsDecks: new Map(),
        gtsSeededHistory: new Set(),
        leaderboard: new Map(),
      };
      this.sessions.set(roomId, session);
    }
    return session;
  }

  private addScore(
    session: RoomGameSession,
    user: GamePlayerRef,
    points: number,
    mode: 'globle' | 'gts',
    wonRound: boolean
  ): void {
    let entry = session.leaderboard.get(user.userId);
    if (!entry) {
      entry = {
        userId: user.userId,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        totalScore: 0,
        globleScore: 0,
        gtsScore: 0,
        roundsWon: 0,
      };
      session.leaderboard.set(user.userId, entry);
    } else {
      entry.username = user.username;
      entry.avatar = user.avatar;
      entry.avatarColor = user.avatarColor;
    }

    entry.totalScore += points;
    if (mode === 'globle') entry.globleScore += points;
    else entry.gtsScore += points;
    if (wonRound) entry.roundsWon += 1;
  }

  getLeaderboard(roomId: string): GameLeaderboardEntry[] {
    const session = this.sessions.get(roomId);
    if (!session) return [];
    return Array.from(session.leaderboard.values()).sort(
      (a, b) => b.totalScore - a.totalScore || b.roundsWon - a.roundsWon
    );
  }

  isGuessTheSongActive(roomId: string): boolean {
    const active = this.sessions.get(roomId)?.activeGame;
    return Boolean(active && active.type === 'guess_the_song' && active.phase !== 'finished');
  }

  hasActiveGame(roomId: string): boolean {
    return Boolean(this.sessions.get(roomId)?.activeGame);
  }

  /**
   * Project server-authoritative game state for a specific user.
   * - In Globle 'playing' phase: ONLY includes that user's own private guesses (zero peeking at others!).
   * - In Guess the Song 'playing' phase: NEVER leaks track title, artist, thumbnail, or correctChoiceId.
   */
  getClientState(room: Room, viewerUserId?: string): ClientGameState | null {
    const active = this.sessions.get(room.id)?.activeGame;
    if (!active) return null;

    if (active.type === 'globle') {
      const myBoard = viewerUserId ? active.playerBoards.get(viewerUserId) : undefined;
      const myGuesses = myBoard ? myBoard.guesses : [];
      const mySolved = Boolean(myBoard?.solved);
      const myFinished = Boolean(myBoard?.finished);

      // Build sanitized non-spoiler progress list for all room users
      const progressMap = new Map<string, GloblePlayerProgress>();
      for (const u of room.users) {
        const b = active.playerBoards.get(u.id);
        progressMap.set(u.id, {
          userId: u.id,
          username: u.username,
          avatar: u.avatar,
          avatarColor: u.avatarColor,
          finished: Boolean(b?.finished),
        });
      }
      for (const [uid, b] of active.playerBoards.entries()) {
        if (!progressMap.has(uid)) {
          progressMap.set(uid, {
            userId: b.user.userId,
            username: b.user.username,
            avatar: b.user.avatar,
            avatarColor: b.user.avatarColor,
            finished: b.finished,
          });
        }
      }

      const sortedStandings = sortGlobleStandings(Array.from(active.standings.values()));
      const isRevealed = active.phase === 'round_reveal' || active.phase === 'finished';

      const payload: GlobleClientState = {
        type: 'globle',
        phase: active.phase,
        roundNumber: active.roundNumber,
        totalRounds: active.totalRounds,
        maxGuesses: active.maxGuesses,
        myGuesses,
        guessesRemaining: Math.max(0, active.maxGuesses - myGuesses.length),
        mySolved,
        myFinished,
        myGaveUp: Boolean(myBoard?.gaveUp),
        playerProgress: Array.from(progressMap.values()),
        standings: sortedStandings,
        startedAt: active.startedAt,
        countdownEndsServerTime:
          active.phase === 'countdown' ? active.countdownEndsServerTime : undefined,
        roundEndsServerTime:
          active.phase === 'playing' ? active.roundEndsServerTime : undefined,
        roundDurationMs: active.roundDurationMs,
        timedOut: active.timedOut || undefined,
      };

      // Strictly per-viewer reveal: only show the country to THIS player once they finish/reveal
      // OR once the entire round is revealed for everyone. Never leaks to players still guessing!
      if (isRevealed || myFinished) {
        payload.revealedCountry = {
          code: active.target.code,
          name: active.target.name,
          lat: active.target.lat,
          lng: active.target.lng,
        };
      }

      if (isRevealed) {
        const results: GloblePlayerRoundResult[] = Array.from(active.playerBoards.values())
          .map((b) => ({
            userId: b.user.userId,
            username: b.user.username,
            avatar: b.user.avatar,
            avatarColor: b.user.avatarColor,
            solved: b.solved,
            guessCount: b.guesses.length,
            guesses: b.guesses,
            pointsEarned: b.pointsEarned,
          }))
          .sort((a, b) => {
            if (a.solved !== b.solved) return a.solved ? -1 : 1;
            return a.guessCount - b.guessCount;
          });
        payload.roundResults = results;
      }

      if (active.phase === 'finished') {
        const top = sortedStandings[0] || null;
        payload.winner = top && top.countriesSolved > 0 ? top : null;
      }

      return payload;
    }

    // Guess the Song client projection — strict anti-cheat masking
    const isCountdown = active.phase === 'countdown';
    const isReveal = active.phase === 'reveal';
    const isPlaying = active.phase === 'playing';
    const isFinished = active.phase === 'finished';
    const currentAudio = active.currentRound?.audio || null;

    let winner: GtsClientState['winner'] = undefined;
    if (isFinished) {
      const userMap = new Map<string, User>();
      for (const u of room.users) userMap.set(u.id, u);
      const entries = Object.entries(active.roundScores)
        .map(([uid, score]) => {
          const u = userMap.get(uid);
          const st = active.playerStatuses.get(uid);
          return {
            userId: uid,
            username: u?.username || st?.username || 'Listener',
            avatar: u?.avatar || st?.avatar,
            avatarColor: u?.avatarColor || st?.avatarColor,
            score,
          };
        })
        .sort((a, b) => b.score - a.score);
      winner = entries[0] && entries[0].score > 0 ? entries[0] : null;
    }

    const payload: GtsClientState = {
      type: 'guess_the_song',
      phase: active.phase,
      poolId: active.poolId,
      poolLabel: active.poolLabel,
      difficulty: active.difficulty,
      answerMode: active.answerMode,
      guessTarget: active.guessTarget,
      roundPromptType: active.currentRound?.promptType || (active.guessTarget === 'artist' ? 'artist' : active.guessTarget === 'title' ? 'title' : 'both'),
      roundIndex: active.roundIndex,
      totalRounds: active.totalRounds,
      roundToken: isPlaying || isReveal ? currentAudio?.roundToken ?? null : null,
      audioUrl: isPlaying || isReveal ? currentAudio?.audioUrl ?? null : null,
      clipStartOffsetSec: currentAudio?.clipStartOffsetSec ?? 0,
      roundStartServerTime: active.roundStartServerTime,
      roundDurationMs: active.roundDurationMs,
      countdownEndsServerTime: isCountdown ? active.countdownEndsServerTime : undefined,
      revealEndsServerTime: isReveal ? active.revealEndsServerTime : undefined,
      nextPreloadAudioUrl: isCountdown
        ? active.pendingFirstRound?.audio.audioUrl ?? null
        : isReveal && active.nextPreloaded
        ? active.nextPreloaded.audio.audioUrl
        : null,
      choices:
        (isPlaying || isReveal) && active.answerMode === 'multiple_choice'
          ? active.currentRound?.choices
          : undefined,
      correctChoiceId: isReveal ? active.currentRound?.correctChoiceId : undefined,
      playerStatuses: Array.from(active.playerStatuses.values()),
      statusFeed: active.statusFeed,
      fastestSolver: active.fastestSolver,
      winner,
      roundHistory: active.roundHistory,
      roundScores: { ...active.roundScores },
      startedAt: active.startedAt,
    };

    if (isReveal && currentAudio) {
      payload.revealTrack = {
        title: currentAudio.revealTitle,
        artist: currentAudio.revealArtist,
        thumbnail: currentAudio.revealThumbnail,
      };
    }

    return payload;
  }

  /**
   * Seed cross-room exclusion history from clients' localStorage.
   */
  seedHistory(
    roomId: string,
    payload: { globleKeys?: string[]; gtsKeys?: string[] }
  ): void {
    const session = this.getOrCreateSession(roomId);
    if (Array.isArray(payload.globleKeys) && payload.globleKeys.length > 0) {
      session.globleDeck.seedUsedKeys(payload.globleKeys.slice(0, 300));
    }
    if (Array.isArray(payload.gtsKeys) && payload.gtsKeys.length > 0) {
      const cleaned = payload.gtsKeys
        .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        .slice(0, 300);
      for (const k of cleaned) session.gtsSeededHistory.add(k);
      for (const deck of session.gtsDecks.values()) {
        deck.seedUsedKeys(cleaned);
      }
    }
  }

  // ============================================================================
  // GLOBLE ENGINE (3-Round Private Competitive Match, 10 Guesses Per Player)
  // ============================================================================

  private ensureGloblePlayerBoard(
    game: InternalGlobleState,
    user: User
  ): InternalGloblePlayerBoard {
    let board = game.playerBoards.get(user.id);
    if (!board) {
      board = {
        user: toPlayerRef(user),
        guesses: [],
        solved: false,
        finished: false,
        pointsEarned: 0,
      };
      game.playerBoards.set(user.id, board);
    } else {
      board.user = toPlayerRef(user);
    }

    if (!game.standings.has(user.id)) {
      game.standings.set(user.id, {
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        countriesSolved: 0,
        totalGuesses: 0,
        allGuesses: 0,
        totalPoints: 0,
      });
    } else {
      const st = game.standings.get(user.id)!;
      st.username = user.username;
      st.avatar = user.avatar;
      st.avatarColor = user.avatarColor;
    }

    return board;
  }

  private teardownGlobleTimers(game: InternalGlobleState): void {
    if (game.countdownTimer) {
      clearTimeout(game.countdownTimer);
      game.countdownTimer = null;
    }
    if (game.roundTimer) {
      clearTimeout(game.roundTimer);
      game.roundTimer = null;
    }
  }

  private startGlobleRoundTimer(
    room: Room,
    session: RoomGameSession,
    game: InternalGlobleState
  ): void {
    this.teardownGlobleTimers(game);
    const now = Date.now();
    game.startedAt = now;
    game.roundEndsServerTime = now + game.roundDurationMs;
    game.timedOut = false;

    const expectedSessionId = game.sessionId;
    const expectedRound = game.roundNumber;
    game.roundTimer = setTimeout(() => {
      const live = this.sessions.get(room.id)?.activeGame;
      if (
        !live ||
        live.type !== 'globle' ||
        live.sessionId !== expectedSessionId ||
        live.roundNumber !== expectedRound ||
        live.phase !== 'playing' ||
        live.roundFinalized
      ) {
        return;
      }
      live.timedOut = true;
      this.finalizeGlobleRound(room, session, live);
    }, game.roundDurationMs);
    game.roundTimer.unref?.();
  }

  private finalizeGlobleRound(
    room: Room,
    session: RoomGameSession,
    game: InternalGlobleState
  ): void {
    if (game.roundFinalized) return;
    game.roundFinalized = true;
    this.teardownGlobleTimers(game);
    game.roundEndsServerTime = undefined;

    // Make sure all connected room users appear in roundResults & standings
    for (const u of room.users) {
      this.ensureGloblePlayerBoard(game, u);
    }

    for (const board of game.playerBoards.values()) {
      board.finished = true;
      const standing = game.standings.get(board.user.userId);
      if (standing) {
        standing.allGuesses += board.guesses.length;
        if (board.solved) {
          standing.countriesSolved += 1;
          standing.totalGuesses += board.guesses.length;
          standing.totalPoints += board.pointsEarned;
        }
      }
      if (board.solved && board.pointsEarned > 0) {
        this.addScore(session, board.user, board.pointsEarned, 'globle', true);
      }
    }

    game.phase = 'round_reveal';
    this.callbacks.onRecordHistory(room.id, 'globle', game.target.code);
    this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));
    this.callbacks.onSyncRoomGameState(room);
  }

  private finalizeGlobleMatch(
    room: Room,
    session: RoomGameSession,
    game: InternalGlobleState
  ): void {
    if (game.matchFinalized) return;
    game.matchFinalized = true;
    this.teardownGlobleTimers(game);
    game.phase = 'finished';

    const sorted = sortGlobleStandings(Array.from(game.standings.values()));
    const winner = sorted[0];
    if (winner && winner.countriesSolved > 0) {
      // Match champion bonus on room leaderboard
      const champBonus = 250;
      winner.totalPoints += champBonus;
      this.addScore(
        session,
        {
          userId: winner.userId,
          username: winner.username,
          avatar: winner.avatar,
          avatarColor: winner.avatarColor,
        },
        champBonus,
        'globle',
        true
      );
      this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));
    }

    this.callbacks.onSyncRoomGameState(room);
  }

  startGloble(room: Room, excludeSeedKeys?: string[]): void {
    const session = this.getOrCreateSession(room.id);

    // Tear down any previous game cleanly
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
      revokeRoomAudioTokens(room.id);
      this.callbacks.onGtsRestorePlayback(room);
    } else if (session.activeGame?.type === 'globle') {
      this.teardownGlobleTimers(session.activeGame);
    }

    if (Array.isArray(excludeSeedKeys) && excludeSeedKeys.length > 0) {
      session.globleDeck.seedUsedKeys(excludeSeedKeys.slice(0, 300));
    }

    const target = session.globleDeck.draw();
    if (!target) return;

    const now = Date.now();
    const sessionId = crypto.randomUUID();
    const game: InternalGlobleState = {
      type: 'globle',
      sessionId,
      phase: 'countdown',
      roundNumber: 1,
      totalRounds: GLOBLE_TOTAL_ROUNDS,
      maxGuesses: GLOBLE_MAX_GUESSES,
      target,
      playerBoards: new Map(),
      standings: new Map(),
      roundFinalized: false,
      matchFinalized: false,
      startedAt: now,
      countdownEndsServerTime: now + GAME_COUNTDOWN_DURATION_MS,
      roundEndsServerTime: undefined,
      roundDurationMs: GLOBLE_ROUND_DURATION_MS,
      timedOut: false,
      countdownTimer: null,
      roundTimer: null,
    };

    for (const u of room.users) {
      this.ensureGloblePlayerBoard(game, u);
    }

    session.activeGame = game;
    this.callbacks.onSyncRoomGameState(room);

    // 3-2-1 countdown before Round 1 begins
    game.countdownTimer = setTimeout(() => {
      const live = this.sessions.get(room.id)?.activeGame;
      if (
        !live ||
        live.type !== 'globle' ||
        live.sessionId !== sessionId ||
        live.phase !== 'countdown'
      ) {
        return;
      }
      live.countdownTimer = null;
      live.countdownEndsServerTime = undefined;
      live.phase = 'playing';
      this.startGlobleRoundTimer(room, session, live);
      this.callbacks.onSyncRoomGameState(room);
    }, GAME_COUNTDOWN_DURATION_MS);
    game.countdownTimer.unref?.();
  }

  nextGlobleRound(room: Room): void {
    const session = this.getOrCreateSession(room.id);
    if (session.activeGame?.type !== 'globle') {
      this.startGloble(room);
      return;
    }

    const game = session.activeGame;
    if (game.phase === 'countdown') return;

    // If we just finished Round 3 reveal, transition to the final match podium with winner & confetti!
    if (game.phase === 'round_reveal' && game.roundNumber >= game.totalRounds) {
      this.finalizeGlobleMatch(room, session, game);
      return;
    }

    // If match already finished, start a brand new 3-round match
    if (game.phase === 'finished') {
      this.startGloble(room);
      return;
    }

    const target = session.globleDeck.draw();
    if (!target) return;

    this.teardownGlobleTimers(game);
    game.phase = 'playing';
    game.roundNumber += 1;
    game.target = target;
    game.playerBoards.clear();
    game.roundFinalized = false;
    game.timedOut = false;

    for (const u of room.users) {
      this.ensureGloblePlayerBoard(game, u);
    }

    this.startGlobleRoundTimer(room, session, game);
    this.callbacks.onSyncRoomGameState(room);
  }

  submitGlobleGuess(
    room: Room,
    user: User,
    rawInput: string
  ):
    | { ok: true; solved: boolean; guess: GlobleGuess }
    | { ok: false; reason: 'no_game' | 'round_over' | 'already_finished' | 'invalid_country' }
    | { ok: false; reason: 'duplicate'; country: { code: string; name: string; lat: number; lng: number } } {
    const session = this.sessions.get(room.id);
    if (!session || session.activeGame?.type !== 'globle') {
      return { ok: false, reason: 'no_game' };
    }
    const game = session.activeGame;
    if (game.phase !== 'playing') {
      return { ok: false, reason: 'round_over' };
    }
    if (game.roundEndsServerTime && Date.now() >= game.roundEndsServerTime) {
      game.timedOut = true;
      this.finalizeGlobleRound(room, session, game);
      return { ok: false, reason: 'round_over' };
    }

    const board = this.ensureGloblePlayerBoard(game, user);
    if (board.finished) {
      return { ok: false, reason: 'already_finished' };
    }

    const country = resolveCountryInput(rawInput);
    if (!country) {
      return { ok: false, reason: 'invalid_country' };
    }

    // Duplicate prevention within THIS player's own board
    const existing = board.guesses.find((g) => g.countryCode === country.code);
    if (existing) {
      return {
        ok: false,
        reason: 'duplicate',
        country: {
          code: country.code,
          name: country.name,
          lat: country.lat,
          lng: country.lng,
        },
      };
    }

    const isCorrect = country.code === game.target.code;
    const { distanceKm, isAdjacent } = isCorrect
      ? { distanceKm: 0, isAdjacent: false }
      : computeCountryDistance(country.code, game.target.code);

    const { tier, colorHex } = classifyGlobleThermal(isCorrect, distanceKm, isAdjacent);

    const guess: GlobleGuess = {
      countryCode: country.code,
      countryName: country.name,
      lat: country.lat,
      lng: country.lng,
      distanceKm,
      isAdjacent,
      tier,
      colorHex,
      guessedBy: toPlayerRef(user),
      timestamp: Date.now(),
    };

    board.guesses.push(guess);
    board.guesses.sort((a, b) => {
      if (a.tier === 'correct') return -1;
      if (b.tier === 'correct') return 1;
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      return b.timestamp - a.timestamp;
    });

    if (isCorrect) {
      board.solved = true;
      board.finished = true;
      board.pointsEarned = Math.max(100, 1000 - (board.guesses.length - 1) * 90);
    } else if (board.guesses.length >= game.maxGuesses) {
      board.finished = true;
      board.pointsEarned = 0;
    }

    // Check if ALL currently connected players in the room have finished this round
    const allFinished =
      room.users.length > 0 &&
      room.users.every((u) => game.playerBoards.get(u.id)?.finished === true);

    if (allFinished) {
      this.finalizeGlobleRound(room, session, game);
    } else if (board.finished) {
      // Broadcast sanitized progress update (ONLY finished: true — never leaks guesses or solved status!)
      this.callbacks.onSyncRoomGameState(room);
    } else {
      // Only update the guessing player's private board (zero leak to anyone else!)
      this.callbacks.onSyncUserGameState(room, user);
    }

    return { ok: true, solved: isCorrect, guess };
  }

  /**
   * Personal Reveal / Give Up for a single player in Globle.
   * Ends ONLY this player's turn with 0 points and reveals the hidden country strictly to them,
   * while all other players keep guessing undisturbed. Transitions the round to 'round_reveal'
   * only once every connected player has finished.
   */
  revealGlobleAnswer(room: Room, user: User): boolean {
    const session = this.sessions.get(room.id);
    if (!session || session.activeGame?.type !== 'globle') return false;
    const game = session.activeGame;
    if (game.phase !== 'playing') return false;

    const board = this.ensureGloblePlayerBoard(game, user);
    if (board.finished) return false;

    board.solved = false;
    board.finished = true;
    board.gaveUp = true;
    board.pointsEarned = 0;

    const allFinished =
      room.users.length > 0 &&
      room.users.every((u) => game.playerBoards.get(u.id)?.finished === true);

    if (allFinished) {
      this.finalizeGlobleRound(room, session, game);
    } else {
      // Sync personalized state to each user:
      // - This player receives myFinished: true, myGaveUp: true, and revealedCountry
      // - Other unfinished players only see this player marked Done in playerProgress (zero spoiler!)
      this.callbacks.onSyncRoomGameState(room);
    }

    return true;
  }

  /**
   * If a player leaves mid-round in Globle, check if all remaining players are already finished.
   */
  onRoomMembersChanged(room: Room): void {
    const session = this.sessions.get(room.id);
    if (!session || !session.activeGame) return;

    if (session.activeGame.type === 'globle' && session.activeGame.phase === 'playing') {
      const game = session.activeGame;
      if (
        room.users.length > 0 &&
        room.users.every((u) => game.playerBoards.get(u.id)?.finished === true)
      ) {
        this.finalizeGlobleRound(room, session, game);
      } else {
        this.callbacks.onSyncRoomGameState(room);
      }
    }
  }

  // ============================================================================
  // GUESS THE SONG ENGINE (Easy / Medium / Hard + MC vs Manual + Songs/Artists/Both)
  // ============================================================================

  private getOrCreateGtsDeck(
    session: RoomGameSession,
    deckKey: string,
    candidates: GameTrackInput[]
  ): ShuffledDeck<GameTrackInput> {
    let deck = session.gtsDecks.get(deckKey);
    if (!deck) {
      deck = new ShuffledDeck<GameTrackInput>(candidates, {
        getKeys: (t) => {
          const keys = [buildSongDedupKey(t.artist, t.title)];
          if (t.id) keys.push(`id:${t.id}`);
          if (t.videoId) keys.push(`vid:${t.videoId}`);
          return keys;
        },
        getPrimaryKey: (t) => buildSongDedupKey(t.artist, t.title),
        boundaryExcludeCount: 25,
      });
      if (session.gtsSeededHistory.size > 0) {
        deck.seedUsedKeys(Array.from(session.gtsSeededHistory));
      }
      session.gtsDecks.set(deckKey, deck);
    }
    return deck;
  }

  private teardownGtsTimers(game: InternalGtsState): void {
    if (game.countdownTimer) {
      clearTimeout(game.countdownTimer);
      game.countdownTimer = null;
    }
    if (game.roundTimer) {
      clearTimeout(game.roundTimer);
      game.roundTimer = null;
    }
    if (game.revealTimer) {
      clearTimeout(game.revealTimer);
      game.revealTimer = null;
    }
    if (game.earlyRevealTimer) {
      clearTimeout(game.earlyRevealTimer);
      game.earlyRevealTimer = null;
    }
  }

  private pickRoundPromptType(
    answerMode: GtsAnswerMode,
    guessTarget: GtsGuessTarget,
    nextRoundIndex: number
  ): GtsRoundPromptType {
    if (guessTarget === 'title') return 'title';
    if (guessTarget === 'artist') return 'artist';
    if (guessTarget === 'both') {
      // Multiple choice asks one clear question per round, so 'both' mixes title & artist cleanly
      if (answerMode === 'multiple_choice') {
        return nextRoundIndex % 2 === 1 ? 'title' : 'artist';
      }
      return 'both';
    }
    // 'mixed' (Medium mode): balanced mix of title and artist questions
    if (nextRoundIndex % 2 === 0) return 'artist';
    if (nextRoundIndex % 3 === 0) return crypto.randomInt(0, 2) === 0 ? 'title' : 'artist';
    return 'title';
  }

  private buildMultipleChoiceOptions(
    correctTrack: GameTrackInput,
    promptType: GtsRoundPromptType,
    poolCandidates: GameTrackInput[]
  ): { choices: GtsChoiceOption[]; correctChoiceId: string } {
    const isArtistQ = promptType === 'artist';
    const correctLabel = isArtistQ
      ? cleanArtistName(correctTrack.artist)
      : cleanSongTitle(correctTrack.title);
    const correctNorm = normalizeText(correctLabel);

    const seenNorms = new Set<string>([correctNorm]);
    const distractorLabels: string[] = [];

    const collectFrom = (list: GameTrackInput[]) => {
      const shuffled = fisherYatesShuffle(list);
      for (const item of shuffled) {
        if (distractorLabels.length >= 3) break;
        const label = isArtistQ ? cleanArtistName(item.artist) : cleanSongTitle(item.title);
        const norm = normalizeText(label);
        if (!norm || norm.length < 2 || seenNorms.has(norm)) continue;
        seenNorms.add(norm);
        distractorLabels.push(label);
      }
    };

    // Draw distractors from the active pool first so choices feel stylistically cohesive
    collectFrom(poolCandidates);
    // Fallback to Global Hits if a tiny custom playlist has fewer than 4 distinct titles/artists
    if (distractorLabels.length < 3) {
      collectFrom(
        GTS_CURATED_POOLS['global-hits'].tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
        }))
      );
    }

    const rawOptions = fisherYatesShuffle([
      { label: correctLabel, isCorrect: true },
      ...distractorLabels.slice(0, 3).map((label) => ({ label, isCorrect: false })),
    ]);

    const optionIds = ['a', 'b', 'c', 'd'];
    let correctChoiceId = 'a';
    const choices: GtsChoiceOption[] = rawOptions.map((opt, idx) => {
      const id = optionIds[idx] || String(idx);
      if (opt.isCorrect) correctChoiceId = id;
      return { id, label: opt.label };
    });

    return { choices, correctChoiceId };
  }

  private async resolveNextPlayableGtsTrack(
    roomId: string,
    deck: ShuffledDeck<GameTrackInput>,
    game: InternalGtsState,
    targetRoundNumber: number
  ): Promise<InternalGtsPreparedRound | null> {
    const sessionId = game.sessionId;
    const maxAttempts = Math.min(12, Math.max(1, deck.poolSize));
    const currentKey = game.currentRound?.dedupKey || null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const live = this.sessions.get(roomId)?.activeGame;
      if (!live || live.type !== 'guess_the_song' || live.sessionId !== sessionId) {
        return null;
      }

      const candidate = deck.draw();
      if (!candidate) return null;

      const candidateKey = buildSongDedupKey(candidate.artist, candidate.title);
      // Never repeat the immediately playing song or any song already played in this match (when pool permits)
      if (
        deck.poolSize > 1 &&
        (candidateKey === currentKey ||
          (deck.poolSize > game.usedDedupKeys.size && game.usedDedupKeys.has(candidateKey)))
      ) {
        continue;
      }

      const audio = await prepareGameTrackAudio(roomId, candidate);
      if (audio) {
        const promptType = this.pickRoundPromptType(
          game.answerMode,
          game.guessTarget,
          targetRoundNumber
        );
        const mc =
          game.answerMode === 'multiple_choice'
            ? this.buildMultipleChoiceOptions(candidate, promptType, game.poolCandidates)
            : null;

        return {
          track: candidate,
          audio,
          dedupKey: candidateKey,
          promptType,
          choices: mc?.choices,
          correctChoiceId: mc?.correctChoiceId,
        };
      }
    }
    return null;
  }

  async startGuessTheSong(
    room: Room,
    options: {
      poolId: GtsPoolId;
      rounds: number;
      difficulty?: GtsDifficulty;
      answerMode?: GtsAnswerMode;
      guessTarget?: GtsGuessTarget;
      customPlaylistUrl?: string;
      excludeSeedKeys?: string[];
    },
    requesterSocketId?: string
  ): Promise<void> {
    const session = this.getOrCreateSession(room.id);

    if (Array.isArray(options.excludeSeedKeys) && options.excludeSeedKeys.length > 0) {
      this.seedHistory(room.id, { gtsKeys: options.excludeSeedKeys });
    }

    const requestedRounds = [5, 10, 15].includes(options.rounds) ? options.rounds : 10;

    // Resolve difficulty preset + explicit answerMode & guessTarget overrides
    let difficulty: GtsDifficulty = options.difficulty || 'hard';
    let answerMode: GtsAnswerMode = options.answerMode || 'manual';
    let guessTarget: GtsGuessTarget = options.guessTarget || 'both';

    if (options.difficulty === 'easy' && !options.answerMode && !options.guessTarget) {
      answerMode = 'multiple_choice';
      guessTarget = 'title';
    } else if (options.difficulty === 'medium' && !options.answerMode && !options.guessTarget) {
      answerMode = 'multiple_choice';
      guessTarget = 'mixed';
    } else if (options.difficulty === 'hard' && !options.answerMode && !options.guessTarget) {
      answerMode = 'manual';
      guessTarget = 'both';
    } else {
      // Infer clean preset badge if custom choices match a preset exactly
      if (answerMode === 'multiple_choice' && guessTarget === 'title') difficulty = 'easy';
      else if (answerMode === 'multiple_choice' && (guessTarget === 'mixed' || guessTarget === 'both')) difficulty = 'medium';
      else if (answerMode === 'manual' && guessTarget === 'both') difficulty = 'hard';
      else difficulty = 'custom';
    }

    // Tear down any previous game cleanly (keep room music playing smoothly at ducked volume during loading & countdown!)
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
      revokeRoomAudioTokens(room.id);
    } else if (session.activeGame?.type === 'globle') {
      this.teardownGlobleTimers(session.activeGame);
    }

    let poolLabel = 'Global Hits';
    let deckKey = `curated:${options.poolId}`;
    let candidates: GameTrackInput[] = [];

    if (options.poolId === 'custom') {
      const url = String(options.customPlaylistUrl || '').trim();
      if (!url) {
        this.callbacks.onGameError(
          room.id,
          'Paste a Spotify, YouTube, or Apple Music playlist link to start.',
          requesterSocketId
        );
        return;
      }

      const loadingSessionId = crypto.randomUUID();
      session.activeGame = {
        type: 'guess_the_song',
        sessionId: loadingSessionId,
        phase: 'loading',
        poolId: 'custom',
        poolLabel: 'Custom Playlist',
        difficulty,
        answerMode,
        guessTarget,
        deckKey: 'custom:loading',
        poolCandidates: [],
        roundIndex: 0,
        totalRounds: requestedRounds,
        currentRound: null,
        pendingFirstRound: null,
        nextPreloadPromise: null,
        nextPreloaded: null,
        usedDedupKeys: new Set(),
        advancingRound: false,
        roundStartServerTime: 0,
        roundDurationMs: GTS_ROUND_DURATION_MS,
        playerStatuses: new Map(),
        statusFeed: [],
        roundHistory: [],
        roundScores: {},
        startedAt: Date.now(),
        countdownTimer: null,
        roundTimer: null,
        revealTimer: null,
        earlyRevealTimer: null,
      };
      this.callbacks.onSyncRoomGameState(room);

      try {
        const parsed = await Promise.race([
          parseAnyUrl(url),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Playlist import timed out')), 25_000)
          ),
        ]);

        if (
          session.activeGame?.type !== 'guess_the_song' ||
          session.activeGame.sessionId !== loadingSessionId
        ) {
          return;
        }

        if (!parsed.tracks || parsed.tracks.length === 0) {
          throw new Error('No playable tracks found in that playlist');
        }

        poolLabel = parsed.title.slice(0, 48) || 'Custom Playlist';
        const urlHash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
        deckKey = `custom:${urlHash}`;

        candidates = parsed.tracks.map((t, idx) => {
          const clean = extractCleanTrackMeta(t.title, t.author);
          return {
            id: t.videoId || `custom-${urlHash}-${idx}`,
            videoId: t.videoId || undefined,
            title: clean.title,
            artist: clean.artist,
            thumbnail: t.thumbnail || '',
          };
        });
      } catch (err: any) {
        if (
          session.activeGame?.type === 'guess_the_song' &&
          session.activeGame.sessionId === loadingSessionId
        ) {
          session.activeGame = null;
          this.callbacks.onGtsRestorePlayback(room);
          this.callbacks.onSyncRoomGameState(room);
        }
        this.callbacks.onGameError(
          room.id,
          err?.message || 'Could not load that playlist. Make sure it is public.',
          requesterSocketId
        );
        return;
      }
    } else {
      const def = GTS_CURATED_POOLS[options.poolId] || GTS_CURATED_POOLS['global-hits'];
      poolLabel = def.label;
      deckKey = `curated:${def.id}`;
      candidates = def.tracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        alternateTitles: t.alternateTitles,
        alternateArtists: t.alternateArtists,
      }));
    }

    const deck = this.getOrCreateGtsDeck(session, deckKey, candidates);
    if (deck.poolSize === 0) {
      session.activeGame = null;
      this.callbacks.onGtsRestorePlayback(room);
      this.callbacks.onSyncRoomGameState(room);
      this.callbacks.onGameError(room.id, 'No playable songs found for this mode.', requesterSocketId);
      return;
    }

    const totalRounds = Math.min(requestedRounds, deck.poolSize);
    const sessionId = crypto.randomUUID();
    const gtsState: InternalGtsState = {
      type: 'guess_the_song',
      sessionId,
      phase: 'loading',
      poolId: options.poolId,
      poolLabel,
      difficulty,
      answerMode,
      guessTarget,
      deckKey,
      poolCandidates: candidates,
      roundIndex: 0,
      totalRounds,
      currentRound: null,
      pendingFirstRound: null,
      nextPreloadPromise: null,
      nextPreloaded: null,
      usedDedupKeys: new Set(),
      advancingRound: false,
      roundStartServerTime: 0,
      roundDurationMs: GTS_ROUND_DURATION_MS,
      playerStatuses: new Map(),
      statusFeed: [],
      roundHistory: [],
      roundScores: {},
      startedAt: Date.now(),
      countdownTimer: null,
      roundTimer: null,
      revealTimer: null,
      earlyRevealTimer: null,
    };

    session.activeGame = gtsState;
    this.callbacks.onSyncRoomGameState(room);

    // Resolve and verify Round 1 audio BEFORE starting the 3-2-1 countdown so playback is instant on "GO!"
    const firstRound = await this.resolveNextPlayableGtsTrack(room.id, deck, gtsState, 1);

    const liveAfterLoad = this.sessions.get(room.id)?.activeGame;
    if (
      !liveAfterLoad ||
      liveAfterLoad.type !== 'guess_the_song' ||
      liveAfterLoad.sessionId !== sessionId
    ) {
      if (firstRound) revokeAudioToken(firstRound.audio.roundToken);
      return;
    }

    if (!firstRound) {
      session.activeGame = null;
      this.callbacks.onGtsRestorePlayback(room);
      this.callbacks.onSyncRoomGameState(room);
      this.callbacks.onGameError(
        room.id,
        'Could not load playable audio for this pool. Please try another mode.',
        requesterSocketId
      );
      return;
    }

    // Enter synchronized 3-2-1 countdown while room music continues softly at ducked volume
    // and clients preload Track 1's verified audio buffer!
    gtsState.pendingFirstRound = firstRound;
    gtsState.phase = 'countdown';
    gtsState.countdownEndsServerTime = Date.now() + GAME_COUNTDOWN_DURATION_MS;
    this.callbacks.onSyncRoomGameState(room);

    gtsState.countdownTimer = setTimeout(() => {
      const live = this.sessions.get(room.id)?.activeGame;
      if (
        !live ||
        live.type !== 'guess_the_song' ||
        live.sessionId !== sessionId ||
        live.phase !== 'countdown'
      ) {
        return;
      }
      live.countdownTimer = null;
      live.countdownEndsServerTime = undefined;

      const preparedFirst = live.pendingFirstRound;
      live.pendingFirstRound = null;
      if (!preparedFirst) {
        this.advanceGtsToNextRound(room, live, deck).catch((err) => {
          console.error('[GameManager] Failed to start GTS round 1:', err);
        });
        return;
      }

      // Cleanly suspend/stash room music right as Round 1 mystery clip begins
      this.callbacks.onGtsSuspendPlayback(room);
      this.startGtsRoundWithPrepared(room, live, deck, preparedFirst, 1);
    }, GAME_COUNTDOWN_DURATION_MS);
    gtsState.countdownTimer.unref?.();
  }

  private beginPreloadingNextRound(
    room: Room,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>
  ): void {
    if (game.roundIndex >= game.totalRounds) return;
    if (game.nextPreloadPromise || game.nextPreloaded) return;

    const sessionId = game.sessionId;
    const targetRoundNum = game.roundIndex + 1;

    const preloadPromise = this.resolveNextPlayableGtsTrack(room.id, deck, game, targetRoundNum)
      .then((prepared) => {
        const live = this.sessions.get(room.id)?.activeGame;
        if (!live || live.type !== 'guess_the_song' || live.sessionId !== sessionId) {
          if (prepared) revokeAudioToken(prepared.audio.roundToken);
          return null;
        }

        // Critical anti-repeat guard: if the game already advanced to or past targetRoundNum
        // while this preload was in flight, do NOT write it into nextPreloaded!
        if (live.roundIndex >= targetRoundNum || live.nextPreloadPromise !== preloadPromise) {
          if (
            prepared &&
            prepared.audio.roundToken !== live.currentRound?.audio.roundToken
          ) {
            revokeAudioToken(prepared.audio.roundToken);
          }
          return null;
        }

        live.nextPreloadPromise = null;
        live.nextPreloaded = prepared;
        if (live.phase === 'reveal' && prepared) {
          this.callbacks.onSyncRoomGameState(room);
        }
        return prepared;
      })
      .catch(() => {
        const live = this.sessions.get(room.id)?.activeGame;
        if (
          live &&
          live.type === 'guess_the_song' &&
          live.sessionId === sessionId &&
          live.nextPreloadPromise === preloadPromise
        ) {
          live.nextPreloadPromise = null;
        }
        return null;
      });

    game.nextPreloadPromise = preloadPromise;
  }

  private startGtsRoundWithPrepared(
    room: Room,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>,
    prepared: InternalGtsPreparedRound,
    roundIdx: number
  ): void {
    this.teardownGtsTimers(game);

    game.roundIndex = roundIdx;
    game.phase = 'playing';
    game.currentRound = prepared;
    game.usedDedupKeys.add(prepared.dedupKey);
    game.roundStartServerTime = Date.now() + GTS_START_LEAD_MS;
    game.roundDurationMs = GTS_ROUND_DURATION_MS;
    game.countdownEndsServerTime = undefined;
    game.revealEndsServerTime = undefined;
    game.playerStatuses.clear();
    game.statusFeed = [];
    game.fastestSolver = undefined;

    for (const u of room.users) {
      game.playerStatuses.set(u.id, {
        userId: u.id,
        username: u.username,
        avatar: u.avatar,
        avatarColor: u.avatarColor,
        guessedArtist: false,
        guessedTitle: false,
        solved: false,
        answeredWrong: false,
        pointsEarnedThisRound: 0,
      });
    }

    this.callbacks.onSyncRoomGameState(room);

    if (game.roundIndex < game.totalRounds) {
      this.beginPreloadingNextRound(room, game, deck);
    }

    const expectedSessionId = game.sessionId;
    const expectedRoundIdx = game.roundIndex;
    game.roundTimer = setTimeout(() => {
      const liveGame = this.sessions.get(room.id)?.activeGame;
      if (
        !liveGame ||
        liveGame.type !== 'guess_the_song' ||
        liveGame.sessionId !== expectedSessionId ||
        liveGame.roundIndex !== expectedRoundIdx ||
        liveGame.phase !== 'playing'
      ) {
        return;
      }
      this.enterGtsRevealPhase(room, liveGame, deck);
    }, GTS_ROUND_DURATION_MS + GTS_START_LEAD_MS);
    game.roundTimer.unref?.();
  }

  private async advanceGtsToNextRound(
    room: Room,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>
  ): Promise<void> {
    if (game.advancingRound) return;
    game.advancingRound = true;

    try {
      this.teardownGtsTimers(game);

      const prevToken = game.currentRound?.audio.roundToken || null;
      const prevDedupKey = game.currentRound?.dedupKey || null;
      const nextIdx = game.roundIndex + 1;

      if (nextIdx > game.totalRounds) {
        game.phase = 'finished';
        game.currentRound = null;
        if (prevToken) revokeAudioToken(prevToken);
        if (game.nextPreloaded) {
          revokeAudioToken(game.nextPreloaded.audio.roundToken);
          game.nextPreloaded = null;
        }
        game.nextPreloadPromise = null;
        // Restore stashed room music cleanly on match completion (softly ducked on podium)
        this.callbacks.onGtsRestorePlayback(room);
        this.callbacks.onSyncRoomGameState(room);
        return;
      }

      let prepared: InternalGtsPreparedRound | null = game.nextPreloaded;
      const inFlight = game.nextPreloadPromise;
      game.nextPreloaded = null;
      game.nextPreloadPromise = null;

      if (!prepared && inFlight) {
        prepared = await inFlight;
        // Defensive clear in case .then() wrote back before nullification
        if (game.nextPreloaded === prepared) {
          game.nextPreloaded = null;
        }
      }

      // Guard against any stale/duplicate preloaded round or duplicate audio token
      if (
        prepared &&
        (prepared.audio.roundToken === prevToken ||
          (deck.poolSize > 1 &&
            (prepared.dedupKey === prevDedupKey ||
              (deck.poolSize > game.usedDedupKeys.size &&
                game.usedDedupKeys.has(prepared.dedupKey)))))
      ) {
        if (prepared.audio.roundToken !== prevToken) {
          revokeAudioToken(prepared.audio.roundToken);
        }
        prepared = null;
      }

      if (!prepared) {
        if (game.phase !== 'loading') {
          game.phase = 'loading';
          this.callbacks.onSyncRoomGameState(room);
        }
        prepared = await this.resolveNextPlayableGtsTrack(room.id, deck, game, nextIdx);
      }

      const live = this.sessions.get(room.id)?.activeGame;
      if (!live || live.type !== 'guess_the_song' || live.sessionId !== game.sessionId) {
        if (prepared) revokeAudioToken(prepared.audio.roundToken);
        return;
      }

      // Only revoke previous round's audio token if it differs from the newly prepared token
      if (prevToken && prevToken !== prepared?.audio.roundToken) {
        revokeAudioToken(prevToken);
      }

      if (!prepared) {
        game.phase = 'finished';
        game.currentRound = null;
        this.callbacks.onGtsRestorePlayback(room);
        this.callbacks.onSyncRoomGameState(room);
        return;
      }

      this.startGtsRoundWithPrepared(room, game, deck, prepared, nextIdx);
    } finally {
      game.advancingRound = false;
    }
  }

  private enterGtsRevealPhase(
    room: Room,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>
  ): void {
    if (game.phase !== 'playing') return;
    this.teardownGtsTimers(game);

    game.phase = 'reveal';
    game.revealEndsServerTime = Date.now() + GTS_REVEAL_DURATION_MS;

    if (game.currentRound) {
      const { audio, dedupKey } = game.currentRound;
      game.roundHistory.push({
        roundIndex: game.roundIndex,
        title: audio.revealTitle,
        artist: audio.revealArtist,
        thumbnail: audio.revealThumbnail,
        fastestSolver: game.fastestSolver
          ? {
              username: game.fastestSolver.username,
              solveTimeMs: game.fastestSolver.solveTimeMs,
            }
          : undefined,
      });
      this.callbacks.onRecordHistory(room.id, 'guess_the_song', dedupKey);
    }

    if (game.roundIndex < game.totalRounds) {
      this.beginPreloadingNextRound(room, game, deck);
    }

    this.callbacks.onSyncRoomGameState(room);
    this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));

    const expectedSessionId = game.sessionId;
    const expectedRoundIdx = game.roundIndex;
    game.revealTimer = setTimeout(() => {
      const liveGame = this.sessions.get(room.id)?.activeGame;
      if (
        !liveGame ||
        liveGame.type !== 'guess_the_song' ||
        liveGame.sessionId !== expectedSessionId ||
        liveGame.roundIndex !== expectedRoundIdx ||
        liveGame.phase !== 'reveal'
      ) {
        return;
      }
      this.advanceGtsToNextRound(room, liveGame, deck).catch((err) => {
        console.error('[GameManager] Failed to advance GTS round:', err);
      });
    }, GTS_REVEAL_DURATION_MS);
    game.revealTimer.unref?.();
  }

  private checkEarlyGtsReveal(
    room: Room,
    session: RoomGameSession,
    game: InternalGtsState
  ): void {
    const allDone =
      room.users.length > 0 &&
      room.users.every((u) => {
        const st = game.playerStatuses.get(u.id);
        return Boolean(st && (st.solved || st.answeredWrong));
      });

    if (!allDone) return;

    const deck = session.gtsDecks.get(game.deckKey);
    if (!deck) return;

    if (game.earlyRevealTimer) {
      clearTimeout(game.earlyRevealTimer);
    }

    const expectedSessionId = game.sessionId;
    const expectedRoundIdx = game.roundIndex;
    game.earlyRevealTimer = setTimeout(() => {
      const liveGame = this.sessions.get(room.id)?.activeGame;
      if (
        liveGame &&
        liveGame.type === 'guess_the_song' &&
        liveGame.sessionId === expectedSessionId &&
        liveGame.roundIndex === expectedRoundIdx &&
        liveGame.phase === 'playing'
      ) {
        liveGame.earlyRevealTimer = null;
        this.enterGtsRevealPhase(room, liveGame, deck);
      }
    }, 450);
    game.earlyRevealTimer.unref?.();
  }

  submitGtsChoice(
    room: Room,
    user: User,
    choiceId: string
  ): { accepted: boolean; correct: boolean; pointsEarned: number } {
    const session = this.sessions.get(room.id);
    if (
      !session ||
      session.activeGame?.type !== 'guess_the_song' ||
      session.activeGame.phase !== 'playing' ||
      session.activeGame.answerMode !== 'multiple_choice'
    ) {
      return { accepted: false, correct: false, pointsEarned: 0 };
    }

    const game = session.activeGame;
    const currentRound = game.currentRound;
    if (!currentRound || !currentRound.correctChoiceId) {
      return { accepted: false, correct: false, pointsEarned: 0 };
    }

    let status = game.playerStatuses.get(user.id);
    if (!status) {
      status = {
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        guessedArtist: false,
        guessedTitle: false,
        solved: false,
        answeredWrong: false,
        pointsEarnedThisRound: 0,
      };
      game.playerStatuses.set(user.id, status);
    }

    if (status.solved || status.answeredWrong) {
      return { accepted: false, correct: false, pointsEarned: 0 };
    }

    status.selectedChoiceId = choiceId;
    const isCorrect = choiceId === currentRound.correctChoiceId;
    const now = Date.now();

    if (isCorrect) {
      const elapsedMs = Math.max(200, now - game.roundStartServerTime);
      const { speedBonus, isLightning } = computeGtsSpeedBonus(elapsedMs, game.roundDurationMs);
      const pointsEarned = 100 + speedBonus;

      status.solved = true;
      status.solveTimeMs = elapsedMs;
      if (currentRound.promptType === 'artist') status.guessedArtist = true;
      else status.guessedTitle = true;
      status.pointsEarnedThisRound += pointsEarned;

      if (!game.fastestSolver || elapsedMs < game.fastestSolver.solveTimeMs) {
        game.fastestSolver = {
          userId: user.id,
          username: user.username,
          solveTimeMs: elapsedMs,
        };
      }

      game.statusFeed.push({
        id: crypto.randomUUID(),
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        kind: 'solved',
        text: isLightning
          ? `⚡ ${user.username} got it in ${(elapsedMs / 1000).toFixed(1)}s`
          : `${user.username} got it in ${(elapsedMs / 1000).toFixed(1)}s`,
        timestamp: now,
      });
      if (game.statusFeed.length > 16) {
        game.statusFeed = game.statusFeed.slice(-16);
      }

      game.roundScores[user.id] = (game.roundScores[user.id] || 0) + pointsEarned;
      const isFirstSolver = game.fastestSolver?.userId === user.id;
      this.addScore(session, toPlayerRef(user), pointsEarned, 'gts', isFirstSolver);

      this.callbacks.onSyncRoomGameState(room);
      this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));
      this.checkEarlyGtsReveal(room, session, game);

      return { accepted: true, correct: true, pointsEarned };
    }

    status.answeredWrong = true;
    this.callbacks.onSyncRoomGameState(room);
    this.checkEarlyGtsReveal(room, session, game);
    return { accepted: true, correct: false, pointsEarned: 0 };
  }

  submitGtsGuess(
    room: Room,
    user: User,
    rawGuess: string
  ): {
    accepted: boolean;
    matchedArtist: boolean;
    matchedTitle: boolean;
    solvedNow: boolean;
    pointsEarned: number;
  } {
    const session = this.sessions.get(room.id);
    if (
      !session ||
      session.activeGame?.type !== 'guess_the_song' ||
      session.activeGame.phase !== 'playing' ||
      session.activeGame.answerMode !== 'manual'
    ) {
      return { accepted: false, matchedArtist: false, matchedTitle: false, solvedNow: false, pointsEarned: 0 };
    }

    const game = session.activeGame;
    const currentRound = game.currentRound;
    if (!currentRound) {
      return { accepted: false, matchedArtist: false, matchedTitle: false, solvedNow: false, pointsEarned: 0 };
    }

    let status = game.playerStatuses.get(user.id);
    if (!status) {
      status = {
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        guessedArtist: false,
        guessedTitle: false,
        solved: false,
        pointsEarnedThisRound: 0,
      };
      game.playerStatuses.set(user.id, status);
    } else {
      status.username = user.username;
      status.avatar = user.avatar;
      status.avatarColor = user.avatarColor;
    }

    if (status.solved) {
      return { accepted: false, matchedArtist: false, matchedTitle: false, solvedNow: false, pointsEarned: 0 };
    }

    const target = currentRound.track;
    const promptType = currentRound.promptType;
    const evalRes = evaluateSongGuess(rawGuess, {
      title: target.title,
      artist: target.artist,
      alternateTitles: target.alternateTitles,
      alternateArtists: target.alternateArtists,
    });

    const allowArtist = promptType === 'both' || promptType === 'artist';
    const allowTitle = promptType === 'both' || promptType === 'title';

    const newlyArtist = allowArtist && evalRes.matchedArtist && !status.guessedArtist;
    const newlyTitle = allowTitle && evalRes.matchedTitle && !status.guessedTitle;

    if (!newlyArtist && !newlyTitle) {
      return { accepted: true, matchedArtist: false, matchedTitle: false, solvedNow: false, pointsEarned: 0 };
    }

    let pointsEarned = 0;
    if (promptType === 'both') {
      if (newlyArtist) {
        status.guessedArtist = true;
        pointsEarned += 50;
      }
      if (newlyTitle) {
        status.guessedTitle = true;
        pointsEarned += 100;
      }
    } else if (promptType === 'artist' && newlyArtist) {
      status.guessedArtist = true;
      pointsEarned += 100;
    } else if (promptType === 'title' && newlyTitle) {
      status.guessedTitle = true;
      pointsEarned += 100;
    }

    const solvedNow =
      (promptType === 'both' && status.guessedArtist && status.guessedTitle) ||
      (promptType === 'artist' && status.guessedArtist) ||
      (promptType === 'title' && status.guessedTitle);

    const now = Date.now();

    if (solvedNow) {
      const elapsedMs = Math.max(200, now - game.roundStartServerTime);
      const { speedBonus, isLightning } = computeGtsSpeedBonus(elapsedMs, game.roundDurationMs);
      const fullSolveBonus = promptType === 'both' ? 50 : 0;
      pointsEarned += speedBonus + fullSolveBonus;

      status.solved = true;
      status.solveTimeMs = elapsedMs;

      if (!game.fastestSolver || elapsedMs < game.fastestSolver.solveTimeMs) {
        game.fastestSolver = {
          userId: user.id,
          username: user.username,
          solveTimeMs: elapsedMs,
        };
      }

      game.statusFeed.push({
        id: crypto.randomUUID(),
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        kind: 'solved',
        text: isLightning
          ? `⚡ ${user.username} solved it in ${(elapsedMs / 1000).toFixed(1)}s`
          : `${user.username} solved it in ${(elapsedMs / 1000).toFixed(1)}s`,
        timestamp: now,
      });
    } else if (newlyArtist) {
      game.statusFeed.push({
        id: crypto.randomUUID(),
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        kind: 'artist',
        text: `${user.username} guessed the artist`,
        timestamp: now,
      });
    } else if (newlyTitle) {
      game.statusFeed.push({
        id: crypto.randomUUID(),
        userId: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: user.avatarColor,
        kind: 'title',
        text: `${user.username} guessed the song`,
        timestamp: now,
      });
    }

    if (game.statusFeed.length > 16) {
      game.statusFeed = game.statusFeed.slice(-16);
    }

    status.pointsEarnedThisRound += pointsEarned;
    game.roundScores[user.id] = (game.roundScores[user.id] || 0) + pointsEarned;

    const isFirstSolver = solvedNow && game.fastestSolver?.userId === user.id;
    this.addScore(session, toPlayerRef(user), pointsEarned, 'gts', isFirstSolver);

    this.callbacks.onSyncRoomGameState(room);
    this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));
    this.checkEarlyGtsReveal(room, session, game);

    return {
      accepted: true,
      matchedArtist: newlyArtist,
      matchedTitle: newlyTitle,
      solvedNow,
      pointsEarned,
    };
  }

  skipGtsRound(room: Room): boolean {
    const session = this.sessions.get(room.id);
    if (!session || session.activeGame?.type !== 'guess_the_song') return false;
    const game = session.activeGame;
    if (game.phase !== 'playing') return false;

    const deck = session.gtsDecks.get(game.deckKey);
    if (!deck) return false;

    this.enterGtsRevealPhase(room, game, deck);
    return true;
  }

  isChatSpoiler(roomId: string, text: string): boolean {
    const active = this.sessions.get(roomId)?.activeGame;
    if (!active) return false;

    if (active.type === 'globle' && active.phase === 'playing') {
      const direct = resolveCountryInput(text);
      if (direct && direct.code === active.target.code) return true;
      const normText = normalizeText(text);
      const normTarget = normalizeText(active.target.name);
      if (normTarget.length >= 4 && normText.includes(normTarget)) return true;
      return false;
    }

    if (
      active.type !== 'guess_the_song' ||
      active.phase !== 'playing' ||
      !active.currentRound
    ) {
      return false;
    }
    const target = active.currentRound.track;
    const res = evaluateSongGuess(text, {
      title: target.title,
      artist: target.artist,
      alternateTitles: target.alternateTitles,
      alternateArtists: target.alternateArtists,
    });
    return res.matchedArtist || res.matchedTitle;
  }

  endGame(room: Room): void {
    const session = this.sessions.get(room.id);
    if (!session || !session.activeGame) return;

    const wasGts = session.activeGame.type === 'guess_the_song';
    if (session.activeGame.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
      revokeRoomAudioTokens(room.id);
    } else if (session.activeGame.type === 'globle') {
      this.teardownGlobleTimers(session.activeGame);
    }

    session.activeGame = null;
    this.callbacks.onSyncRoomGameState(room);

    if (wasGts) {
      this.callbacks.onGtsRestorePlayback(room);
    }
  }

  cleanupRoom(roomId: string): void {
    const session = this.sessions.get(roomId);
    if (!session) return;
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
    } else if (session.activeGame?.type === 'globle') {
      this.teardownGlobleTimers(session.activeGame);
    }
    revokeRoomAudioTokens(roomId);
    this.sessions.delete(roomId);
  }
}
