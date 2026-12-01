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
