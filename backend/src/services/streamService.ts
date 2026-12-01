import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import vm from 'vm';
import axios from 'axios';
import { Innertube, Platform } from 'youtubei.js';
import type { Request, Response } from 'express';

const execFileAsync = promisify(execFile);

// Register JS evaluator required by youtubei.js v17+ for deciphering stream URLs
Platform.shim.eval = async (data: { output: string }) => {
  return vm.runInNewContext(`(() => {\n${data.output}\n})()`);
};

export interface ResolvedAudio {
  url: string;
  headers: Record<string, string>;
  mimeType: string;
  duration?: number;
  expiresAt: number;
  source: 'yt-dlp' | 'innertube' | 'piped';
}

const CACHE_TTL_MS = 45 * 60 * 1000; // 45 min (YouTube URLs live ~6h)
const MAX_CACHE_ENTRIES = 80;
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Bounded LRU-like Map (Map preserves insertion order)
const audioCache = new Map<string, ResolvedAudio>();
// Single-flight deduplication so concurrent listeners share ONE extraction
const inFlight = new Map<string, Promise<ResolvedAudio>>();

let innertubePromise: Promise<Innertube> | null = null;
let cookiesFilePath: string | null = null;

/**
 * Decode optional YT_COOKIES_B64 env var once into a temp file for cloud hosting
 * without requiring a local Chrome installation.
 */
function getCookiesFile(): string | null {
  if (cookiesFilePath && fs.existsSync(cookiesFilePath)) {
    return cookiesFilePath;
  }

  if (process.env.YT_COOKIES_PATH && fs.existsSync(process.env.YT_COOKIES_PATH)) {
    cookiesFilePath = process.env.YT_COOKIES_PATH;
    return cookiesFilePath;
  }

  const b64 = process.env.YT_COOKIES_B64;
  if (b64) {
    try {
      const target = path.join(os.tmpdir(), 'sangeetkar-yt-cookies.txt');
      fs.writeFileSync(target, Buffer.from(b64, 'base64').toString('utf-8'), { mode: 0o600 });
      cookiesFilePath = target;
      console.log('[Stream] Loaded YouTube cookies from YT_COOKIES_B64');
      return cookiesFilePath;
    } catch (err) {
      console.error('[Stream] Failed to decode YT_COOKIES_B64:', err);
    }
  }

  return null;
}

/**
 * True when server-side YouTube proxy streaming has cookies or an explicit override.
 * Without cookies, free cloud datacenter IPs (Render/AWS/GCP) are bot-blocked by YouTube,
 * so the frontend uses the instant browser-side YouTube audio engine instead.
 */
export function hasDirectStreamAuth(): boolean {
  return Boolean(
    process.env.FORCE_DIRECT_STREAM === 'true' ||
      process.env.YT_COOKIES_B64 ||
      process.env.YT_COOKIES_PATH ||
      process.env.YT_COOKIES_BROWSER ||
      process.env.PIPED_API_INSTANCES
  );
}

async function getInnertube(): Promise<Innertube> {
  if (!innertubePromise) {
    innertubePromise = Innertube.create().catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

function setCached(videoId: string, entry: ResolvedAudio) {
  if (audioCache.has(videoId)) {
    audioCache.delete(videoId);
  } else if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(videoId, entry);
}

export function getCachedAudio(videoId: string): ResolvedAudio | null {
  const entry = audioCache.get(videoId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    audioCache.delete(videoId);
    return null;
  }
  audioCache.delete(videoId);
  audioCache.set(videoId, entry);
  return entry;
}

export function invalidateAudioCache(videoId: string) {
  audioCache.delete(videoId);
}

/**
 * Strategy 1: Non-blocking async yt-dlp via execFile with Node JS runtime.
 */
async function extractViaYtDlp(videoId: string): Promise<ResolvedAudio> {
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const baseArgs = [
    '--js-runtimes',
    'node',
    '-f',
    'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best',
    '-j',
    '--no-playlist',
    '--no-warnings',
    '--no-check-certificates',
  ];

  const cookieFile = getCookiesFile();
  if (cookieFile) {
    baseArgs.push('--cookies', cookieFile);
  } else if (process.env.YT_COOKIES_BROWSER) {
    baseArgs.push('--cookies-from-browser', process.env.YT_COOKIES_BROWSER);
  }

  baseArgs.push(ytUrl);

  const { stdout } = await execFileAsync('yt-dlp', baseArgs, {
    timeout: 10000,
    maxBuffer: 10 * 1024 * 1024,
  });

  const data = JSON.parse(stdout.trim());
  if (!data?.url) {
    throw new Error('yt-dlp returned no audio URL');
  }

  const mimeType =
    data.ext === 'm4a'
      ? 'audio/mp4'
      : data.ext === 'webm' || data.ext === 'opus'
      ? 'audio/webm'
      : 'audio/mpeg';

  return {
    url: data.url,
    headers: data.http_headers || { 'User-Agent': DEFAULT_USER_AGENT },
    mimeType,
    duration: typeof data.duration === 'number' ? data.duration : undefined,
    expiresAt: Date.now() + CACHE_TTL_MS,
    source: 'yt-dlp',
  };
}

/**
 * Strategy 2: Pure JS youtubei.js (Innertube) fallback.
 */
async function extractViaInnertube(videoId: string): Promise<ResolvedAudio> {
  const yt = await getInnertube();
  const info = await yt.getBasicInfo(videoId, { client: 'TV_SIMPLY' as any });
  const format = info.chooseFormat({ type: 'audio', quality: 'best' });
  const url = format ? await format.decipher(yt.session.player) : null;
  if (!url) {
    throw new Error('Innertube returned no decipherable audio format');
  }

  return {
    url,
    headers: { 'User-Agent': DEFAULT_USER_AGENT },
    mimeType: format.mime_type?.split(';')[0] || 'audio/mp4',
    duration: info.basic_info?.duration,
    expiresAt: Date.now() + CACHE_TTL_MS,
    source: 'innertube',
  };
}

/**
 * Strategy 3: Custom Piped API instances (only when explicitly configured via PIPED_API_INSTANCES).
 */
async function extractViaPiped(videoId: string): Promise<ResolvedAudio> {
  const configured = process.env.PIPED_API_INSTANCES
    ? process.env.PIPED_API_INSTANCES.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  if (configured.length === 0) {
    throw new Error('No PIPED_API_INSTANCES configured');
  }

  let lastError: unknown = new Error('No Piped instances available');

  for (const base of configured) {
    try {
      const res = await axios.get(`${base.replace(/\/$/, '')}/streams/${videoId}`, {
        timeout: 4500,
        headers: { 'User-Agent': DEFAULT_USER_AGENT },
      });
      const streams: any[] = res.data?.audioStreams || [];
      if (streams.length === 0) continue;

      const sorted = [...streams].sort((a, b) => {
        const aM4a = String(a.mimeType || '').includes('mp4') ? 1 : 0;
        const bM4a = String(b.mimeType || '').includes('mp4') ? 1 : 0;
        if (aM4a !== bM4a) return bM4a - aM4a;
        return (b.bitrate || 0) - (a.bitrate || 0);
      });

      const best = sorted[0];
      if (!best?.url) continue;

      return {
        url: best.url,
        headers: { 'User-Agent': DEFAULT_USER_AGENT },
        mimeType: best.mimeType?.split(';')[0] || 'audio/mp4',
        duration: typeof res.data?.duration === 'number' ? res.data.duration : undefined,
        expiresAt: Date.now() + CACHE_TTL_MS,
        source: 'piped',
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
}

/**
 * Resolve audio stream URL with single-flight deduplication and fast-fail fallback.
 */
export async function resolveAudioStream(videoId: string): Promise<ResolvedAudio> {
  if (!VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid videoId');
  }

  const cached = getCachedAudio(videoId);
  if (cached) return cached;

  const existing = inFlight.get(videoId);
  if (existing) return existing;

  const promise = (async (): Promise<ResolvedAudio> => {
    const errors: string[] = [];

    // 1. yt-dlp
    try {
      const resolved = await extractViaYtDlp(videoId);
      setCached(videoId, resolved);
      console.log(`[Stream] Resolved ${videoId} via yt-dlp`);
      return resolved;
    } catch (err: any) {
      errors.push(`yt-dlp: ${err?.message || err}`);
    }

    // 2. Innertube
    try {
      const resolved = await extractViaInnertube(videoId);
      setCached(videoId, resolved);
      console.log(`[Stream] Resolved ${videoId} via innertube`);
      return resolved;
    } catch (err: any) {
      errors.push(`innertube: ${err?.message || err}`);
    }

    // 3. Configured Piped API
    if (process.env.PIPED_API_INSTANCES) {
      try {
        const resolved = await extractViaPiped(videoId);
        setCached(videoId, resolved);
        console.log(`[Stream] Resolved ${videoId} via piped`);
        return resolved;
      } catch (err: any) {
        errors.push(`piped: ${err?.message || err}`);
      }
    }

    throw new Error(`All audio extractors failed for ${videoId} (${errors.join(' | ')})`);
  })();

  inFlight.set(videoId, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(videoId);
  }
}

/**
 * Fire-and-forget pre-warming of the next track ONLY when authenticated direct streaming is enabled.
 * Prevents background yt-dlp spawns from starving CPU on unauthenticated free cloud hosts.
 */
export function prewarmVideo(videoId: string | null | undefined) {
  if (!hasDirectStreamAuth()) return;
  if (!videoId || !VIDEO_ID_REGEX.test(videoId)) return;
  if (getCachedAudio(videoId) || inFlight.has(videoId)) return;

  resolveAudioStream(videoId).catch((err) => {
    console.warn(`[Stream] Prewarm failed for ${videoId}:`, err?.message || err);
  });
}

/**
 * Express handler for GET /api/stream/:videoId with full HTTP Range seeking & auto-retry.
 */
export async function handleStreamRequest(req: Request, res: Response) {
  const videoId = String(req.params.videoId || '');
  if (!VIDEO_ID_REGEX.test(videoId)) {
    res.status(400).json({ error: 'Invalid video ID' });
    return;
  }

  const attemptProxy = async (isRetry: boolean): Promise<void> => {
    const resolved = await resolveAudioStream(videoId);
    const proxyHeaders: Record<string, string> = { ...resolved.headers };

    if (req.headers.range) {
      proxyHeaders['Range'] = req.headers.range;
    }

    try {
      const audioResponse = await axios.get(resolved.url, {
        headers: proxyHeaders,
        responseType: 'stream',
        timeout: 20000,
        validateStatus: (status) => status >= 200 && status < 300,
      });

      res.status(audioResponse.status);
      res.setHeader(
        'Content-Type',
        (audioResponse.headers['content-type'] as string) || resolved.mimeType
      );
      if (audioResponse.headers['content-length']) {
        res.setHeader('Content-Length', audioResponse.headers['content-length'] as string);
      }
      if (audioResponse.headers['content-range']) {
        res.setHeader('Content-Range', audioResponse.headers['content-range'] as string);
      }
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Access-Control-Allow-Origin', '*');

      const stream = audioResponse.data;
      stream.pipe(res);

      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      stream.on('error', (streamErr: Error) => {
        console.warn(`[Stream] Pipe error for ${videoId}:`, streamErr.message);
        cleanup();
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
    } catch (err: any) {
      const status = err?.response?.status;
      if (!isRetry && (status === 403 || status === 404 || status === 410)) {
        // Cached URL expired — invalidate and re-extract once
        invalidateAudioCache(videoId);
        return attemptProxy(true);
      }
      throw err;
    }
  };

  try {
    await attemptProxy(false);
  } catch (err: any) {
    console.error(`[Stream] Failed for ${videoId}:`, err?.message || err);
    invalidateAudioCache(videoId);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to stream audio track' });
    }
  }
}

export function isValidVideoId(videoId: unknown): videoId is string {
  return typeof videoId === 'string' && VIDEO_ID_REGEX.test(videoId);
}
