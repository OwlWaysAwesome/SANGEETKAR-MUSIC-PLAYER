export interface User {
  id: string;
  socketId: string;
  isHost: boolean;
  isGuest: boolean;
  roomId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  joinedAt: number;
}

export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  duration?: number; // seconds
  durationText?: string;
  addedBy?: string;
}

export interface TrackSuggestion {
  id: string;
  kind: 'track' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  tracks: QueueItem[];
  suggestedBy: {
    userId: string;
    username: string;
    avatar?: string;
    avatarColor?: string;
  };
  votes: string[]; // unique canonical userIds
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  kind?: 'user' | 'system';
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  isHost?: boolean;
  text: string;
  replyTo?: {
    id: string;
    username: string;
    text: string;
  };
  reactions?: Record<string, string[]>;
  timestamp: number;
}

export type PlaybackStatus = 'playing' | 'paused';
export type LoopMode = 'off' | 'track' | 'queue';

export type GameType = 'globle' | 'guess_the_song';
export type GlobleThermalTier = 'cold' | 'medium' | 'warm' | 'hot' | 'correct';
export type GloblePhase = 'countdown' | 'playing' | 'round_reveal' | 'finished';
export type GtsPoolId =
  | 'global-hits'
  | 'bollywood-desi'
  | '2000s-throwbacks'
  | 'hiphop-rnb'
  | 'indie-chill'
  | 'pop-classics'
  | 'custom';
export type GtsPhase = 'loading' | 'countdown' | 'playing' | 'reveal' | 'finished';
export type GtsDifficulty = 'easy' | 'medium' | 'hard' | 'custom';
export type GtsAnswerMode = 'multiple_choice' | 'manual';
export type GtsGuessTarget = 'title' | 'artist' | 'both' | 'mixed';
export type GtsRoundPromptType = 'title' | 'artist' | 'both';

export interface GamePlayerRef {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
}

export interface GlobleGuess {
  countryCode: string;
  countryName: string;
  lat: number;
  lng: number;
  distanceKm: number;
  isAdjacent: boolean;
  tier: GlobleThermalTier;
  colorHex: string;
  guessedBy: GamePlayerRef;
  timestamp: number;
}

export interface GloblePlayerProgress {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  finished: boolean;
}

export interface GloblePlayerRoundResult {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  solved: boolean;
  guessCount: number;
  guesses: GlobleGuess[];
  pointsEarned: number;
}

export interface GlobleStandingEntry {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  countriesSolved: number;
  totalGuesses: number;
  allGuesses: number;
  totalPoints: number;
}

export interface GlobleClientState {
  type: 'globle';
  phase: GloblePhase;
  roundNumber: number;
  totalRounds: number;
  maxGuesses: number;
  myGuesses: GlobleGuess[];
  guessesRemaining: number;
  mySolved: boolean;
  myFinished: boolean;
  myGaveUp?: boolean;
  playerProgress: GloblePlayerProgress[];
  revealedCountry?: {
    code: string;
    name: string;
    lat: number;
    lng: number;
  };
  roundResults?: GloblePlayerRoundResult[];
  standings: GlobleStandingEntry[];
  winner?: GlobleStandingEntry | null;
  startedAt: number;
  countdownEndsServerTime?: number;
  roundEndsServerTime?: number;
  roundDurationMs: number;
  timedOut?: boolean;
}

export interface GtsChoiceOption {
  id: string;
  label: string;
}

export interface GtsPlayerRoundStatus {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  guessedArtist: boolean;
  guessedTitle: boolean;
  solved: boolean;
  answeredWrong?: boolean;
  selectedChoiceId?: string;
  solveTimeMs?: number;
  pointsEarnedThisRound: number;
}

export interface GtsStatusChip {
  id: string;
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  kind: 'artist' | 'title' | 'solved';
  text: string;
  timestamp: number;
}

export interface GtsRevealTrack {
  title: string;
  artist: string;
  thumbnail: string;
}

export interface GtsRoundHistoryEntry {
  roundIndex: number;
  title: string;
  artist: string;
  thumbnail: string;
  fastestSolver?: {
    username: string;
    solveTimeMs: number;
  };
}

export interface GtsClientState {
  type: 'guess_the_song';
  phase: GtsPhase;
  poolId: GtsPoolId;
  poolLabel: string;
  difficulty: GtsDifficulty;
  answerMode: GtsAnswerMode;
  guessTarget: GtsGuessTarget;
  roundPromptType: GtsRoundPromptType;
  roundIndex: number;
  totalRounds: number;
  roundToken: string | null;
  audioUrl: string | null;
  clipStartOffsetSec: number;
  roundStartServerTime: number;
  roundDurationMs: number;
  countdownEndsServerTime?: number;
  revealEndsServerTime?: number;
  nextPreloadAudioUrl?: string | null;
  choices?: GtsChoiceOption[];
  correctChoiceId?: string;
  playerStatuses: GtsPlayerRoundStatus[];
  statusFeed: GtsStatusChip[];
  revealTrack?: GtsRevealTrack;
  fastestSolver?: {
    userId: string;
    username: string;
    solveTimeMs: number;
  };
  winner?: {
    userId: string;
    username: string;
    avatar?: string;
    avatarColor?: string;
    score: number;
  } | null;
  roundHistory: GtsRoundHistoryEntry[];
  roundScores: Record<string, number>;
  startedAt: number;
}

export type ClientGameState = GlobleClientState | GtsClientState;

export interface GameLeaderboardEntry {
  userId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  totalScore: number;
  globleScore: number;
  gtsScore: number;
  roundsWon: number;
}

export interface StashedPlaybackState {
  currentVideoId: string | null;
  currentTrack: QueueItem | null;
  status: PlaybackStatus;
  position: number;
  loopMode: LoopMode;
}

export interface PlaybackState {
  currentVideoId: string | null;
  currentTrack: QueueItem | null;
  status: PlaybackStatus;
  /** Track position in seconds at `anchorServerTime` */
  anchorPosition: number;
  /** Server timestamp (ms) when `anchorPosition` applies (may be slightly in the future for scheduled starts) */
  anchorServerTime: number;
  /** Monotonic counter incremented on every playback mutation to discard stale events & dedupe track-end */
  playbackVersion: number;
}

export interface Room extends PlaybackState {
  id: string;
  hostId: string;
  users: User[];
  queue: QueueItem[];
  history: QueueItem[];
  suggestions: TrackSuggestion[];
  messages: ChatMessage[];
  allowGuestControl: boolean;
  bannedUsers: string[];
  loopMode: LoopMode;
  isShuffle: boolean;
  stashedPlayback?: StashedPlaybackState | null;
  createdAt: number;
  lastActivityAt: number;
}

export interface ClientRoomState extends PlaybackState {
  id: string;
  hostId: string;
  users: User[];
  queue: QueueItem[];
  history: QueueItem[];
  suggestions: TrackSuggestion[];
  messages: ChatMessage[];
  voteThreshold: number;
  allowGuestControl: boolean;
  loopMode: LoopMode;
  isShuffle: boolean;
  gameState?: ClientGameState | null;
  gameLeaderboard?: GameLeaderboardEntry[];
  serverTime: number;
}

export interface SyncStatePayload extends PlaybackState {
  serverTime: number;
}
