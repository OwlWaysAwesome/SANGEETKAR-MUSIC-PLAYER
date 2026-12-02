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
  serverTime: number;
}

export interface SyncStatePayload extends PlaybackState {
  serverTime: number;
}
