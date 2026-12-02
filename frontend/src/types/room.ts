export interface Track {
  id?: string;
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  duration?: number;
  durationText?: string;
  addedBy?: string;
}

export interface RoomUser {
  id: string;
  socketId: string;
  isHost: boolean;
  isGuest: boolean;
  roomId: string;
  username: string;
  avatar?: string;
  avatarColor?: string;
  joinedAt?: number;
}

export interface TrackSuggestion {
  id: string;
  kind: 'track' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  tracks: Track[];
  suggestedBy: {
    userId: string;
    username: string;
    avatar?: string;
    avatarColor?: string;
  };
  votes: string[];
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

export interface SyncStatePayload {
  currentVideoId: string | null;
  currentTrack: Track | null;
  status: PlaybackStatus;
  anchorPosition: number;
  anchorServerTime: number;
  playbackVersion: number;
  serverTime: number;
}

export interface ClientRoomState extends SyncStatePayload {
  id: string;
  hostId: string;
  users: RoomUser[];
  queue: Track[];
  history: Track[];
  suggestions?: TrackSuggestion[];
  messages?: ChatMessage[];
  voteThreshold?: number;
  allowGuestControl: boolean;
  loopMode: LoopMode;
  isShuffle: boolean;
}

export interface SavedPlaylist {
  id: string;
  name: string;
  userId: string;
  tracks: string; // JSON stringified Track[]
}
