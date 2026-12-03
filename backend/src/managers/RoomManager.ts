import {
  ClientGameState,
  ClientRoomState,
  GameLeaderboardEntry,
  QueueItem,
  Room,
  SyncStatePayload,
  User,
} from '../models';

export const SYNC_LEAD_MS = 400; // Lead time for cross-continent scheduled starts
const EMPTY_ROOM_TTL_MS = 15 * 60 * 1000; // 15 minutes
const EMPTY_ROOM_SWEEP_INTERVAL_MS = 60 * 1000; // Check every 1 minute

export interface JoinRoomInput {
  roomId: string;
  socketId: string;
  userId: string;
  isGuest: boolean;
  username: string;
  avatar?: string;
  avatarColor?: string;
}

export class RoomManager {
  private rooms: Map<string, Room> = new Map();
  private cleanupTimer: ReturnType<typeof setInterval>;
  private onRoomPruned?: (roomId: string) => void;

  constructor(options?: { onRoomPruned?: (roomId: string) => void }) {
    this.onRoomPruned = options?.onRoomPruned;
    // Reclaim empty rooms promptly after 15 minutes so free-tier RAM stays low
    this.cleanupTimer = setInterval(() => this.pruneEmptyRooms(), EMPTY_ROOM_SWEEP_INTERVAL_MS);
    this.cleanupTimer.unref?.();
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  createRoom(roomId: string, hostId: string): Room {
    const existing = this.rooms.get(roomId);
    if (existing) {
      existing.lastActivityAt = Date.now();
      return existing;
    }

    const now = Date.now();
    const room: Room = {
      id: roomId,
      hostId,
      users: [],
      currentVideoId: null,
      currentTrack: null,
      status: 'paused',
      anchorPosition: 0,
      anchorServerTime: now,
      playbackVersion: 1,
      queue: [],
      history: [],
      suggestions: [],
      messages: [],
      allowGuestControl: true,
      bannedUsers: [],
      loopMode: 'off',
      isShuffle: false,
      stashedPlayback: null,
      createdAt: now,
      lastActivityAt: now,
    };
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  ensureRoom(roomId: string, fallbackHostId: string): Room {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = this.createRoom(roomId, fallbackHostId);
    }
    room.lastActivityAt = Date.now();
    return room;
  }

  /**
   * Compute the exact canonical track position (seconds) at server timestamp `now`.
   */
  getCurrentPosition(room: Room, now = Date.now()): number {
    if (room.status !== 'playing') {
      return Math.max(0, room.anchorPosition);
    }
    const elapsedSec = Math.max(0, (now - room.anchorServerTime) / 1000);
    return Math.max(0, room.anchorPosition + elapsedSec);
  }

  joinRoom(input: JoinRoomInput): { user?: User; room?: Room; isNewJoin?: boolean; error?: 'banned' } {
    const { roomId, socketId, userId, isGuest, username, avatar, avatarColor } = input;
    let room = this.rooms.get(roomId);
    if (!room) {
      room = this.createRoom(roomId, userId);
    }

    if (room.bannedUsers.includes(userId) || room.bannedUsers.includes(socketId)) {
      return { error: 'banned' };
    }

    // If room had no valid host yet, OR room is empty / has no active connected host, assign this user as host
    const hasConnectedHost = room.users.some((u) => u.isHost && u.id !== userId);
    if (
      !room.hostId ||
      room.hostId === 'unknown_host' ||
      (room.users.length === 0 && room.hostId !== userId) ||
      (!hasConnectedHost && room.hostId !== userId && !room.users.some((u) => u.id === room.hostId))
    ) {
      room.hostId = userId;
    }

    const isHost = room.hostId === userId;
    const user: User = {
      id: userId,
      socketId,
      isHost,
      isGuest,
      roomId,
      username: username.trim().slice(0, 32) || 'Listener',
      avatar,
      avatarColor,
      joinedAt: Date.now(),
    };

    // Deduplicate by canonical userId OR socketId (fixes ghost duplicate users on refresh!)
    const existingIdx = room.users.findIndex((u) => u.id === userId || u.socketId === socketId);
    const isNewJoin = existingIdx === -1;
    if (existingIdx !== -1) {
      room.users[existingIdx] = user;
    } else {
      room.users.push(user);
    }

    // Ensure host flag stays synced across all users in the room
    for (const u of room.users) {
      u.isHost = u.id === room.hostId;
    }

    room.lastActivityAt = Date.now();
    return { user, room, isNewJoin };
  }

  updateUserProfile(roomId: string, socketId: string, updates: { username?: string; avatarColor?: string }): User | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const user = room.users.find((u) => u.socketId === socketId);
    if (!user) return null;
    if (updates.username && updates.username.trim()) {
      user.username = updates.username.trim().slice(0, 32);
    }
    if (updates.avatarColor) {
      user.avatarColor = updates.avatarColor;
    }
    room.lastActivityAt = Date.now();
    return user;
  }

  leaveRoom(
    roomId: string,
    identifier: string
  ): { room: Room | null; removedUser: User | null; promotedHost: User | null } {
    const room = this.rooms.get(roomId);
    if (!room) return { room: null, removedUser: null, promotedHost: null };

    const removedUser =
      room.users.find((u) => u.socketId === identifier || u.id === identifier) || null;
    room.users = room.users.filter((u) => u.socketId !== identifier && u.id !== identifier);

    let promotedHost: User | null = null;
    if (removedUser?.isHost && room.users.length > 0 && !room.users.some((u) => u.isHost)) {
      const nextHost = room.users[0];
      room.hostId = nextHost.id;
      for (const u of room.users) {
        u.isHost = u.id === nextHost.id;
      }
      promotedHost = nextHost;
    }

    room.lastActivityAt = Date.now();

    return { room, removedUser, promotedHost };
  }

  deleteRoom(roomId: string) {
    this.rooms.delete(roomId);
  }

  hasControlPermission(room: Room, socketId: string): boolean {
    const user = room.users.find((u) => u.socketId === socketId || u.id === socketId);
    if (!user) return false;
    return user.isHost || room.allowGuestControl;
  }

  isRoomHost(room: Room, socketId: string): boolean {
    const user = room.users.find((u) => u.socketId === socketId || u.id === socketId);
    return Boolean(user?.isHost);
  }

  transferHost(
    roomId: string,
    currentHostSocketId: string,
    targetIdentifier: string
  ): { room: Room; previousHost: User; newHost: User } | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    const previousHost = room.users.find(
      (u) => u.socketId === currentHostSocketId || u.id === currentHostSocketId
    );
    if (!previousHost || !previousHost.isHost) return null;

    const newHost = room.users.find(
      (u) =>
        (u.socketId === targetIdentifier || u.id === targetIdentifier) &&
        u.id !== previousHost.id
    );
    if (!newHost) return null;

    room.hostId = newHost.id;
    for (const u of room.users) {
      u.isHost = u.id === newHost.id;
    }
    room.lastActivityAt = Date.now();
    return { room, previousHost, newHost };
  }

  /**
   * Start or resume playback with a scheduled future anchor so distant listeners start on the same beat.
   */
  setPlaying(
    room: Room,
    options: {
      videoId?: string | null;
      track?: QueueItem | null;
      position: number;
      leadMs?: number;
    }
  ): SyncStatePayload {
    const now = Date.now();
    const lead = options.leadMs ?? SYNC_LEAD_MS;
    if (options.videoId !== undefined) {
      room.currentVideoId = options.videoId;
    }
    if (options.track !== undefined) {
      room.currentTrack = options.track;
    }
    room.status = 'playing';
    room.anchorPosition = Math.max(0, options.position);
    room.anchorServerTime = now + lead;
    room.playbackVersion += 1;
    room.lastActivityAt = now;

    return this.toSyncPayload(room, now);
  }

  /**
   * Pause playback at an exact position.
   */
  setPaused(room: Room, position?: number): SyncStatePayload {
    const now = Date.now();
    const resolvedPos = position !== undefined ? Math.max(0, position) : this.getCurrentPosition(room, now);
    room.status = 'paused';
    room.anchorPosition = resolvedPos;
    room.anchorServerTime = now;
    room.playbackVersion += 1;
    room.lastActivityAt = now;

    return this.toSyncPayload(room, now);
  }

  /**
   * Seek to a new position, preserving playing or paused status.
   */
  setSeek(room: Room, position: number): SyncStatePayload {
    const now = Date.now();
    room.anchorPosition = Math.max(0, position);
    room.anchorServerTime = room.status === 'playing' ? now + SYNC_LEAD_MS : now;
    room.playbackVersion += 1;
    room.lastActivityAt = now;

    return this.toSyncPayload(room, now);
  }

  toSyncPayload(room: Room, now = Date.now()): SyncStatePayload {
    return {
      currentVideoId: room.currentVideoId,
      currentTrack: room.currentTrack,
      status: room.status,
      anchorPosition: room.anchorPosition,
      anchorServerTime: room.anchorServerTime,
      playbackVersion: room.playbackVersion,
      serverTime: now,
    };
  }

  getVoteThreshold(room: Room): number {
    return Math.max(2, Math.ceil(room.users.length / 2));
  }

  toClientState(
    room: Room,
    now = Date.now(),
    gameExtras?: {
      gameState?: ClientGameState | null;
      gameLeaderboard?: GameLeaderboardEntry[];
    }
  ): ClientRoomState {
    return {
      id: room.id,
      hostId: room.hostId,
      users: room.users,
      currentVideoId: room.currentVideoId,
      currentTrack: room.currentTrack,
      status: room.status,
      anchorPosition: room.anchorPosition,
      anchorServerTime: room.anchorServerTime,
      playbackVersion: room.playbackVersion,
      queue: room.queue,
      history: room.history,
      suggestions: room.suggestions,
      messages: room.messages,
      voteThreshold: this.getVoteThreshold(room),
      allowGuestControl: room.allowGuestControl,
      loopMode: room.loopMode,
      isShuffle: room.isShuffle,
      gameState: gameExtras?.gameState ?? null,
      gameLeaderboard: gameExtras?.gameLeaderboard ?? [],
      serverTime: now,
    };
  }

  private pruneEmptyRooms() {
    const now = Date.now();
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.users.length === 0 && now - room.lastActivityAt >= EMPTY_ROOM_TTL_MS) {
        this.rooms.delete(roomId);
        this.onRoomPruned?.(roomId);
      }
    }
  }
}
