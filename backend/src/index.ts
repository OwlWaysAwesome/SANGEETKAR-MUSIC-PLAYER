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
import {
  ChatMessage,
  GtsAnswerMode,
  GtsDifficulty,
  GtsGuessTarget,
  GtsPoolId,
  QueueItem,
  Room,
  TrackSuggestion,
} from './models';
import { getFastInnertube, parseAnyUrl, resolveTrackJIT, searchYouTubeTracks } from './utils/importer';
import {
  handleStreamRequest,
  hasDirectStreamAuth,
  isValidVideoId,
  prewarmVideo,
} from './services/streamService';
import { GameManager } from './games/GameManager';
import { handleGameAudioRequest } from './games/gameAudioService';
import { GTS_POOL_LIST } from './games/gtsPools';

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

let gameManagerRef: GameManager | null = null;
const roomManager = new RoomManager({
  onRoomPruned: (prunedRoomId) => {
    clearAutoAdvance(prunedRoomId);
    gameManagerRef?.cleanupRoom(prunedRoomId);
  },
});
const socketRoomMap = new Map<string, string>();
const roomAutoAdvanceTimers = new Map<string, ReturnType<typeof setTimeout>>();

// Bounded caches to keep search, autocomplete, and synced lyrics ultra-fast on free tier
const searchCache = new Map<string, { results: any[]; expiresAt: number }>();
const suggestCache = new Map<string, { suggestions: string[]; expiresAt: number }>();
const lyricsCache = new Map<string, { payload: any; expiresAt: number }>();

function clearAutoAdvance(roomId: string) {
  const existing = roomAutoAdvanceTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    roomAutoAdvanceTimers.delete(roomId);
  }
}

function pauseIfRoomEmpty(room: Room | null) {
  if (!room || room.users.length > 0) return;
  clearAutoAdvance(room.id);
  if (room.status === 'playing') {
    roomManager.setPaused(room);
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

// --- Multiplayer Games Opaque Anti-Cheat Audio Proxy & Curated Pool Metadata ---
app.get('/api/game/audio/:roundToken', handleGameAudioRequest);
app.get('/api/game/pools', (_req, res) => {
  res.json(GTS_POOL_LIST);
});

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

// --- Smart Lyrics Proxy Route (YouTube title parsing + duration scoring + 15m cache) ---
const GENERIC_UPLOADER_RE =
  /(t-series|sony\s*music|zeemusic|vevo|topic|records|official|music\s*india|tips\s*official|yrf|saregama|colors|lyrical|audio|channel|worldwide)/i;

function sanitizeLyricsTitle(raw: string): string {
  return raw
    .replace(/\s*\([^)]*(official|video|audio|lyric|visualizer|hd|hq|4k|8k|full\s*song|music\s*video|mv|slowed|reverb|bass|status|remix|\bfeat\.?|\bft\.?)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*(official|video|audio|lyric|visualizer|hd|hq|4k|8k|full\s*song|music\s*video|mv|\bfeat\.?|\bft\.?)[^\]]*\]/gi, '')
    .replace(/\s*\|\s*.*$/g, '') // drop "| T-Series | Movie Name" trailing pipe metadata
    .replace(/\s+\b(?:feat\.?|ft\.?)\s+.*$/gi, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseYouTubeTitleParts(rawTitle: string, rawArtist: string): {
  trackName: string;
  artistName: string;
  fuzzyQuery: string;
} {
  const cleaned = sanitizeLyricsTitle(rawTitle);
  const cleanArtist = rawArtist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();
  const artistUsable = Boolean(cleanArtist) && !GENERIC_UPLOADER_RE.test(cleanArtist);

  // Common YouTube pattern: "Artist - Song Title"
  const dashMatch = cleaned.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].trim();
    return {
      trackName: right,
      artistName: left,
      fuzzyQuery: `${left} ${right}`,
    };
  }

  return {
    trackName: cleaned,
    artistName: artistUsable ? cleanArtist : '',
    fuzzyQuery: artistUsable ? `${cleaned} ${cleanArtist}` : cleaned,
  };
}

function tokenizeForLyrics(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\u00c0-\u024f\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function tokenOverlapRatio(target: string, candidate: string): number {
  const tTokens = tokenizeForLyrics(target);
  const cTokens = new Set(tokenizeForLyrics(candidate));
  if (tTokens.length === 0 || cTokens.size === 0) return 0;
  let hits = 0;
  for (const w of tTokens) {
    if (cTokens.has(w)) hits += 1;
  }
  return hits / tTokens.length;
}

function pickBestLyricMatch(
  candidates: any[],
  opts: { targetTrack?: string; targetArtist?: string; targetDuration?: number }
): any | null {
  const valid = candidates.filter((c) => Boolean(c?.syncedLyrics || c?.plainLyrics));
  if (valid.length === 0) return null;

  let best: any | null = null;
  let bestScore = -Infinity;

  const normTargetTrack = (opts.targetTrack || '').trim().toLowerCase();
  const normTargetArtist = (opts.targetArtist || '').trim().toLowerCase();

  for (const item of valid) {
    let score = 0;
    const candTrack = String(item.trackName || '');
    const candArtist = String(item.artistName || '');
    const candCombined = `${candTrack} ${candArtist}`;

    if (normTargetTrack) {
      const trackRatio = tokenOverlapRatio(normTargetTrack, candTrack);
      const combinedRatio = tokenOverlapRatio(normTargetTrack, candCombined);
      const bestTitleRatio = Math.max(trackRatio, combinedRatio * 0.8);
      if (candTrack.trim().toLowerCase() === normTargetTrack) {
        score += 1200;
      } else if (bestTitleRatio > 0) {
        score += Math.round(bestTitleRatio * 900);
      } else {
        // Heavily penalize completely unrelated track titles
        score -= 1200;
      }
    }

    if (normTargetArtist) {
      const artistRatio = Math.max(
        tokenOverlapRatio(normTargetArtist, candArtist),
        tokenOverlapRatio(normTargetArtist, candCombined) * 0.7
      );
      score += Math.round(artistRatio * 550);
    }

    if (item.syncedLyrics) score += 320;
    else if (item.plainLyrics) score += 80;

    if (
      typeof opts.targetDuration === 'number' &&
      opts.targetDuration > 10 &&
      typeof item.duration === 'number' &&
      item.duration > 0
    ) {
      const diff = Math.abs(item.duration - opts.targetDuration);
      if (diff <= 5) score += 260;
      else if (diff <= 15) score += 140;
      else score -= Math.min(220, diff * 1.5);
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best;
}

app.get('/api/lyrics', async (req, res) => {
  const manualQuery = String(req.query.q || '').trim().slice(0, 140);
  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  const durationNum = Number(req.query.duration || 0);
  const targetDuration = Number.isFinite(durationNum) && durationNum > 0 ? durationNum : undefined;

  if (!manualQuery && !title) {
    return res.status(400).json({ error: 'Title or search query required' });
  }

  const cacheKey = `${manualQuery || title}::${artist}::${targetDuration ? Math.round(targetDuration / 5) * 5 : 0}`.toLowerCase();
  const cached = lyricsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }

  const lrclibHeaders = {
    'User-Agent': 'Sangeetkar Music Player v2.1 (https://musicapp.alwaystired.me)',
  };

  const fetchLrclib = async (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    const response = await axios.get(`https://lrclib.net/api/search?${qs}`, {
      headers: lrclibHeaders,
      timeout: 7000,
    });
    return Array.isArray(response.data) ? response.data : [];
  };

  try {
    let candidates: any[] = [];
    let matchOpts: { targetTrack?: string; targetArtist?: string; targetDuration?: number } = {
      targetDuration,
    };

    if (manualQuery) {
      candidates = await fetchLrclib({ q: manualQuery });
      matchOpts = { targetTrack: manualQuery, targetDuration };
    } else {
      const parsed = parseYouTubeTitleParts(title, artist);
      matchOpts = {
        targetTrack: parsed.trackName,
        targetArtist: parsed.artistName,
        targetDuration,
      };

      // Pass 1: Structured track + artist lookup when artist is reliable
      if (parsed.trackName && parsed.artistName) {
        candidates = await fetchLrclib({
          track_name: parsed.trackName,
          artist_name: parsed.artistName,
        });
      }

      // Pass 2: Full-text fuzzy query (handles swapped "Title - Artist" & Bollywood/global titles!)
      if (!candidates.some((c) => c?.syncedLyrics) && parsed.fuzzyQuery) {
        const fuzzy = await fetchLrclib({ q: parsed.fuzzyQuery });
        candidates = [...candidates, ...fuzzy];
      }

      // Pass 3: Bare cleaned track name fallback
      if (candidates.length === 0 && parsed.trackName && parsed.trackName !== parsed.fuzzyQuery) {
        candidates = await fetchLrclib({ q: parsed.trackName });
      }
    }

    const bestMatch = pickBestLyricMatch(candidates, matchOpts);
    if (!bestMatch) {
      return res.status(404).json({ error: 'No lyrics found' });
    }

    const payload = {
      trackName: bestMatch.trackName,
      artistName: bestMatch.artistName,
      duration: bestMatch.duration || null,
      syncedLyrics: bestMatch.syncedLyrics || null,
      plainLyrics: bestMatch.plainLyrics || null,
    };

    if (lyricsCache.size >= 250) {
      const oldest = lyricsCache.keys().next().value;
      if (oldest) lyricsCache.delete(oldest);
    }
    lyricsCache.set(cacheKey, { payload, expiresAt: Date.now() + 15 * 60 * 1000 });
    return res.json(payload);
  } catch (error: any) {
    console.error('[Lyrics] Error:', error.message);
    return res.status(500).json({ error: 'Failed to fetch lyrics' });
  }
});

// --- CORS-safe YouTube Thumbnail Proxy (guarantees reliable ambient color extraction) ---
const thumbCache = new Map<string, { buf: Buffer; contentType: string; expiresAt: number }>();

app.get('/api/thumbnail/:videoId', async (req, res) => {
  const videoId = String(req.params.videoId || '').trim();
  if (!isValidVideoId(videoId)) {
    return res.status(400).end();
  }

  const cached = thumbCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.send(cached.buf);
  }

  const urls = [
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
  ];

  for (const url of urls) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 6000,
      });
      const buf = Buffer.from(response.data);
      const contentType = String(response.headers['content-type'] || 'image/jpeg');
      if (thumbCache.size >= 200) {
        const oldest = thumbCache.keys().next().value;
        if (oldest) thumbCache.delete(oldest);
      }
      thumbCache.set(videoId, { buf, contentType, expiresAt: Date.now() + 60 * 60 * 1000 });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.send(buf);
    } catch {
      // try next resolution
    }
  }

  return res.status(404).end();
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

const gameManager = new GameManager({
  onSyncRoomGameState: (room) => {
    for (const u of room.users) {
      io.to(u.socketId).emit('game:state', gameManager.getClientState(room, u.id));
    }
  },
  onSyncUserGameState: (room, user) => {
    io.to(user.socketId).emit('game:state', gameManager.getClientState(room, user.id));
  },
  onBroadcastLeaderboard: (roomId, leaderboard) => {
    io.to(roomId).emit('game:leaderboard', leaderboard);
  },
  onRecordHistory: (roomId, gameType, key) => {
    io.to(roomId).emit('game:history_record', { gameType, key });
  },
  onGtsSuspendPlayback: (room) => {
    if (!room.stashedPlayback) {
      room.stashedPlayback = {
        currentVideoId: room.currentVideoId,
        currentTrack: room.currentTrack,
        status: room.status,
        position: roomManager.getCurrentPosition(room),
        loopMode: room.loopMode,
      };
    }
    clearAutoAdvance(room.id);
    if (room.status === 'playing') {
      const pausedSync = roomManager.setPaused(room, room.stashedPlayback.position);
      io.to(room.id).emit('sync:state', pausedSync);
    }
  },
  onGtsRestorePlayback: (room) => {
    const stashed = room.stashedPlayback;
    room.stashedPlayback = null;
    if (!stashed || !stashed.currentVideoId) return;

    room.loopMode = stashed.loopMode;
    if (stashed.status === 'playing') {
      const resumed = roomManager.setPlaying(room, {
        videoId: stashed.currentVideoId,
        track: stashed.currentTrack,
        position: stashed.position,
      });
      io.to(room.id).emit('sync:state', resumed);
      scheduleAutoAdvance(room, room.id);
    } else {
      const paused = roomManager.setPaused(room, stashed.position);
      io.to(room.id).emit('sync:state', paused);
    }
  },
  onGameError: (roomId, message, targetSocketId) => {
    if (targetSocketId) {
      io.to(targetSocketId).emit('game:error', { message });
    } else {
      io.to(roomId).emit('game:error', { message });
    }
  },
});
gameManagerRef = gameManager;

function buildClientRoomState(room: Room, viewerUserId?: string) {
  return roomManager.toClientState(room, Date.now(), {
    gameState: gameManager.getClientState(room, viewerUserId),
    gameLeaderboard: gameManager.getLeaderboard(room.id),
  });
}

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

  const pushSystemChat = (
    room: Room,
    roomId: string,
    text: string,
    excludeSocket?: Socket
  ) => {
    const sysMsg: ChatMessage = {
      id: crypto.randomUUID(),
      kind: 'system',
      userId: 'system',
      username: 'System',
      text,
      timestamp: Date.now(),
    };
    room.messages.push(sysMsg);
    if (room.messages.length > 80) {
      room.messages = room.messages.slice(-80);
    }
    if (excludeSocket) {
      excludeSocket.to(roomId).emit('chat:message', sysMsg);
    } else {
      io.to(roomId).emit('chat:message', sysMsg);
    }
  };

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
        const { room: prevRoom, removedUser, promotedHost } = roomManager.leaveRoom(prevRoomId, socket.id);
        socket.leave(prevRoomId);
        if (prevRoom) {
          if (promotedHost) {
            io.to(promotedHost.socketId).emit('role_assigned', { isHost: true, userId: promotedHost.id });
            pushSystemChat(prevRoom, prevRoomId, `${promotedHost.username} is now the room host`);
          }
          io.to(prevRoomId).emit('users_updated', prevRoom.users);
          if (removedUser) {
            io.to(prevRoomId).emit('user:left', {
              username: removedUser.username,
              avatar: removedUser.avatar,
            });
            pushSystemChat(prevRoom, prevRoomId, `${removedUser.username} has left the room`);
          }
          gameManager.onRoomMembersChanged(prevRoom);
          pauseIfRoomEmpty(prevRoom);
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

      // Post join system notice before room_state so the joining user sees it cleanly via room_state
      // and existing listeners receive it in real time via chat:message (zero duplicates, zero jitter)
      if (result.isNewJoin) {
        pushSystemChat(result.room, roomId, `${result.user.username} joined the room`, socket);
      }

      // Hydrate ONLY the joining client with full playback + personalized game state so existing listeners NEVER jitter!
      socket.emit('role_assigned', { isHost: result.user.isHost, userId: canonicalUserId });
      socket.emit('room_state', buildClientRoomState(result.room, canonicalUserId));

      // Notify existing listeners only of the updated roster (zero audio disruption)
      socket.to(roomId).emit('users_updated', result.room.users);
      socket.to(roomId).emit('user:joined', {
        id: result.user.id,
        username: result.user.username,
        avatar: result.user.avatar,
      });

      // Keep active Globle player progress roster in sync when a new listener joins
      if (gameManager.hasActiveGame(roomId)) {
        gameManager.onRoomMembersChanged(result.room);
      }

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
      const viewer = room.users.find((u) => u.socketId === socket.id);
      socket.emit('room_state', buildClientRoomState(room, viewer?.id));
    }
  });

  socket.on('disconnect', () => {
    const roomId = socketRoomMap.get(socket.id);
    if (!roomId) return;

    const { room: updatedRoom, removedUser, promotedHost } = roomManager.leaveRoom(roomId, socket.id);
    socketRoomMap.delete(socket.id);

    if (updatedRoom) {
      if (promotedHost) {
        io.to(promotedHost.socketId).emit('role_assigned', { isHost: true, userId: promotedHost.id });
        pushSystemChat(updatedRoom, roomId, `${promotedHost.username} is now the room host`);
      }
      io.to(roomId).emit('users_updated', updatedRoom.users);
      if (removedUser) {
        io.to(roomId).emit('user:left', {
          username: removedUser.username,
          avatar: removedUser.avatar,
        });
        pushSystemChat(updatedRoom, roomId, `${removedUser.username} has left the room`);
      }
      gameManager.onRoomMembersChanged(updatedRoom);
      pauseIfRoomEmpty(updatedRoom);
    }
  });

  // --- Playback Controls ---
  socket.on('host:play', (data: { roomId: string; videoId?: string; timestamp?: number }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'End Guess the Song to resume room music.' });
      return;
    }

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
    if (gameManager.isGuessTheSongActive(roomId)) return;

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
    if (gameManager.isGuessTheSongActive(roomId)) return;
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
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'End Guess the Song to switch room tracks.' });
      return;
    }

    await advanceToNextTrack(room, roomId);
  });

  socket.on('host:play_previous', async (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.hasControlPermission(room, socket.id)) return;
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'End Guess the Song to switch room tracks.' });
      return;
    }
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
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'End Guess the Song to play tracks from the queue.' });
      return;
    }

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
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'Cannot add songs while Guess the Song is in progress.' });
      return;
    }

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
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'Cannot add songs while Guess the Song is in progress.' });
      return;
    }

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
    gameManager.onRoomMembersChanged(room);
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
    gameManager.onRoomMembersChanged(room);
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

  socket.on('host:transfer_host', (data: { roomId: string; targetSocketId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId || !data?.targetSocketId) return;

    const result = roomManager.transferHost(roomId, socket.id, data.targetSocketId);
    if (!result) return;

    const { room, previousHost, newHost } = result;
    io.to(previousHost.socketId).emit('role_assigned', { isHost: false });
    io.to(newHost.socketId).emit('role_assigned', { isHost: true });
    io.to(roomId).emit('users_updated', room.users);
    io.to(roomId).emit('host:transferred', {
      fromUsername: previousHost.username,
      toUsername: newHost.username,
    });
    pushSystemChat(room, roomId, `${previousHost.username} made ${newHost.username} the room host`);
  });

  socket.on('leave_room', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId) return;

    const { room: updatedRoom, removedUser, promotedHost } = roomManager.leaveRoom(roomId, socket.id);
    socketRoomMap.delete(socket.id);
    socket.leave(roomId);

    if (updatedRoom) {
      if (promotedHost) {
        io.to(promotedHost.socketId).emit('role_assigned', { isHost: true, userId: promotedHost.id });
        pushSystemChat(updatedRoom, roomId, `${promotedHost.username} is now the room host`);
      }
      io.to(roomId).emit('users_updated', updatedRoom.users);
      if (removedUser) {
        io.to(roomId).emit('user:left', {
          username: removedUser.username,
          avatar: removedUser.avatar,
        });
        pushSystemChat(updatedRoom, roomId, `${removedUser.username} has left the room`);
      }
      gameManager.onRoomMembersChanged(updatedRoom);
      pauseIfRoomEmpty(updatedRoom);
    }
  });

  socket.on('host:delete_room', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !roomManager.isRoomHost(room, socket.id)) return;

    clearAutoAdvance(roomId);
    gameManager.cleanupRoom(roomId);
    roomManager.deleteRoom(roomId);
    io.to(roomId).emit('force_disconnect', { reason: 'room_deleted' });
    io.in(roomId).socketsLeave(roomId);
  });

  // --- Participant Song & Playlist Suggestions (Host-Only mode: Vote-to-Approve + Host Approval) ---
  const emitSuggestions = (room: Room, roomId: string) => {
    io.to(roomId).emit('suggestions_updated', {
      suggestions: room.suggestions,
      voteThreshold: roomManager.getVoteThreshold(room),
    });
  };

  const promoteSuggestionToQueue = async (
    room: Room,
    roomId: string,
    suggestion: TrackSuggestion,
    opts: { by: 'host' | 'vote'; playNext?: boolean }
  ) => {
    room.suggestions = room.suggestions.filter((s) => s.id !== suggestion.id);
    emitSuggestions(room, roomId);

    const items = suggestion.tracks.map((t) =>
      normalizeQueueItem(t, suggestion.suggestedBy.username)
    );
    if (items.length === 0) return;

    if (opts.playNext) {
      room.queue.unshift(...items);
    } else {
      room.queue.push(...items);
    }

    io.to(roomId).emit('suggestion:approved', {
      title: suggestion.title,
      kind: suggestion.kind,
      count: items.length,
      by: opts.by,
      suggestedBy: suggestion.suggestedBy.username,
    });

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
  };

  socket.on(
    'suggestion:add',
    async (data: {
      roomId: string;
      kind?: 'track' | 'playlist';
      title?: string;
      tracks?: any[];
      item?: any;
    }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      const room = roomId ? roomManager.getRoom(roomId) : undefined;
      if (!room) return;
      if (gameManager.isGuessTheSongActive(roomId)) {
        socket.emit('game:error', { message: 'Cannot add songs while Guess the Song is in progress.' });
        return;
      }

      const sender = room.users.find((u) => u.socketId === socket.id);
      if (!sender) return;

      const rawTracks = Array.isArray(data.tracks)
        ? data.tracks
        : data.item
        ? [data.item]
        : [];
      if (rawTracks.length === 0) return;

      const normalizedTracks = rawTracks
        .slice(0, 100)
        .map((t) => normalizeQueueItem(t, sender.username));

      // In Open Jam mode (allowGuestControl === true), participants add straight to queue without approval!
      if (room.allowGuestControl) {
        room.queue.push(...normalizedTracks);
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
        return;
      }

      const kind: 'track' | 'playlist' =
        data.kind === 'playlist' || normalizedTracks.length > 1 ? 'playlist' : 'track';

      // Deduplicate single-track suggestions: if same videoId is already pending, upvote it instead
      if (kind === 'track' && normalizedTracks[0].videoId) {
        const existing = room.suggestions.find(
          (s) => s.kind === 'track' && s.tracks[0]?.videoId === normalizedTracks[0].videoId
        );
        if (existing) {
          if (!existing.votes.includes(sender.id)) {
            existing.votes.push(sender.id);
          }
          const required = roomManager.getVoteThreshold(room);
          if (existing.votes.length >= required) {
            await promoteSuggestionToQueue(room, roomId, existing, { by: 'vote' });
          } else {
            emitSuggestions(room, roomId);
          }
          return;
        }
      }

      const first = normalizedTracks[0];
      const title =
        kind === 'playlist'
          ? String(data.title || 'Suggested Playlist').slice(0, 140)
          : first.title;
      const subtitle =
        kind === 'playlist'
          ? `${normalizedTracks.length} tracks`
          : first.author || 'Unknown Artist';

      const suggestion: TrackSuggestion = {
        id: crypto.randomUUID(),
        kind,
        title,
        subtitle,
        thumbnail: first.thumbnail || '',
        tracks: normalizedTracks,
        suggestedBy: {
          userId: sender.id,
          username: sender.username,
          avatar: sender.avatar,
          avatarColor: sender.avatarColor,
        },
        votes: [sender.id],
        createdAt: Date.now(),
      };

      room.suggestions.push(suggestion);
      if (room.suggestions.length > 30) {
        room.suggestions = room.suggestions.slice(-30);
      }

      emitSuggestions(room, roomId);
      socket.to(roomId).emit('suggestion:created', {
        title: suggestion.title,
        kind: suggestion.kind,
        count: suggestion.tracks.length,
        username: sender.username,
      });
    }
  );

  socket.on('suggestion:vote', async (data: { roomId: string; suggestionId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || room.allowGuestControl || !data?.suggestionId) return;
    if (gameManager.isGuessTheSongActive(roomId)) {
      socket.emit('game:error', { message: 'Cannot add songs while Guess the Song is in progress.' });
      return;
    }

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const suggestion = room.suggestions.find((s) => s.id === data.suggestionId);
    if (!suggestion) return;

    const idx = suggestion.votes.indexOf(sender.id);
    if (idx >= 0) {
      suggestion.votes.splice(idx, 1);
    } else {
      suggestion.votes.push(sender.id);
    }

    const required = roomManager.getVoteThreshold(room);
    if (suggestion.votes.length >= required) {
      await promoteSuggestionToQueue(room, roomId, suggestion, { by: 'vote' });
    } else {
      emitSuggestions(room, roomId);
    }
  });

  socket.on(
    'suggestion:approve',
    async (data: { roomId: string; suggestionId: string; playNext?: boolean }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      const room = roomId ? roomManager.getRoom(roomId) : undefined;
      if (!room || !data?.suggestionId || !roomManager.isRoomHost(room, socket.id)) return;
      if (gameManager.isGuessTheSongActive(roomId)) {
        socket.emit('game:error', { message: 'Cannot add songs while Guess the Song is in progress.' });
        return;
      }

      const suggestion = room.suggestions.find((s) => s.id === data.suggestionId);
      if (!suggestion) return;

      await promoteSuggestionToQueue(room, roomId, suggestion, {
        by: 'host',
        playNext: Boolean(data.playNext),
      });
    }
  );

  socket.on('suggestion:reject', (data: { roomId: string; suggestionId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !data?.suggestionId) return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const suggestion = room.suggestions.find((s) => s.id === data.suggestionId);
    if (!suggestion) return;

    const canRemove =
      roomManager.isRoomHost(room, socket.id) ||
      suggestion.suggestedBy.userId === sender.id;
    if (!canRemove) return;

    room.suggestions = room.suggestions.filter((s) => s.id !== data.suggestionId);
    emitSuggestions(room, roomId);
  });

  let lastChatAt = 0;
  socket.on('chat:send', (data: { roomId: string; text: string; replyToId?: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || typeof data?.text !== 'string') return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const now = Date.now();
    if (now - lastChatAt < 220) return;

    const cleanedText = data.text.replace(/\s+/g, ' ').trim().slice(0, 400);
    if (!cleanedText) return;
    lastChatAt = now;

    if (gameManager.isChatSpoiler(roomId, cleanedText)) {
      socket.emit('game:error', {
        message: 'Message hidden to avoid spoiling the active game.',
      });
      return;
    }

    let replyTo: ChatMessage['replyTo'];
    if (typeof data.replyToId === 'string' && data.replyToId) {
      const target = room.messages.find((m) => m.id === data.replyToId && m.kind !== 'system');
      if (target) {
        replyTo = {
          id: target.id,
          username: target.username,
          text: target.text.slice(0, 120),
        };
      }
    }

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      kind: 'user',
      userId: sender.id,
      username: sender.username,
      avatar: sender.avatar,
      avatarColor: sender.avatarColor,
      isHost: sender.isHost,
      text: cleanedText,
      replyTo,
      reactions: {},
      timestamp: now,
    };

    room.messages.push(msg);
    if (room.messages.length > 80) {
      room.messages = room.messages.slice(-80);
    }

    io.to(roomId).emit('chat:message', msg);
  });

  socket.on('chat:react', (data: { roomId: string; messageId: string; emoji: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || !data?.messageId || typeof data?.emoji !== 'string') return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const emoji = data.emoji.trim().slice(0, 32);
    if (!emoji) return;

    const msg = room.messages.find((m) => m.id === data.messageId && m.kind !== 'system');
    if (!msg) return;

    if (!msg.reactions) msg.reactions = {};
    const list = msg.reactions[emoji] || [];
    const idx = list.indexOf(sender.id);
    if (idx >= 0) {
      list.splice(idx, 1);
      if (list.length === 0) {
        delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = list;
      }
    } else {
      // Cap distinct emojis per message at 12
      if (!msg.reactions[emoji] && Object.keys(msg.reactions).length >= 12) return;
      msg.reactions[emoji] = [...list, sender.id];
    }

    io.to(roomId).emit('chat:reaction_updated', {
      messageId: msg.id,
      reactions: msg.reactions,
    });
  });

  socket.on('reaction:send', (data: { roomId: string; emoji: string; username?: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    if (!roomId || !data?.emoji) return;
    socket.to(roomId).emit('reaction:broadcast', {
      emoji: String(data.emoji).slice(0, 32),
      username: data.username,
    });
  });

  // --- Synchronized Multiplayer Games (Globle & Guess the Song) ---
  socket.on(
    'game:seed_history',
    (data: { roomId: string; globleKeys?: string[]; gtsKeys?: string[] }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      if (!roomId) return;
      const room = roomManager.getRoom(roomId);
      if (!room) return;
      const member = room.users.find((u) => u.socketId === socket.id);
      if (!member) return;
      gameManager.seedHistory(roomId, {
        globleKeys: Array.isArray(data.globleKeys) ? data.globleKeys : undefined,
        gtsKeys: Array.isArray(data.gtsKeys) ? data.gtsKeys : undefined,
      });
    }
  );

  socket.on(
    'game:start_globle',
    (data: { roomId: string; excludeSeedKeys?: string[] }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      const room = roomId ? roomManager.getRoom(roomId) : undefined;
      if (!room) return;
      if (!roomManager.hasControlPermission(room, socket.id)) {
        socket.emit('game:error', { message: 'Only the host can start games in Host Only mode.' });
        return;
      }
      gameManager.startGloble(room, data.excludeSeedKeys);
    }
  );

  socket.on('game:globle_guess', (data: { roomId: string; country: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || typeof data?.country !== 'string') return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const result = gameManager.submitGlobleGuess(room, sender, data.country);
    if (!result.ok) {
      if (result.reason === 'duplicate') {
        socket.emit('game:globle_duplicate', result.country);
      } else if (result.reason === 'invalid_country') {
        socket.emit('game:error', { message: 'Country not recognized. Pick from suggestions.' });
      }
    }
  });

  socket.on('game:globle_reveal', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room) return;
    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;
    gameManager.revealGlobleAnswer(room, sender);
  });

  socket.on('game:globle_next', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room) return;
    if (!roomManager.hasControlPermission(room, socket.id)) {
      socket.emit('game:error', { message: 'Only the host can start the next country in Host Only mode.' });
      return;
    }
    gameManager.nextGlobleRound(room);
  });

  socket.on(
    'game:start_gts',
    async (data: {
      roomId: string;
      poolId: GtsPoolId;
      rounds: number;
      difficulty?: GtsDifficulty;
      answerMode?: GtsAnswerMode;
      guessTarget?: GtsGuessTarget;
      customPlaylistUrl?: string;
      excludeSeedKeys?: string[];
    }) => {
      const roomId = data?.roomId?.trim().toLowerCase();
      const room = roomId ? roomManager.getRoom(roomId) : undefined;
      if (!room) return;
      if (!roomManager.hasControlPermission(room, socket.id)) {
        socket.emit('game:error', { message: 'Only the host can start games in Host Only mode.' });
        return;
      }
      await gameManager.startGuessTheSong(
        room,
        {
          poolId: data.poolId || 'global-hits',
          rounds: Number(data.rounds) || 10,
          difficulty: data.difficulty,
          answerMode: data.answerMode,
          guessTarget: data.guessTarget,
          customPlaylistUrl: data.customPlaylistUrl,
          excludeSeedKeys: data.excludeSeedKeys,
        },
        socket.id
      );
    }
  );

  socket.on('game:gts_guess', (data: { roomId: string; guess: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || typeof data?.guess !== 'string') return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const trimmed = data.guess.trim().slice(0, 140);
    if (!trimmed) return;

    const res = gameManager.submitGtsGuess(room, sender, trimmed);
    socket.emit('game:gts_guess_result', res);
  });

  socket.on('game:gts_choice', (data: { roomId: string; choiceId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room || typeof data?.choiceId !== 'string') return;

    const sender = room.users.find((u) => u.socketId === socket.id);
    if (!sender) return;

    const choiceId = data.choiceId.trim().slice(0, 16);
    if (!choiceId) return;

    const res = gameManager.submitGtsChoice(room, sender, choiceId);
    socket.emit('game:gts_choice_result', res);
  });

  socket.on('game:gts_skip_round', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room) return;
    if (!roomManager.hasControlPermission(room, socket.id)) {
      socket.emit('game:error', { message: 'Only the host can skip rounds in Host Only mode.' });
      return;
    }
    gameManager.skipGtsRound(room);
  });

  socket.on('game:end', (data: { roomId: string }) => {
    const roomId = data?.roomId?.trim().toLowerCase();
    const room = roomId ? roomManager.getRoom(roomId) : undefined;
    if (!room) return;
    if (!roomManager.hasControlPermission(room, socket.id)) {
      socket.emit('game:error', { message: 'Only the host can end games in Host Only mode.' });
      return;
    }
    gameManager.endGame(room);
  });
});

const PORT = Number(process.env.PORT || 3001);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Sangeetkar] Server listening on port ${PORT}`);
});