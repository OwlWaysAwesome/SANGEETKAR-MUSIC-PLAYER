import crypto from 'crypto';
import type {
  ClientGameState,
  GameLeaderboardEntry,
  GamePlayerRef,
  GlobleClientState,
  GlobleGuess,
  GtsClientState,
  GtsPlayerRoundStatus,
  GtsPoolId,
  GtsRoundHistoryEntry,
  GtsStatusChip,
  Room,
  User,
} from '../models';
import { parseAnyUrl } from '../utils/importer';
import { ShuffledDeck } from './shuffledDeck';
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
  evaluateSongGuess,
  extractCleanTrackMeta,
} from './textNormalize';
import {
  GameTrackInput,
  prepareGameTrackAudio,
  PreparedGameAudio,
  revokeAudioToken,
  revokeRoomAudioTokens,
} from './gameAudioService';

const GTS_ROUND_DURATION_MS = 25_000;
const GTS_REVEAL_DURATION_MS = 5_000;
const GTS_START_LEAD_MS = 450;

interface InternalGlobleState {
  type: 'globle';
  roundNumber: number;
  target: CountryEntry;
  guesses: GlobleGuess[];
  solved: boolean;
  revealedByGiveUp: boolean;
  solvedBy?: GamePlayerRef;
  solvedInGuesses?: number;
  pointsAwarded?: number;
  startedAt: number;
}

interface InternalGtsPreparedRound {
  track: GameTrackInput;
  audio: PreparedGameAudio;
  dedupKey: string;
}

interface InternalGtsState {
  type: 'guess_the_song';
  sessionId: string;
  phase: 'loading' | 'playing' | 'reveal' | 'finished';
  poolId: GtsPoolId;
  poolLabel: string;
  deckKey: string;
  roundIndex: number; // 1-based once started
  totalRounds: number;
  currentRound: InternalGtsPreparedRound | null;
  nextPreloadPromise: Promise<InternalGtsPreparedRound | null> | null;
  nextPreloaded: InternalGtsPreparedRound | null;
  roundStartServerTime: number;
  roundDurationMs: number;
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
  roundTimer: ReturnType<typeof setTimeout> | null;
  revealTimer: ReturnType<typeof setTimeout> | null;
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
  onBroadcastState: (roomId: string, state: ClientGameState | null) => void;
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
   * Project server-authoritative game state into a strictly sanitized client payload.
   * NEVER leaks the hidden Globle country or unrevealed Guess the Song track metadata.
   */
  getClientState(roomId: string): ClientGameState | null {
    const active = this.sessions.get(roomId)?.activeGame;
    if (!active) return null;

    if (active.type === 'globle') {
      const payload: GlobleClientState = {
        type: 'globle',
        roundNumber: active.roundNumber,
        guesses: active.guesses,
        solved: active.solved,
        revealedByGiveUp: active.revealedByGiveUp || undefined,
        solvedBy: active.solvedBy,
        solvedInGuesses: active.solvedInGuesses,
        pointsAwarded: active.pointsAwarded,
        startedAt: active.startedAt,
      };
      if (active.solved) {
        payload.solvedCountry = {
          code: active.target.code,
          name: active.target.name,
          lat: active.target.lat,
          lng: active.target.lng,
        };
      }
      return payload;
    }

    // Guess the Song client projection — strict anti-cheat masking
    const isReveal = active.phase === 'reveal';
    const isPlaying = active.phase === 'playing';
    const currentAudio = active.currentRound?.audio || null;

    const payload: GtsClientState = {
      type: 'guess_the_song',
      phase: active.phase,
      poolId: active.poolId,
      poolLabel: active.poolLabel,
      roundIndex: active.roundIndex,
      totalRounds: active.totalRounds,
      roundToken: isPlaying || isReveal ? currentAudio?.roundToken ?? null : null,
      audioUrl: isPlaying || isReveal ? currentAudio?.audioUrl ?? null : null,
      clipStartOffsetSec: currentAudio?.clipStartOffsetSec ?? 0,
      roundStartServerTime: active.roundStartServerTime,
      roundDurationMs: active.roundDurationMs,
      revealEndsServerTime: isReveal ? active.revealEndsServerTime : undefined,
      // Only send opaque preload URL during reveal so next round transitions with zero dead air
      nextPreloadAudioUrl:
        isReveal && active.nextPreloaded ? active.nextPreloaded.audio.audioUrl : null,
      playerStatuses: Array.from(active.playerStatuses.values()),
      statusFeed: active.statusFeed,
      fastestSolver: active.fastestSolver,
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
  // GLOBLE ENGINE
  // ============================================================================

  startGloble(room: Room, excludeSeedKeys?: string[]): void {
    const session = this.getOrCreateSession(room.id);

    // If Guess the Song was active, tear it down and restore room music cleanly
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
      revokeRoomAudioTokens(room.id);
      this.callbacks.onGtsRestorePlayback(room);
    }

    if (Array.isArray(excludeSeedKeys) && excludeSeedKeys.length > 0) {
      session.globleDeck.seedUsedKeys(excludeSeedKeys.slice(0, 300));
    }

    const prevRoundNum =
      session.activeGame?.type === 'globle' ? session.activeGame.roundNumber : 0;
    const target = session.globleDeck.draw();
    if (!target) return;

    session.activeGame = {
      type: 'globle',
      roundNumber: prevRoundNum + 1,
      target,
      guesses: [],
      solved: false,
      revealedByGiveUp: false,
      startedAt: Date.now(),
    };

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
  }

  nextGlobleRound(room: Room): void {
    const session = this.getOrCreateSession(room.id);
    if (session.activeGame?.type !== 'globle') {
      this.startGloble(room);
      return;
    }

    const target = session.globleDeck.draw();
    if (!target) return;

    session.activeGame = {
      type: 'globle',
      roundNumber: session.activeGame.roundNumber + 1,
      target,
      guesses: [],
      solved: false,
      revealedByGiveUp: false,
      startedAt: Date.now(),
    };

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
  }

  submitGlobleGuess(
    room: Room,
    user: User,
    rawInput: string
  ):
    | { ok: true; solved: boolean; guess: GlobleGuess }
    | { ok: false; reason: 'no_game' | 'already_solved' | 'invalid_country' }
    | { ok: false; reason: 'duplicate'; country: { code: string; name: string; lat: number; lng: number } } {
    const session = this.sessions.get(room.id);
    if (!session || session.activeGame?.type !== 'globle') {
      return { ok: false, reason: 'no_game' };
    }
    const game = session.activeGame;
    if (game.solved) {
      return { ok: false, reason: 'already_solved' };
    }

    const country = resolveCountryInput(rawInput);
    if (!country) {
      return { ok: false, reason: 'invalid_country' };
    }

    // Duplicate prevention within the current round
    const existing = game.guesses.find((g) => g.countryCode === country.code);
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

    game.guesses.push(guess);
    // Keep live-sorted closest-first (correct answer at top, then adjacent, then ascending km)
    game.guesses.sort((a, b) => {
      if (a.tier === 'correct') return -1;
      if (b.tier === 'correct') return 1;
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      return b.timestamp - a.timestamp;
    });

    if (isCorrect) {
      const totalGuesses = game.guesses.length;
      const points = Math.max(100, 1000 - (totalGuesses - 1) * 45);
      game.solved = true;
      game.revealedByGiveUp = false;
      game.solvedBy = toPlayerRef(user);
      game.solvedInGuesses = totalGuesses;
      game.pointsAwarded = points;

      this.addScore(session, toPlayerRef(user), points, 'globle', true);
      this.callbacks.onRecordHistory(room.id, 'globle', game.target.code);
      this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));
    }

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
    return { ok: true, solved: isCorrect, guess };
  }

  /**
   * Give up / Reveal current mystery country (awards 0 points, focuses globe, enables Next Country).
   */
  revealGlobleAnswer(room: Room, user: User): boolean {
    const session = this.sessions.get(room.id);
    if (!session || session.activeGame?.type !== 'globle') return false;
    const game = session.activeGame;
    if (game.solved) return false;

    const target = game.target;
    const revealEntry: GlobleGuess = {
      countryCode: target.code,
      countryName: target.name,
      lat: target.lat,
      lng: target.lng,
      distanceKm: 0,
      isAdjacent: false,
      tier: 'correct',
      colorHex: classifyGlobleThermal(true, 0, false).colorHex,
      guessedBy: toPlayerRef(user),
      timestamp: Date.now(),
    };

    game.guesses.unshift(revealEntry);
    game.solved = true;
    game.revealedByGiveUp = true;
    game.solvedBy = toPlayerRef(user);
    game.solvedInGuesses = game.guesses.length - 1;
    game.pointsAwarded = 0;

    this.callbacks.onRecordHistory(room.id, 'globle', target.code);
    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
    return true;
  }

  // ============================================================================
  // GUESS THE SONG ENGINE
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
    if (game.roundTimer) {
      clearTimeout(game.roundTimer);
      game.roundTimer = null;
    }
    if (game.revealTimer) {
      clearTimeout(game.revealTimer);
      game.revealTimer = null;
    }
  }

  private async resolveNextPlayableGtsTrack(
    roomId: string,
    deck: ShuffledDeck<GameTrackInput>,
    sessionId: string
  ): Promise<InternalGtsPreparedRound | null> {
    const maxAttempts = Math.min(8, Math.max(1, deck.poolSize));
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // Bail if game session changed or ended mid-resolution
      const live = this.sessions.get(roomId)?.activeGame;
      if (!live || live.type !== 'guess_the_song' || live.sessionId !== sessionId) {
        return null;
      }

      const candidate = deck.draw();
      if (!candidate) return null;

      const audio = await prepareGameTrackAudio(roomId, candidate);
      if (audio) {
        return {
          track: candidate,
          audio,
          dedupKey: buildSongDedupKey(candidate.artist, candidate.title),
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

    // Tear down any existing GTS game timers/tokens first
    const wasAlreadyGts = session.activeGame?.type === 'guess_the_song';
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
      revokeRoomAudioTokens(room.id);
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

      // Immediately enter loading state and pause room playback while importing playlist
      if (!wasAlreadyGts) {
        this.callbacks.onGtsSuspendPlayback(room);
      }

      const loadingSessionId = crypto.randomUUID();
      session.activeGame = {
        type: 'guess_the_song',
        sessionId: loadingSessionId,
        phase: 'loading',
        poolId: 'custom',
        poolLabel: 'Custom Playlist',
        deckKey: 'custom:loading',
        roundIndex: 0,
        totalRounds: requestedRounds,
        currentRound: null,
        nextPreloadPromise: null,
        nextPreloaded: null,
        roundStartServerTime: 0,
        roundDurationMs: GTS_ROUND_DURATION_MS,
        playerStatuses: new Map(),
        statusFeed: [],
        roundHistory: [],
        roundScores: {},
        startedAt: Date.now(),
        roundTimer: null,
        revealTimer: null,
      };
      this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));

      try {
        const parsed = await Promise.race([
          parseAnyUrl(url),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Playlist import timed out')), 25_000)
          ),
        ]);

        // Ensure room hasn't ended/switched games during async import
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
          this.callbacks.onBroadcastState(room.id, null);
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

      if (!wasAlreadyGts) {
        this.callbacks.onGtsSuspendPlayback(room);
      }
    }

    const deck = this.getOrCreateGtsDeck(session, deckKey, candidates);
    if (deck.poolSize === 0) {
      session.activeGame = null;
      this.callbacks.onGtsRestorePlayback(room);
      this.callbacks.onBroadcastState(room.id, null);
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
      deckKey,
      roundIndex: 0,
      totalRounds,
      currentRound: null,
      nextPreloadPromise: null,
      nextPreloaded: null,
      roundStartServerTime: 0,
      roundDurationMs: GTS_ROUND_DURATION_MS,
      playerStatuses: new Map(),
      statusFeed: [],
      roundHistory: [],
      roundScores: {},
      startedAt: Date.now(),
      roundTimer: null,
      revealTimer: null,
    };

    session.activeGame = gtsState;
    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));

    await this.advanceGtsToNextRound(room, gtsState, deck);
  }

  private beginPreloadingNextRound(
    roomId: string,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>
  ): void {
    if (game.roundIndex >= game.totalRounds) return;
    if (game.nextPreloadPromise || game.nextPreloaded) return;

    const sessionId = game.sessionId;
    game.nextPreloadPromise = this.resolveNextPlayableGtsTrack(roomId, deck, sessionId)
      .then((prepared) => {
        const live = this.sessions.get(roomId)?.activeGame;
        if (!live || live.type !== 'guess_the_song' || live.sessionId !== sessionId) {
          if (prepared) revokeAudioToken(prepared.audio.roundToken);
          return null;
        }
        game.nextPreloaded = prepared;
        // If we are currently in reveal phase, immediately re-broadcast so clients start buffering nextPreloadAudioUrl
        if (game.phase === 'reveal' && prepared) {
          this.callbacks.onBroadcastState(roomId, this.getClientState(roomId));
        }
        return prepared;
      })
      .catch(() => null);
  }

  private async advanceGtsToNextRound(
    room: Room,
    game: InternalGtsState,
    deck: ShuffledDeck<GameTrackInput>
  ): Promise<void> {
    this.teardownGtsTimers(game);

    const prevToken = game.currentRound?.audio.roundToken;
    const nextIdx = game.roundIndex + 1;

    if (nextIdx > game.totalRounds) {
      game.phase = 'finished';
      game.currentRound = null;
      if (prevToken) revokeAudioToken(prevToken);
      this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
      return;
    }

    let prepared: InternalGtsPreparedRound | null = game.nextPreloaded;
    game.nextPreloaded = null;

    if (!prepared && game.nextPreloadPromise) {
      prepared = await game.nextPreloadPromise;
    }
    game.nextPreloadPromise = null;

    if (!prepared) {
      if (game.phase !== 'loading') {
        game.phase = 'loading';
        this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
      }
      prepared = await this.resolveNextPlayableGtsTrack(room.id, deck, game.sessionId);
    }

    // Verify game is still live
    const live = this.sessions.get(room.id)?.activeGame;
    if (!live || live.type !== 'guess_the_song' || live.sessionId !== game.sessionId) {
      if (prepared) revokeAudioToken(prepared.audio.roundToken);
      return;
    }

    if (prevToken) revokeAudioToken(prevToken);

    if (!prepared) {
      // No remaining resolvable tracks -> finish gracefully
      game.phase = 'finished';
      game.currentRound = null;
      this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
      return;
    }

    game.roundIndex = nextIdx;
    game.phase = 'playing';
    game.currentRound = prepared;
    game.roundStartServerTime = Date.now() + GTS_START_LEAD_MS;
    game.roundDurationMs = GTS_ROUND_DURATION_MS;
    game.revealEndsServerTime = undefined;
    game.playerStatuses.clear();
    game.statusFeed = [];
    game.fastestSolver = undefined;

    // Seed statuses for currently connected room users
    for (const u of room.users) {
      game.playerStatuses.set(u.id, {
        userId: u.id,
        username: u.username,
        avatar: u.avatar,
        avatarColor: u.avatarColor,
        guessedArtist: false,
        guessedTitle: false,
        solved: false,
        pointsEarnedThisRound: 0,
      });
    }

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));

    // Preload next round in background early so reveal->next transition has zero dead air
    if (game.roundIndex < game.totalRounds) {
      this.beginPreloadingNextRound(room.id, game, deck);
    }

    // Authoritative server round timeout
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

    // Ensure next round is preloading right now during the 5s reveal window
    if (game.roundIndex < game.totalRounds) {
      this.beginPreloadingNextRound(room.id, game, deck);
    }

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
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
      !session.activeGame.currentRound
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
    const evalRes = evaluateSongGuess(rawGuess, {
      title: target.title,
      artist: target.artist,
      alternateTitles: target.alternateTitles,
      alternateArtists: target.alternateArtists,
    });

    const newlyArtist = evalRes.matchedArtist && !status.guessedArtist;
    const newlyTitle = evalRes.matchedTitle && !status.guessedTitle;

    if (!newlyArtist && !newlyTitle) {
      return { accepted: true, matchedArtist: false, matchedTitle: false, solvedNow: false, pointsEarned: 0 };
    }

    let pointsEarned = 0;
    if (newlyArtist) {
      status.guessedArtist = true;
      pointsEarned += 50;
    }
    if (newlyTitle) {
      status.guessedTitle = true;
      pointsEarned += 100;
    }

    const solvedNow = status.guessedArtist && status.guessedTitle;
    const now = Date.now();

    if (solvedNow) {
      const elapsedMs = Math.max(200, now - game.roundStartServerTime);
      const remainingRatio = Math.max(
        0,
        Math.min(1, (game.roundDurationMs - elapsedMs) / game.roundDurationMs)
      );
      const speedBonus = Math.round(10 + 90 * remainingRatio);
      const fullSolveBonus = 50;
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
        text: `${user.username} solved it in ${(elapsedMs / 1000).toFixed(1)}s`,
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

    this.callbacks.onBroadcastState(room.id, this.getClientState(room.id));
    this.callbacks.onBroadcastLeaderboard(room.id, this.getLeaderboard(room.id));

    // If every connected player in the room (including solo 1-of-1) has solved, jump cleanly to Reveal!
    const allSolved =
      room.users.length > 0 &&
      room.users.every((u) => game.playerStatuses.get(u.id)?.solved === true);

    if (allSolved) {
      const deck = session.gtsDecks.get(game.deckKey);
      if (deck) {
        const expectedSessionId = game.sessionId;
        const expectedRoundIdx = game.roundIndex;
        setTimeout(() => {
          const liveGame = this.sessions.get(room.id)?.activeGame;
          if (
            liveGame &&
            liveGame.type === 'guess_the_song' &&
            liveGame.sessionId === expectedSessionId &&
            liveGame.roundIndex === expectedRoundIdx &&
            liveGame.phase === 'playing'
          ) {
            this.enterGtsRevealPhase(room, liveGame, deck);
          }
        }, 450).unref?.();
      }
    }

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

  /**
   * Anti-spoiler chat guard: detects if a chat message during an active Guess the Song round
   * matches the hidden track title or artist so solved players cannot leak the answer in chat.
   */
  isChatSpoiler(roomId: string, text: string): boolean {
    const active = this.sessions.get(roomId)?.activeGame;
    if (
      !active ||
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
    }

    session.activeGame = null;
    this.callbacks.onBroadcastState(room.id, null);

    if (wasGts) {
      this.callbacks.onGtsRestorePlayback(room);
    }
  }

  cleanupRoom(roomId: string): void {
    const session = this.sessions.get(roomId);
    if (!session) return;
    if (session.activeGame?.type === 'guess_the_song') {
      this.teardownGtsTimers(session.activeGame);
    }
    revokeRoomAudioTokens(roomId);
    this.sessions.delete(roomId);
  }
}
