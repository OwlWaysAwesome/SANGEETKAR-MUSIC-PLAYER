import crypto from 'crypto';
import axios from 'axios';
import type { Request, Response } from 'express';
import { resolveAudioStream, hasDirectStreamAuth, isValidVideoId } from '../services/streamService';
import { searchYouTubeTracks } from '../utils/importer';
import { normalizeText, cleanSongTitle, cleanArtistName } from './textNormalize';

export interface GameTrackInput {
  id: string;
  title: string;
  artist: string;
  videoId?: string;
  thumbnail?: string;
  alternateTitles?: string[];
  alternateArtists?: string[];
}

export interface PreparedGameAudio {
  roundToken: string;
  audioUrl: string;
  clipStartOffsetSec: number;
  revealTitle: string;
  revealArtist: string;
  revealThumbnail: string;
  provider: 'itunes' | 'deezer' | 'youtube_proxy';
}

interface StoredAudioToken {
  roomId: string;
  sourceUrl: string;
  headers: Record<string, string>;
  mimeType: string;
  videoId?: string;
  buffer?: Buffer;
  expiresAt: number;
}

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Filter out karaoke, covers, tributes, instrumental fakes, lullabies, ringtones, and unofficial remixes
const UNDESIRED_VARIANT_RE =
  /\b(karaoke|tribute|cover|instrumental|lullaby|8-?bit|ringtone|music\s*box|piano\s*version|acoustic\s*cover|originally\s*performed\s*by|in\s*the\s*style\s*of|made\s*famous\s*by|backing\s*track|sped\s*up|slowed|reverb|nightcore|lo-?fi\s*version|remix)\b/i;

const TOKEN_TTL_MS = 10 * 60 * 1000;
const MAX_SINGLE_PREVIEW_BYTES = 2_500_000; // 2.5MB max for a 30s preview
const MIN_VALID_AUDIO_BYTES = 16_384; // 16KB minimum to reject empty/error responses
const MAX_TOTAL_BUFFER_BYTES = 40 * 1024 * 1024; // 40MB global RAM guard
const tokenStore = new Map<string, StoredAudioToken>();

function getTotalBufferedBytes(): number {
  let total = 0;
  for (const entry of tokenStore.values()) {
    if (entry.buffer) total += entry.buffer.length;
  }
  return total;
}

// Brief cooldown timestamps if a provider returns HTTP 429 / 5xx so we fall back smoothly
const providerBackoffUntil: Record<'itunes' | 'deezer', number> = {
  itunes: 0,
  deezer: 0,
};

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of tokenStore.entries()) {
    if (entry.expiresAt <= now) {
      tokenStore.delete(token);
    }
  }
}, 2 * 60 * 1000);
cleanupInterval.unref?.();

function isUndesiredVariant(candidateTitle: string, candidateArtist: string, targetTitle: string): boolean {
  // Only allow the word "remix" or "instrumental" if the target track itself explicitly asks for it
  const targetNorm = normalizeText(targetTitle);
  const combined = `${candidateTitle} ${candidateArtist}`;
  if (!UNDESIRED_VARIANT_RE.test(combined)) return false;

  if (/\bremix\b/i.test(combined) && targetNorm.includes('remix')) return false;
  if (/\binstrumental\b/i.test(combined) && targetNorm.includes('instrumental')) return false;
  return true;
}

function scorePreviewCandidate(
  candTitle: string,
  candArtist: string,
  targetTitle: string,
  targetArtist: string,
  alternateArtists: string[] = []
): number {
  if (isUndesiredVariant(candTitle, candArtist, targetTitle)) {
    return -1000;
  }

  const normCandTitle = normalizeText(cleanSongTitle(candTitle));
  const normCandArtist = normalizeText(cleanArtistName(candArtist));
  const normTargetTitle = normalizeText(cleanSongTitle(targetTitle));
  const targetArtists = [targetArtist, ...alternateArtists]
    .flatMap((a) => cleanArtistName(a).split(/,|&|\bfeat\.?\b|\bft\.?\b/i))
    .map((a) => normalizeText(a))
    .filter((a) => a.length >= 2);

  let score = 0;

  // Title match scoring
  if (normCandTitle === normTargetTitle) {
    score += 600;
  } else if (
    normCandTitle.includes(normTargetTitle) ||
    normTargetTitle.includes(normCandTitle)
  ) {
    score += 360;
  } else {
    const tWords = normTargetTitle.split(' ').filter((w) => w.length >= 2);
    const cWords = new Set(normCandTitle.split(' ').filter((w) => w.length >= 2));
    if (tWords.length > 0) {
      const hits = tWords.filter((w) => cWords.has(w)).length;
      const ratio = hits / tWords.length;
      if (ratio >= 0.7) score += Math.round(ratio * 300);
      else score -= 350;
    }
  }

  // Exact official artist match scoring
  let artistMatched = false;
  for (const ta of targetArtists) {
    if (normCandArtist === ta) {
      score += 550;
      artistMatched = true;
      break;
    }
    if (normCandArtist.includes(ta) || ta.includes(normCandArtist)) {
      score += 420;
      artistMatched = true;
      break;
    }
  }
  if (!artistMatched && targetArtists.length > 0) {
    score -= 450;
  }

  // Mild penalty for live recordings unless requested
  if (/\blive\b/i.test(candTitle) && !/\blive\b/i.test(targetTitle)) {
    score -= 180;
  }

  return score;
}

async function lookupItunesPreview(
  track: GameTrackInput
): Promise<{ url: string; mimeType: string; artwork: string } | null> {
  if (Date.now() < providerBackoffUntil.itunes) return null;

  try {
    const query = `${cleanSongTitle(track.title)} ${cleanArtistName(track.artist)}`.trim();
    const res = await axios.get('https://itunes.apple.com/search', {
      params: {
        term: query,
        media: 'music',
        entity: 'song',
        limit: 8,
      },
      timeout: 5500,
      headers: { 'User-Agent': DEFAULT_UA },
    });

    const results: any[] = Array.isArray(res.data?.results) ? res.data.results : [];
    let best: any = null;
    let bestScore = 250; // minimum bar to reject unrelated or cover songs

    for (const item of results) {
      if (!item?.previewUrl || typeof item.previewUrl !== 'string') continue;
      const s = scorePreviewCandidate(
        String(item.trackName || ''),
        String(item.artistName || ''),
        track.title,
        track.artist,
        track.alternateArtists
      );
      if (s > bestScore) {
        bestScore = s;
        best = item;
      }
    }

    if (!best) return null;

    const artwork = typeof best.artworkUrl100 === 'string'
      ? best.artworkUrl100.replace('100x100bb', '600x600bb')
      : track.thumbnail || '';

    return {
      url: best.previewUrl,
      mimeType: 'audio/mp4',
      artwork,
    };
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 429 || status === 403 || (status && status >= 500)) {
      providerBackoffUntil.itunes = Date.now() + 20_000;
    }
    console.warn('[GameAudio] iTunes lookup failed:', err?.message || err);
    return null;
  }
}

async function lookupDeezerPreview(
  track: GameTrackInput
): Promise<{ url: string; mimeType: string; artwork: string } | null> {
  if (Date.now() < providerBackoffUntil.deezer) return null;

  try {
    const cleanTitle = cleanSongTitle(track.title);
    const cleanArtist = cleanArtistName(track.artist);
    const query = `${cleanTitle} ${cleanArtist}`.trim();
    const res = await axios.get('https://api.deezer.com/search', {
      params: { q: query, limit: 8 },
      timeout: 5500,
      headers: { 'User-Agent': DEFAULT_UA },
    });

    const results: any[] = Array.isArray(res.data?.data) ? res.data.data : [];
    let best: any = null;
    let bestScore = 250;

    for (const item of results) {
      if (!item?.preview || typeof item.preview !== 'string') continue;
      const s = scorePreviewCandidate(
        String(item.title || ''),
        String(item.artist?.name || ''),
        track.title,
        track.artist,
        track.alternateArtists
      );
      if (s > bestScore) {
        bestScore = s;
        best = item;
      }
    }

    if (!best) return null;

    const artwork =
      best.album?.cover_big ||
      best.album?.cover_xl ||
      best.album?.cover_medium ||
      track.thumbnail ||
      '';

    return {
      url: best.preview,
      mimeType: 'audio/mpeg',
      artwork,
    };
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 429 || status === 403 || (status && status >= 500)) {
      providerBackoffUntil.deezer = Date.now() + 20_000;
    }
    console.warn('[GameAudio] Deezer lookup failed:', err?.message || err);
    return null;
  }
}

async function lookupYouTubeFallback(
  track: GameTrackInput
): Promise<{
  url: string;
  headers: Record<string, string>;
  mimeType: string;
  clipStartOffsetSec: number;
  artwork: string;
  videoId: string;
} | null> {
  // Only attempt YouTube stream extraction if server can extract or track already has a videoId
  try {
    let vid = isValidVideoId(track.videoId) ? track.videoId : '';
    let thumb = track.thumbnail || '';
    let duration = 0;

    if (!vid) {
      if (!hasDirectStreamAuth()) {
        // Without cookies on cloud hosts, Innertube can still work on residential/dev IPs,
        // so try once only if Tier 1 providers returned nothing.
      }
      const q = `${cleanSongTitle(track.title)} ${cleanArtistName(track.artist)} official audio`;
      const results = await searchYouTubeTracks(q, 1);
      if (results[0]?.videoId) {
        vid = results[0].videoId;
        thumb = thumb || results[0].thumbnail || `https://img.youtube.com/vi/${vid}/hqdefault.jpg`;
        duration = results[0].duration || 0;
      }
    }

    if (!isValidVideoId(vid)) return null;

    const resolved = await resolveAudioStream(vid);
    const totalDur = resolved.duration || duration || 180;
    const hookOffset =
      totalDur > 65
        ? Math.min(Math.max(30, Math.floor(totalDur * 0.28)), Math.max(0, totalDur - 30))
        : 0;

    return {
      url: resolved.url,
      headers: resolved.headers,
      mimeType: resolved.mimeType,
      clipStartOffsetSec: hookOffset,
      artwork: thumb || `https://img.youtube.com/vi/${vid}/hqdefault.jpg`,
      videoId: vid,
    };
  } catch (err: any) {
    console.warn('[GameAudio] YouTube proxy fallback failed:', err?.message || err);
    return null;
  }
}

/**
 * Pre-fetch and verify a 30s studio preview (iTunes/Deezer) into memory so:
 * 1) Broken/expired upstream URLs are detected BEFORE the round starts and fall through cleanly
 * 2) Serving audio to all room listeners has 0ms upstream latency and zero mid-round stalls/502s.
 */
async function downloadVerifiedPreview(
  url: string,
  fallbackMime: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 8000,
      maxContentLength: MAX_SINGLE_PREVIEW_BYTES,
      headers: { 'User-Agent': DEFAULT_UA },
      validateStatus: (status) => status >= 200 && status < 300,
    });

    const rawCt = String(res.headers['content-type'] || fallbackMime).toLowerCase();
    if (rawCt.includes('text/html') || rawCt.includes('application/json')) {
      return null;
    }

    const buf = Buffer.from(res.data);
    if (buf.length < MIN_VALID_AUDIO_BYTES) {
      return null;
    }

    const normalizedCt =
      rawCt.includes('m4a') || rawCt.includes('m4p') || rawCt.includes('octet-stream')
        ? fallbackMime
        : rawCt.split(';')[0].trim() || fallbackMime;

    return { buffer: buf, mimeType: normalizedCt };
  } catch (err: any) {
    console.warn('[GameAudio] Preview download/verify failed:', err?.message || err);
    return null;
  }
}

/**
 * Lightweight 64KB Range probe to verify a YouTube audio stream URL actually delivers bytes.
 */
async function probeStreamUrl(
  url: string,
  headers: Record<string, string>
): Promise<boolean> {
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 6000,
      headers: { ...headers, Range: 'bytes=0-65535' },
      validateStatus: (status) => status >= 200 && status < 300,
    });
    const buf = Buffer.from(res.data);
    return buf.length >= 4096;
  } catch {
    return false;
  }
}

/**
 * Resolve a track into an opaque server-proxied audio token so zero identifying
 * metadata (title, artist, videoId, or upstream URL) ever reaches clients during an active round.
 */
export async function prepareGameTrackAudio(
  roomId: string,
  track: GameTrackInput
): Promise<PreparedGameAudio | null> {
  const token = crypto.randomBytes(16).toString('hex');
  const audioUrl = `/api/game/audio/${token}`;

  // Tier 1A: iTunes official 30s studio hook preview (verified & buffered in RAM)
  const itunes = await lookupItunesPreview(track);
  if (itunes) {
    const verified = await downloadVerifiedPreview(itunes.url, itunes.mimeType);
    if (verified) {
      const keepBuffer = getTotalBufferedBytes() + verified.buffer.length <= MAX_TOTAL_BUFFER_BYTES;
      tokenStore.set(token, {
        roomId,
        sourceUrl: itunes.url,
        headers: { 'User-Agent': DEFAULT_UA },
        mimeType: verified.mimeType,
        buffer: keepBuffer ? verified.buffer : undefined,
        expiresAt: Date.now() + TOKEN_TTL_MS,
      });
      return {
        roundToken: token,
        audioUrl,
        clipStartOffsetSec: 0,
        revealTitle: track.title,
        revealArtist: track.artist,
        revealThumbnail: itunes.artwork || track.thumbnail || '',
        provider: 'itunes',
      };
    }
  }

  // Tier 1B: Deezer official 30s studio hook preview (verified & buffered in RAM)
  const deezer = await lookupDeezerPreview(track);
  if (deezer) {
    const verified = await downloadVerifiedPreview(deezer.url, deezer.mimeType);
    if (verified) {
      const keepBuffer = getTotalBufferedBytes() + verified.buffer.length <= MAX_TOTAL_BUFFER_BYTES;
      tokenStore.set(token, {
        roomId,
        sourceUrl: deezer.url,
        headers: { 'User-Agent': DEFAULT_UA },
        mimeType: verified.mimeType,
        buffer: keepBuffer ? verified.buffer : undefined,
        expiresAt: Date.now() + TOKEN_TTL_MS,
      });
      return {
        roundToken: token,
        audioUrl,
        clipStartOffsetSec: 0,
        revealTitle: track.title,
        revealArtist: track.artist,
        revealThumbnail: deezer.artwork || track.thumbnail || '',
        provider: 'deezer',
      };
    }
  }

  // Tier 2: Existing Sangeetkar YouTube audio stream proxy fallback (for niche YouTube-only playlist uploads)
  const yt = await lookupYouTubeFallback(track);
  if (yt) {
    const ok = await probeStreamUrl(yt.url, yt.headers);
    if (ok) {
      tokenStore.set(token, {
        roomId,
        sourceUrl: yt.url,
        headers: yt.headers,
        mimeType: yt.mimeType,
        videoId: yt.videoId,
        expiresAt: Date.now() + TOKEN_TTL_MS,
      });
      return {
        roundToken: token,
        audioUrl,
        clipStartOffsetSec: yt.clipStartOffsetSec,
        revealTitle: track.title,
        revealArtist: track.artist,
        revealThumbnail: yt.artwork || track.thumbnail || '',
        provider: 'youtube_proxy',
      };
    }
  }

  return null;
}

export function revokeRoomAudioTokens(roomId: string): void {
  for (const [token, entry] of tokenStore.entries()) {
    if (entry.roomId === roomId) {
      tokenStore.delete(token);
    }
  }
}

export function revokeAudioToken(token: string | null | undefined): void {
  if (token) tokenStore.delete(token);
}

/**
 * Serve a pre-verified in-memory audio Buffer with exact RFC 7233 Range support.
 */
function serveBufferedAudio(req: Request, res: Response, buf: Buffer, mimeType: string) {
  const total = buf.length;
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=120');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.removeHeader('Content-Disposition');

  const rangeHeader = req.headers.range;
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const parts = rangeHeader.replace(/^bytes=/, '').split(',')[0].trim().split('-');
    let start = parts[0] ? parseInt(parts[0], 10) : 0;
    let end = parts[1] ? parseInt(parts[1], 10) : total - 1;

    if (Number.isNaN(start)) {
      // suffix-byte-range-spec: bytes=-N
      const suffix = parseInt(parts[1], 10);
      start = Number.isNaN(suffix) ? 0 : Math.max(0, total - suffix);
      end = total - 1;
    }
    if (Number.isNaN(end) || end >= total) {
      end = total - 1;
    }
    if (start < 0 || start >= total || start > end) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }

    const chunk = buf.subarray(start, end + 1);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(chunk.length));
    res.end(chunk);
    return;
  }

  res.status(200);
  res.setHeader('Content-Length', String(total));
  res.end(buf);
}

/**
 * Express handler for GET /api/game/audio/:roundToken
 * Serves verified in-memory previews instantly or proxies upstream streams with full HTTP Range support.
 */
export async function handleGameAudioRequest(req: Request, res: Response) {
  const token = String(req.params.roundToken || '').trim();
  if (!/^[a-f0-9]{32}$/.test(token)) {
    res.status(404).end();
    return;
  }

  const entry = tokenStore.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    tokenStore.delete(token);
    res.status(404).end();
    return;
  }

  if (entry.buffer) {
    serveBufferedAudio(req, res, entry.buffer, entry.mimeType || 'audio/mp4');
    return;
  }

  const proxyStream = async (targetUrl: string, targetHeaders: Record<string, string>) => {
    const proxyHeaders: Record<string, string> = { ...targetHeaders };
    if (req.headers.range) {
      proxyHeaders['Range'] = req.headers.range;
    }

    const audioResponse = await axios.get(targetUrl, {
      headers: proxyHeaders,
      responseType: 'stream',
      timeout: 15000,
      validateStatus: (status) => status >= 200 && status < 300,
    });

    res.status(audioResponse.status);
    const rawCt = String(audioResponse.headers['content-type'] || entry.mimeType || 'audio/mp4').toLowerCase();
    const normalizedCt =
      rawCt.includes('m4a') || rawCt.includes('m4p') || rawCt.includes('octet-stream')
        ? entry.mimeType || 'audio/mp4'
        : rawCt;
    res.setHeader('Content-Type', normalizedCt);
    if (audioResponse.headers['content-length']) {
      res.setHeader('Content-Length', audioResponse.headers['content-length'] as string);
    }
    if (audioResponse.headers['content-range']) {
      res.setHeader('Content-Range', audioResponse.headers['content-range'] as string);
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.setHeader('Access-Control-Allow-Origin', '*');
    // Explicitly strip any identifying filenames or upstream headers
    res.removeHeader('Content-Disposition');

    const stream = audioResponse.data;
    stream.pipe(res);

    const cleanup = () => {
      if (!stream.destroyed) stream.destroy();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    stream.on('error', () => {
      cleanup();
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
  };

  try {
    await proxyStream(entry.sourceUrl, entry.headers);
  } catch (err: any) {
    // If a YouTube stream URL expired mid-round, refresh once seamlessly
    if (entry.videoId && !res.headersSent) {
      try {
        const refreshed = await resolveAudioStream(entry.videoId);
        entry.sourceUrl = refreshed.url;
        entry.headers = refreshed.headers;
        entry.mimeType = refreshed.mimeType;
        await proxyStream(entry.sourceUrl, entry.headers);
        return;
      } catch {
        // fall through to 502
      }
    }
    console.warn(`[GameAudio] Proxy stream failed for token ${token.slice(0, 8)}:`, err?.message || err);
    if (!res.headersSent) {
      res.status(502).end();
    }
  }
}
