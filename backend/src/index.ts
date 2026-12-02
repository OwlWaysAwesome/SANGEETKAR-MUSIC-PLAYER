import crypto from 'crypto';
import express from 'express';
import http from 'http';
import { Server, Socket } from 'socket.io';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import { prisma } from './lib/prisma';
import { RoomManager } from './managers/RoomManager';
import { QueueItem, Room } from './models';
import { getFastInnertube, parseAnyUrl, resolveTrackJIT, searchYouTubeTracks } from './utils/importer';
import {
  handleStreamRequest,
  hasDirectStreamAuth,
  isValidVideoId,
  prewarmVideo,
} from './services/streamService';

// Warm lightweight Innertube metadata client once on startup (~170ms)
getFastInnertube().catch(() => {});

// --- Configuration ---
const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://musicapp.alwaystired.me',
];

const envOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((o) => o.trim()).filter(Boolean)
  : [];

const allowedOrigins = Array.from(new Set([...DEFAULT_ORIGINS, ...envOrigins]));
const PRIMARY_FRONTEND_URL = envOrigins[0] || 'http://localhost:5173';
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretjwtkey';

const app = express();
app.set('trust proxy', 1);
app.use(
  cors({
    origin: (origin, cb) => {
      // Allow server-to-server / curl / same-origin requests with no Origin header
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const roomManager = new RoomManager();
const socketRoomMap = new Map<string, string>();
const roomAutoAdvanceTimers = new Map<string, ReturnType<typeof setTimeout>>();

// Bounded caches to keep search & realtime autocomplete ultra-fast on free tier
const searchCache = new Map<string, { results: any[]; expiresAt: number }>();
const suggestCache = new Map<string, { suggestions: string[]; expiresAt: number }>();

function clearAutoAdvance(roomId: string) {
  const existing = roomAutoAdvanceTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    roomAutoAdvanceTimers.delete(roomId);
  }
}

async function ensureResolved(track: QueueItem): Promise<QueueItem> {
  if (track && !track.videoId) {
    const q = `${track.title} ${track.author} audio`;
    await resolveTrackJIT(q, track);
  }
  return track;
}

/**
 * Eagerly resolve the next queued track's videoId (and pre-warm direct stream if enabled),
 * then broadcast the resolved queue item so mobile clients already know queue[0].videoId
 * locally before the current song finishes.
 */
function prewarmNextInQueue(room: Room, roomId?: string) {
  const next = room.queue[0];
  if (!next) return;

  if (next.videoId) {
    prewarmVideo(next.videoId);
  } else {
    ensureResolved(next)
      .then((resolved) => {
        if (resolved.videoId) {
          prewarmVideo(resolved.videoId);
          if (roomId) {
            io.to(roomId).emit('queue_updated', room.queue);
          }
        }
      })
      .catch(() => {});
  }
}

function normalizeQueueItem(raw: any, addedBy?: string): QueueItem {
  return {
    id: raw?.id || crypto.randomUUID(),
    videoId: typeof raw?.videoId === 'string' ? raw.videoId : '',
    title: String(raw?.title || 'Untitled Track').slice(0, 160),
    author: String(raw?.author || 'Unknown Artist').slice(0, 120),
    thumbnail:
      raw?.thumbnail ||
      (raw?.videoId ? `https://img.youtube.com/vi/${raw.videoId}/hqdefault.jpg` : ''),
    duration: typeof raw?.duration === 'number' ? raw.duration : undefined,
    durationText: typeof raw?.durationText === 'string' ? raw.durationText : undefined,
    addedBy: raw?.addedBy || addedBy,
  };
}

function getBearerUserId(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
    return decoded.userId || null;
  } catch {
    return null;
  }
}

// --- Health Check (for free-tier uptime pings & frontend wake-up detection) ---
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    activeRooms: roomManager.roomCount,
    discordAuthEnabled: Boolean(
      process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_ID !== 'YOUR_DISCORD_CLIENT_ID'
    ),
    directStreamAvailable: hasDirectStreamAuth(),
    timestamp: Date.now(),
  });
});

// --- Optional Discord Auth Routes ---
app.get('/api/auth/discord', (req, res) => {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = process.env.DISCORD_REDIRECT_URI;
  if (!clientId || clientId === 'YOUR_DISCORD_CLIENT_ID' || !redirectUri) {
    return res.status(400).json({ error: 'Discord OAuth is not configured on this server.' });
  }
  // Optional return path (e.g. /room/abc123) passed safely in OAuth state
  const returnTo = typeof req.query.returnTo === 'string' && req.query.returnTo.startsWith('/')
    ? req.query.returnTo
    : '/';
  const state = encodeURIComponent(returnTo);
  const discordUrl = `https://discord.com/api/oauth2/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&response_type=code&scope=identify&state=${state}`;
  res.redirect(discordUrl);
});

app.get('/api/auth/discord/callback', async (req, res) => {
  const code = req.query.code as string;
  if (!code) return res.status(400).send('No code provided');

  const rawState = typeof req.query.state === 'string' ? decodeURIComponent(req.query.state) : '/';
  const returnPath = rawState.startsWith('/') && !rawState.startsWith('//') ? rawState : '/';

  try {
    const params = new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID!,
      client_secret: process.env.DISCORD_CLIENT_SECRET!,
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.DISCORD_REDIRECT_URI as string,
    });

    const tokenResponse = await axios.post(
      'https://discord.com/api/oauth2/token',
      params.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const userResponse = await axios.get('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenResponse.data.access_token}` },
    });

    const discordUser = userResponse.data;
    const avatarUrl = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
      : null;

    let user = await prisma.user.findUnique({ where: { discordId: discordUser.id } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          discordId: discordUser.id,
          username: discordUser.global_name || discordUser.username,
          avatar: avatarUrl,
        },
      });
    } else if (user.avatar !== avatarUrl || user.username !== (discordUser.global_name || discordUser.username)) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          username: discordUser.global_name || discordUser.username,
          avatar: avatarUrl,
        },
      });
    }

    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '30d' });
    const targetUrl = new URL(returnPath, PRIMARY_FRONTEND_URL);
    targetUrl.searchParams.set('token', token);
    res.redirect(targetUrl.toString());
  } catch (error: any) {
    console.error('[Auth] Discord auth error:', error.response?.data || error.message || error);
    res.status(500).send('Authentication failed');
  }
});

app.get('/api/auth/me', async (req, res) => {
  const userId = getBearerUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(401).json({ error: 'User not found' });
    res.json(user);
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
});

app.get('/api/auth/logout', (_req, res) => {
  res.clearCookie('auth_token');
  res.json({ success: true });
});

// --- Real-Time Search Suggestions (fast, cached YouTube autocomplete) ---
app.get('/api/search/suggest', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) return res.json({ suggestions: [] });

  const cacheKey = q.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ suggestions: cached.suggestions });
  }

  try {
    const response = await axios.get(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`,
      {
        timeout: 3500,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      }
    );

    const raw = Array.isArray(response.data?.[1]) ? response.data[1] : [];
    const suggestions: string[] = Array.from(
      new Set(
        raw
          .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item: string) => item.trim())
      )
    ).slice(0, 6);

    if (suggestCache.size >= 300) {
      const oldest = suggestCache.keys().next().value;
      if (oldest) suggestCache.delete(oldest);
    }
    suggestCache.set(cacheKey, { suggestions, expiresAt: Date.now() + 5 * 60 * 1000 });
    return res.json({ suggestions });
  } catch (error: any) {
    console.warn('[Suggest] Error:', error?.message || error);
    return res.json({ suggestions: [] });
  }
});

// --- Search Route (open to guests & logged-in users, multi-tier + cached) ---
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Query required' });

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.results);
  }

  try {
    const videos = await searchYouTubeTracks(q, 8);

    if (searchCache.size >= 150) {
      const oldest = searchCache.keys().next().value;
      if (oldest) searchCache.delete(oldest);
    }
    searchCache.set(cacheKey, { results: videos, expiresAt: Date.now() + 10 * 60 * 1000 });
    res.json(videos);
  } catch (error) {
    console.error('[Search] Error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// --- Non-blocking Audio Stream Proxy ---
app.get('/api/stream/:videoId', handleStreamRequest);

// --- Guest-Friendly URL Importer (Spotify / Apple Music / YouTube link -> tracks) ---
app.post('/api/import/resolve', async (req, res) => {
  const url = String(req.body?.url || '').trim();
  if (!url) return res.status(400).json({ error: 'URL required' });

  try {
    const parsed = await Promise.race([
      parseAnyUrl(url),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 35000)),
    ]);

    // If the user is signed in with Discord AND requested saving (or imported a multi-track playlist), save it
    const userId = getBearerUserId(req);
    let savedPlaylist = null;
    if (userId && parsed.tracks.length > 1) {
      try {
        savedPlaylist = await prisma.playlist.create({
          data: {
            name: parsed.title,
            userId,
            tracks: JSON.stringify(parsed.tracks),
          },
        });
      } catch (dbErr) {
        console.warn('[Import] Could not save playlist to DB:', dbErr);
      }
    }

    res.json({
      title: parsed.title,
      tracks: parsed.tracks,
      savedPlaylist,
    });
  } catch (error: any) {
    if (error?.message === 'TIMEOUT') {
      return res.status(504).json({ error: 'Import timed out. Try again in a moment.' });
    }
    if (error?.message?.startsWith('Unsupported platform') || error?.message?.startsWith('Invalid YouTube')) {
      return res.status(400).json({ error: error.message });
    }
    console.error('[Import] Error:', error);
    return res.status(500).json({ error: 'Failed to import link. Make sure it is public.' });
  }
});

// --- Saved Playlists Routes (optional Discord account feature) ---
app.post('/api/playlists/import', async (req, res) => {
  const userId = getBearerUserId(req);
  if (!userId) return res.status(401).json({ error: 'Sign in with Discord to save playlists.' });

  const url = String(req.body?.url || '').trim();
  if (!url) return res.status(400).json({ error: 'URL required' });

  try {
    const parsed = await Promise.race([
      parseAnyUrl(url),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 35000)),
    ]);

    const playlist = await prisma.playlist.create({
      data: {
        name: parsed.title,
        userId,
        tracks: JSON.stringify(parsed.tracks),
      },
    });
    res.json(playlist);
  } catch (error: any) {
    if (error?.message === 'TIMEOUT') {
      return res.status(504).json({ error: 'Import timed out.' });
    }
    console.error('[Playlists] Import error:', error);
    return res.status(500).json({ error: error?.message || 'Failed to import playlist.' });
  }
});

app.get('/api/playlists', async (req, res) => {
  const userId = getBearerUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const playlists = await prisma.playlist.findMany({ where: { userId } });
    res.json(playlists);
  } catch {
    return res.status(500).json({ error: 'Failed to fetch playlists' });
  }
});

app.delete('/api/playlists/:id', async (req, res) => {
  const userId = getBearerUserId(req);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } });
    if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
    if (playlist.userId !== userId) return res.status(403).json({ error: 'Forbidden' });

    await prisma.playlist.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    console.error('[Playlists] Delete error:', error);
    return res.status(500).json({ error: 'Failed to delete playlist' });
  }
});

// --- Lyrics Proxy Route (with smart fallback when YouTube uploader != artist) ---
app.get('/api/lyrics', async (req, res) => {
  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  if (!title) return res.status(400).json({ error: 'Title required' });

  const queryLrclib = async (trackName: string, artistName?: string) => {
    const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(trackName)}${
      artistName ? `&artist_name=${encodeURIComponent(artistName)}` : ''
    }`;
    const response = await axios.get(url, {
      headers: { 'User-Agent': 'Sangeetkar Music Player v2.0 (https://musicapp.alwaystired.me)' },
      timeout: 8000,
    });
    return Array.isArray(response.data) ? response.data : [];
  };

  try {
    let results = await queryLrclib(title, artist || undefined);
    // Fallback: YouTube channel names like "T-Series", "SonyMusicIndiaVEVO", "Topic" often miss on lrclib
    if (results.length === 0 && artist) {
      results = await queryLrclib(title);
    }

    if (results.length === 0) {
      return res.status(404).json({ error: 'No lyrics found' });
    }

    const bestMatch = results.find((r: any) => r.syncedLyrics) || results[0];
    res.json({
      trackName: bestMatch.trackName,
      artistName: bestMatch.artistName,
      syncedLyrics: bestMatch.syncedLyrics || null,
      plainLyrics: bestMatch.plainLyrics || null,
    });
  } catch (error: any) {
    console.error('[Lyrics] Error:', error.message);
    res.status(500).json({ error: 'Failed to fetch lyrics' });
  }
});

// --- Rooms Route (works for Guests AND Discord users!) ---
app.post('/api/rooms', (req, res) => {
  const authUserId = getBearerUserId(req);
  const guestId = typeof req.body?.guestId === 'string' && req.body.guestId.trim()
    ? req.body.guestId.trim().slice(0, 64)
    : null;

  const hostId = authUserId || guestId || `guest-${crypto.randomUUID()}`;
  // Human-friendly 6-char room code (avoids ambiguous 0/O/1/I)
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let roomId = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    roomId += alphabet[bytes[i] % alphabet.length];
  }

  roomManager.createRoom(roomId, hostId);
  res.json({ roomId });
});

// --- Socket.IO Real-Time Sync Engine ---
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 15000,
  pingTimeout: 10000,
});

function scheduleAutoAdvance(room: Room, roomId: string) {
  clearAutoAdvance(roomId);
  if (room.status !== 'playing' || !room.currentVideoId) return;

  const trackDuration = room.currentTrack?.duration;
  if (typeof trackDuration !== 'number' || !Number.isFinite(trackDuration) || trackDuration <= 3) {
    return;
  }

  const currentPos = roomManager.getCurrentPosition(room);
  const remainingSec = Math.max(0.5, trackDuration - currentPos);
  // 1.5s grace period lets an active client's exact ended event fire first;
  // if every listener's phone is locked/backgrounded, the server advances automatically.
  const delayMs = Math.round(remainingSec * 1000) + 1500;
  const expectedVersion = room.playbackVersion;
  const expectedVideoId = room.currentVideoId;

  const timer = setTimeout(() => {
    roomAutoAdvanceTimers.delete(roomId);
    const liveRoom = roomManager.getRoom(roomId);
    if (
      !liveRoom ||
      liveRoom.status !== 'playing' ||
      liveRoom.playbackVersion !== expectedVersion ||
      liveRoom.currentVideoId !== expectedVideoId
    ) {
      return;
    }
    liveRoom.playbackVersion += 1;
    advanceToNextTrack(liveRoom, roomId).catch((err) => {
      console.error(`[Room] Auto-advance failed for ${roomId}:`, err);
    });
  }, delayMs);

  timer.unref?.();
  roomAutoAdvanceTimers.set(roomId, timer);
}

async function advanceToNextTrack(room: Room, roomId: string) {
  clearAutoAdvance(roomId);

  if (room.loopMode === 'track' && room.currentTrack && room.currentVideoId) {
    const sync = roomManager.setPlaying(room, { position: 0 });
    io.to(roomId).emit('sync:state', sync);
    scheduleAutoAdvance(room, roomId);
    return;
  }

  if (room.currentTrack) {
    if (room.loopMode === 'queue') {
      room.queue.push(room.currentTrack);
    }
    room.history.push(room.currentTrack);
    if (room.history.length > 50) {
      room.history = room.history.slice(-50);
    }
    io.to(roomId).emit('history_updated', room.history);
  }

  const nextItem = room.queue.shift() || null;
  if (nextItem) {
    await ensureResolved(nextItem);
    if (!isValidVideoId(nextItem.videoId)) {
      io.to(roomId).emit('queue_updated', room.queue);
      if (room.queue.length > 0) {
        return advanceToNextTrack(room, roomId);
      }
      roomManager.setPaused(room, 0);
      room.currentVideoId = null;
      room.currentTrack = null;
      io.to(roomId).emit('sync:state', roomManager.toSyncPayload(room));
      return;
    }

    const sync = roomManager.setPlaying(room, {
      videoId: nextItem.videoId,
      track: nextItem,
      position: 0,
    });
    io.to(roomId).emit('queue_updated', room.queue);
    io.to(roomId).emit('sync:state', sync);
    scheduleAutoAdvance(room, roomId);
    prewarmNextInQueue(room, roomId);
  } else {
    room.currentVideoId = null;
    room.currentTrack = null;
    roomManager.setPaused(room, 0);
    io.to(roomId).emit('queue_updated', []);
    io.to(roomId).emit('sync:state', roomManager.toSyncPayload(room));
  }
}

io.on('connection', (socket: Socket) => {
  // Fast NTP clock sync
  socket.on('ntp:sync', (data: { clientSendTime: number }) => {
    socket.emit('ntp:reply', {
      clientSendTime: data?.clientSendTime || Date.now(),
      serverTime: Date.now(),
    });
  });

  socket.on(
    'join_room',
    async (payload: {
      roomId: string;
      guestId?: string;
      username?: string;
      avatarColor?: string;
    }) => {
      const roomId = typeof payload === 'string' ? payload : payload?.roomId?.trim().toLowerCase();
      if (!roomId) return;

      // Leave previous room cleanly if switching rooms on the same socket
      const prevRoomId = socketRoomMap.get(socket.id);
      if (prevRoomId && prevRoomId !== roomId) {
        const { room: prevRoom, removedUser } = roomManager.leaveRoom(prevRoomId, socket.id);
        socket.leave(prevRoomId);
        if (prevRoom) {
          io.to(prevRoomId).emit('users_updated', prevRoom.users);
          if (removedUser) {
            io.to(prevRoomId).emit('user:left', {
              username: removedUser.username,
              avatar: removedUser.avatar,
            });
          }
        }
      }

      // Resolve identity: Discord JWT (optional) -> Guest ID -> Socket ID
      let dbUserId: string | null = null;
      let username = payload?.username?.trim() || 'Listener';
      let avatar: string | undefined;
      let isGuest = true;

      const token = socket.handshake.auth?.token || null;
      if (token) {
        try {
          const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
          const dbUser = await prisma.user.findUnique({ where: { id: decoded.userId } });
          if (dbUser) {
            dbUserId = dbUser.id;
            username = dbUser.username;
            avatar = dbUser.avatar || undefined;
            isGuest = false;
          }
        } catch {
          // Fall back to guest identity seamlessly
        }
      }

      const canonicalUserId =
        dbUserId ||
        (typeof payload?.guestId === 'string' && payload.guestId.trim()
          ? payload.guestId.trim().slice(0, 64)
          : socket.id);

      const result = roomManager.joinRoom({
        roomId,
        socketId: socket.id,
        userId: canonicalUserId,
        isGuest,
        username,
        avatar,
        avatarColor: payload?.avatarColor,
      });

      if (result.error === 'banned' || !result.user || !result.room) {
        socket.emit('force_disconnect', { reason: 'banned' });
        return;
      }

      socket.join(roomId);
      socketRoomMap.set(socket.id, roomId);

      // Hydrate ONLY the joining client with full playback state so existing listeners NEVER jitter!
      socket.emit('role_assigned', { isHost: result.user.isHost, userId: canonicalUserId });
      socket.emit('room_state', roomManager.toClientState(result.room));

      // Notify existing listeners only of the updated roster (zero audio disruption)
      socket.to(roomId).emit('users_updated', result.room.users);
      socket.to(roomId).emit('user:joined', {
        id: result.user.id,
        username: result.user.username,
        avatar: result.user.avatar,
      });

      // Prewarm current & next track so transitions stay instant
      if (result.room.currentVideoId) prewarmVideo(result.room.currentVideoId);
      prewarmNextInQueue(result.room, roomId);
    }
  );

  socket.on('user:update_profile', (data: { roomId: string; username?: string; avatarColor?: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId) return;
    const updated = roomManager.updateUserProfile(roomId, socket.id, {
      username: data.username,
      avatarColor: data.avatarColor,
    });
    const room = roomManager.getRoom(roomId);
    if (updated && room) {
      io.to(roomId).emit('users_updated', room.users);
    }
  });

  socket.on('request_sync', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (room) {
      socket.emit('room_state', roomManager.toClientState(room));
    }
  });

  socket.on('disconnect', () => {
    const roomId = socketRoomMap.get(socket.id);
    if (!roomId) return;

    const { room: updatedRoom, removedUser } = roomManager.leaveRoom(roomId, socket.id);
    socketRoomMap.delete(socket.id);

    if (updatedRoom) {
      io.to(roomId).emit('users_updated', updatedRoom.users);
      if (removedUser) {
        io.to(roomId).emit('user:left', {
          username: removedUser.username,
          avatar: removedUser.avatar,
        });
      }
    }
  });

  // --- Playback Controls ---
  socket.on('host:play', (data: { roomId: string; videoId?: string; timestamp?: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    const videoId = data.videoId || room.currentVideoId;
    if (!videoId) return;

    const position =
      typeof data.timestamp === 'number' && !Number.isNaN(data.timestamp)
        ? data.timestamp
        : roomManager.getCurrentPosition(room);

    const sync = roomManager.setPlaying(room, { videoId, position });
    io.to(roomId).emit('sync:state', sync);
    scheduleAutoAdvance(room, roomId);
  });

  socket.on('host:pause', (data: { roomId: string; timestamp?: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    const position =
      typeof data.timestamp === 'number' && !Number.isNaN(data.timestamp)
        ? data.timestamp
        : undefined;

    clearAutoAdvance(roomId);
    const sync = roomManager.setPaused(room, position);
    io.to(roomId).emit('sync:state', sync);
  });

  socket.on('host:seek', (data: { roomId: string; timestamp: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;
    if (typeof data.timestamp !== 'number' || Number.isNaN(data.timestamp)) return;

    const sync = roomManager.setSeek(room, data.timestamp);
    io.to(roomId).emit('sync:state', sync);
    if (room.status === 'playing') {
      scheduleAutoAdvance(room, roomId);
    }
  });

  // Clients report accurate duration discovered from player metadata (enables server auto-advance for oEmbed imports)
  socket.on('track:duration', (data: { roomId: string; videoId: string; duration: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !room.currentTrack || room.currentVideoId !== data?.videoId) return;
    const dur = Number(data.duration);
    if (!Number.isFinite(dur) || dur <= 3 || dur > 43200) return;

    if (!room.currentTrack.duration || Math.abs(room.currentTrack.duration - dur) > 2) {
      room.currentTrack.duration = Math.round(dur);
      if (room.status === 'playing') {
        scheduleAutoAdvance(room, roomId);
      }
    }
  });

  /**
   * Deduplicated track-ended event: any connected client in the room can report that
   * the current playbackVersion naturally finished, preventing stalls if the host tab sleeps!
   */
  socket.on(
    'track:ended',
    async (data: { roomId: string; videoId: string; playbackVersion: number }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      const room = roomId ? roomManager.getRoom(roomId) : undefined;
      if (!room) return;

      const member = room.users.find((u) => u.socketId === socket.id);
      if (!member) return;

      if (
        room.status !== 'playing' ||
        room.playbackVersion !== data.playbackVersion ||
        room.currentVideoId !== data.videoId
      ) {
        return;
      }

      room.playbackVersion += 1;
      await advanceToNextTrack(room, roomId);
    }
  );

  socket.on('host:play_next', async (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    await advanceToNextTrack(room, roomId);
  });

  socket.on('host:play_previous', async (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;
    if (room.history.length === 0) return;

    if (room.currentTrack) {
      room.queue.unshift(room.currentTrack);
    }

    const prevTrack = room.history.pop()!;
    await ensureResolved(prevTrack);

    const sync = roomManager.setPlaying(room, {
      videoId: prevTrack.videoId,
      track: prevTrack,
      position: 0,
    });

    io.to(roomId).emit('queue_updated', room.queue);
    io.to(roomId).emit('history_updated', room.history);
    io.to(roomId).emit('sync:state', sync);
    scheduleAutoAdvance(room, roomId);
    prewarmNextInQueue(room, roomId);
  });

  socket.on('host:play_track', async (data: { roomId: string; track: any; timestamp?: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    const track = normalizeQueueItem(data.track, sender?.username);
    await ensureResolved(track);
    if (!isValidVideoId(track.videoId)) return;

    if (room.currentTrack && room.currentTrack.videoId !== track.videoId) {
      room.history.push(room.currentTrack);
      if (room.history.length > 50) room.history = room.history.slice(-50);
    }

    const qIndex = room.queue.findIndex(
      (t) => t.id === track.id || (track.videoId && t.videoId === track.videoId)
    );
    if (qIndex !== -1) {
      room.queue.splice(qIndex, 1);
      io.to(roomId).emit('queue_updated', room.queue);
    }

    const sync = roomManager.setPlaying(room, {
      videoId: track.videoId,
      track,
      position: typeof data.timestamp === 'number' ? data.timestamp : 0,
    });

    io.to(roomId).emit('sync:state', sync);
    io.to(roomId).emit('history_updated', room.history);
    scheduleAutoAdvance(room, roomId);
    prewarmNextInQueue(room, roomId);
  });

  // --- Queue Controls ---
  socket.on('host:queue_add', async (data: { roomId: string; item: any; playNext?: boolean }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId || !data?.item) return;

    const room = roomManager.ensureRoom(roomId, socket.id);
    if (!roomManager.hasControlPermission(room, socket.id)) return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    const newItem = normalizeQueueItem(data.item, sender?.username);

    if (data.playNext) {
      room.queue.unshift(newItem);
    } else {
      room.queue.push(newItem);
    }

    if (!room.currentVideoId && room.queue.length > 0) {
      const firstTrack = room.queue.shift()!;
      await ensureResolved(firstTrack);
      if (isValidVideoId(firstTrack.videoId)) {
        const sync = roomManager.setPlaying(room, {
          videoId: firstTrack.videoId,
          track: firstTrack,
          position: 0,
        });
        io.to(roomId).emit('sync:state', sync);
        scheduleAutoAdvance(room, roomId);
      }
    }

    io.to(roomId).emit('queue_updated', room.queue);
    prewarmNextInQueue(room, roomId);
  });

  socket.on('host:queue_add_bulk', async (data: { roomId: string; items: any[] }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId || !Array.isArray(data?.items) || data.items.length === 0) return;

    const room = roomManager.ensureRoom(roomId, socket.id);
    if (!roomManager.hasControlPermission(room, socket.id)) return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    const newItems = data.items.slice(0, 100).map((it) => normalizeQueueItem(it, sender?.username));
    room.queue.push(...newItems);

    if (!room.currentVideoId && room.queue.length > 0) {
      const firstTrack = room.queue.shift()!;
      io.to(roomId).emit('queue_updated', room.queue);
      await ensureResolved(firstTrack);
      if (isValidVideoId(firstTrack.videoId)) {
        const sync = roomManager.setPlaying(room, {
          videoId: firstTrack.videoId,
          track: firstTrack,
          position: 0,
        });
        io.to(roomId).emit('sync:state', sync);
        scheduleAutoAdvance(room, roomId);
      }
      prewarmNextInQueue(room, roomId);
      return;
    }

    io.to(roomId).emit('queue_updated', room.queue);
    prewarmNextInQueue(room, roomId);
  });

  socket.on('host:reorder_queue', (data: { roomId: string; newQueue: any[] }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;
    if (!Array.isArray(data.newQueue)) return;

    room.queue = data.newQueue.map((it) => normalizeQueueItem(it));
    io.to(roomId).emit('queue_updated', room.queue);
    prewarmNextInQueue(room, roomId);
  });

  socket.on('host:queue_clear', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    room.queue = [];
    io.to(roomId).emit('queue_updated', room.queue);
  });

  socket.on('host:queue_remove', (data: { roomId: string; index: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    if (data.index >= 0 && data.index < room.queue.length) {
      room.queue.splice(data.index, 1);
      io.to(roomId).emit('queue_updated', room.queue);
      prewarmNextInQueue(room, roomId);
    }
  });

  // --- Room Settings & Moderation (granular events — zero playback jitter!) ---
  socket.on('host:kick_user', (data: { roomId: string; targetSocketId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.isRoomHost(room, socket.id)) return;

    const target = room.users.find(
      (u) => u.socketId === data.targetSocketId || u.id === data.targetSocketId
    );
    roomManager.leaveRoom(roomId, data.targetSocketId);

    if (target) {
      io.to(target.socketId).emit('force_disconnect', { reason: 'kicked' });
      io.sockets.sockets.get(target.socketId)?.leave(roomId);
      socketRoomMap.delete(target.socketId);
    }
    io.to(roomId).emit('users_updated', room.users);
  });

  socket.on('host:ban_user', (data: { roomId: string; targetSocketId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.isRoomHost(room, socket.id)) return;

    const target = room.users.find(
      (u) => u.socketId === data.targetSocketId || u.id === data.targetSocketId
    );
    if (target) {
      if (!room.bannedUsers.includes(target.id)) room.bannedUsers.push(target.id);
      if (!room.bannedUsers.includes(target.socketId)) room.bannedUsers.push(target.socketId);
      roomManager.leaveRoom(roomId, target.socketId);
      io.to(target.socketId).emit('force_disconnect', { reason: 'banned' });
      io.sockets.sockets.get(target.socketId)?.leave(roomId);
      socketRoomMap.delete(target.socketId);
    }
    io.to(roomId).emit('users_updated', room.users);
  });

  socket.on('host:toggle_guest_control', (data: { roomId: string; allow: boolean }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.isRoomHost(room, socket.id)) return;

    room.allowGuestControl = Boolean(data.allow);
    io.to(roomId).emit('room_settings_updated', {
      allowGuestControl: room.allowGuestControl,
      loopMode: room.loopMode,
      isShuffle: room.isShuffle,
    });
  });

  socket.on('host:set_loop', (data: { roomId: string; mode: 'off' | 'track' | 'queue' }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    if (data.mode === 'off' || data.mode === 'track' || data.mode === 'queue') {
      room.loopMode = data.mode;
      io.to(roomId).emit('room_settings_updated', {
        allowGuestControl: room.allowGuestControl,
        loopMode: room.loopMode,
        isShuffle: room.isShuffle,
      });
    }
  });

  socket.on('host:set_shuffle', (data: { roomId: string; shuffle: boolean }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;

    room.isShuffle = Boolean(data.shuffle);
    if (room.isShuffle && room.queue.length > 1) {
      for (let i = room.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [room.queue[i], room.queue[j]] = [room.queue[j], room.queue[i]];
      }
      io.to(roomId).emit('queue_updated', room.queue);
      prewarmNextInQueue(room, roomId);
    }
    io.to(roomId).emit('room_settings_updated', {
      allowGuestControl: room.allowGuestControl,
      loopMode: room.loopMode,
      isShuffle: room.isShuffle,
    });
  });

  socket.on('leave_room', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId) return;

    const { room: updatedRoom, removedUser } = roomManager.leaveRoom(roomId, socket.id);
    socketRoomMap.delete(socket.id);
    socket.leave(roomId);

    if (updatedRoom) {
      io.to(roomId).emit('users_updated', updatedRoom.users);
      if (removedUser) {
        io.to(roomId).emit('user:left', {
          username: removedUser.username,
          avatar: removedUser.avatar,
        });
      }
    }
  });

  socket.on('host:delete_room', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.isRoomHost(room, socket.id)) return;

    clearAutoAdvance(roomId);
    roomManager.deleteRoom(roomId);
    io.to(roomId).emit('force_disconnect', { reason: 'room_deleted' });
    io.in(roomId).socketsLeave(roomId);
  });

  socket.on('reaction:send', (data: { roomId: string; emoji: string; username?: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId || !data?.emoji) return;
    socket.to(roomId).emit('reaction:broadcast', {
      emoji: String(data.emoji).slice(0, 8),
      username: data.username,
    });
  });
});

const PORT = Number(process.env.PORT || 3001);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Sangeetkar] Server listening on port ${PORT}`);
});