import axios from 'axios';
import * as cheerio from 'cheerio';
import ytSearch from 'yt-search';
import { Innertube } from 'youtubei.js';

const fetch = require('isomorphic-unfetch');
const { getTracks, getPreview } = require('spotify-url-info')(fetch);

export interface TrackMetadata {
  title: string;
  artist: string;
}

export interface ResolvedTrack {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  duration?: number;
  durationText?: string;
}

export interface ParsedPlaylist {
  title: string;
  tracks: ResolvedTrack[];
}

const MAX_TRACKS = 100;

/**
 * Lightweight Innertube client without JS player download (~170ms cold init).
 * Used for fast search, video metadata, and playlist imports.
 */
let fastInnertubePromise: Promise<Innertube> | null = null;

export async function getFastInnertube(): Promise<Innertube> {
  if (!fastInnertubePromise) {
    fastInnertubePromise = Innertube.create({ retrieve_player: false }).catch((err) => {
      fastInnertubePromise = null;
      throw err;
    });
  }
  return fastInnertubePromise;
}

function formatDurationSeconds(seconds?: number): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Multi-tier YouTube search:
 * Primary: Fast Innertube JSON API (~350-500ms, low CPU on free tier)
 * Fallback: yt-search HTML scraper
 */
export async function searchYouTubeTracks(query: string, limit = 8): Promise<ResolvedTrack[]> {
  // Tier 1: Fast Innertube API
  try {
    const yt = await getFastInnertube();
    const s = await yt.search(query, { type: 'video' });
    const items: any[] = Array.isArray((s as any).videos) ? (s as any).videos : [];
    const mapped = items
      .filter((v) => Boolean(v?.id))
      .slice(0, limit)
      .map((v) => {
        const durationSec =
          typeof v.duration?.seconds === 'number' ? v.duration.seconds : undefined;
        return {
          videoId: String(v.id),
          title: v.title?.toString?.() || v.title?.text || 'Untitled Track',
          author: v.author?.name || 'YouTube',
          thumbnail:
            v.best_thumbnail?.url ||
            v.thumbnails?.[0]?.url ||
            `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`,
          duration: durationSec,
          durationText: v.duration?.text || formatDurationSeconds(durationSec),
        };
      });

    if (mapped.length > 0) {
      return mapped;
    }
  } catch (err: any) {
    console.warn('[Search] Fast Innertube failed, falling back to yt-search:', err?.message || err);
  }

  // Tier 2: yt-search fallback
  const r = await ytSearch(query);
  return (r?.videos || []).slice(0, limit).map((v) => ({
    videoId: v.videoId,
    title: v.title,
    author: v.author?.name || 'YouTube',
    thumbnail: v.thumbnail || `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
    duration: typeof v.seconds === 'number' ? v.seconds : undefined,
    durationText: v.timestamp || formatDurationSeconds(v.seconds),
  }));
}

export async function resolveTrackJIT(query: string, trackObj: any): Promise<any> {
  try {
    const results = await searchYouTubeTracks(query, 1);
    if (results.length > 0) {
      const v = results[0];
      trackObj.videoId = v.videoId;
      trackObj.thumbnail =
        trackObj.thumbnail || v.thumbnail || `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`;
      if (typeof v.duration === 'number') trackObj.duration = v.duration;
      if (v.durationText) trackObj.durationText = v.durationText;
    }
  } catch (e) {
    console.error('[Importer] Failed JIT resolve:', query, e);
  }
  return trackObj;
}

async function resolveShortRedirect(url: string): Promise<string> {
  try {
    const res = await axios.get(url, {
      maxRedirects: 5,
      timeout: 6000,
      validateStatus: (s) => s >= 200 && s < 400,
    });
    const finalUrl = (res.request as any)?.res?.responseUrl;
    return typeof finalUrl === 'string' && finalUrl.startsWith('http') ? finalUrl : url;
  } catch {
    return url;
  }
}

export async function parseSpotify(rawUrl: string): Promise<ParsedPlaylist> {
  const url =
    rawUrl.includes('spotify.link') || rawUrl.includes('spoti.fi')
      ? await resolveShortRedirect(rawUrl)
      : rawUrl;

  const [preview, tracksInfo] = await Promise.all([getPreview(url), getTracks(url)]);
  const playlistTitle = preview.title || 'Spotify Playlist';
  const playlistImage = preview.image || '';

  const limit = Math.min(tracksInfo.length, MAX_TRACKS);
  const resolved: ResolvedTrack[] = [];
  for (let i = 0; i < limit; i++) {
    const t = tracksInfo[i];
    resolved.push({
      videoId: '',
      title: t.name,
      author: t.artists ? t.artists.map((a: any) => a.name).join(', ') : t.artist || '',
      thumbnail:
        t.album?.images?.[0]?.url ||
        t.coverArt?.sources?.[0]?.url ||
        playlistImage ||
        '',
    });
  }

  return {
    title: playlistTitle,
    tracks: resolved,
  };
}

export async function parseAppleMusic(url: string): Promise<ParsedPlaylist> {
  const res = await axios.get(url, {
    timeout: 10000,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
  });
  const $ = cheerio.load(res.data);
  let playlistTitle = $('title').text() || 'Apple Music Playlist';
  playlistTitle = playlistTitle.replace(/[-–]\s*Apple Music/i, '').trim();

  let tracks: TrackMetadata[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const json = JSON.parse($(el).html() || '{}');
      if (json.track && Array.isArray(json.track)) {
        tracks = json.track.map((t: any) => ({
          title: t.name,
          artist: t.byArtist
            ? Array.isArray(t.byArtist)
              ? t.byArtist.map((a: any) => a.name).join(', ')
              : t.byArtist.name || ''
            : '',
        }));
      }
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  });

  if (tracks.length === 0) {
    $('.songs-list-row').each((_, el) => {
      const name = $(el).find('.songs-list-row__song-name').text().trim();
      const artist = $(el).find('.songs-list-row__by-line').text().trim();
      if (name) tracks.push({ title: name, artist });
    });
  }

  const limit = Math.min(tracks.length, MAX_TRACKS);
  const resolved: ResolvedTrack[] = [];
  for (let i = 0; i < limit; i++) {
    resolved.push({
      videoId: '',
      title: tracks[i].title,
      author: tracks[i].artist,
      thumbnail: '',
    });
  }

  return {
    title: playlistTitle,
    tracks: resolved,
  };
}

function extractYouTubeVideoId(urlObj: URL): string | null {
  if (urlObj.hostname === 'youtu.be' || urlObj.hostname === 'www.youtu.be') {
    const id = urlObj.pathname.replace(/^\//, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  const v = urlObj.searchParams.get('v');
  if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

  const match = urlObj.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

/**
 * Fast single YouTube video metadata resolver:
 * Tier 1: YouTube oEmbed (~30-120ms, zero HTML scraping!)
 * Tier 2: Fast Innertube getBasicInfo
 * Tier 3: yt-search fallback
 */
async function resolveSingleYouTubeVideo(videoId: string): Promise<ParsedPlaylist> {
  // Tier 1: YouTube oEmbed (sub-150ms!)
  try {
    const oembed = await axios.get(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { timeout: 4500 }
    );
    if (oembed.data?.title) {
      const title = String(oembed.data.title);
      const author = String(oembed.data.author_name || 'YouTube');
      return {
        title,
        tracks: [
          {
            videoId,
            title,
            author,
            thumbnail:
              oembed.data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          },
        ],
      };
    }
  } catch (err: any) {
    console.warn('[Importer] oEmbed lookup failed, trying Innertube:', err?.message || err);
  }

  // Tier 2: Fast Innertube getBasicInfo
  try {
    const yt = await getFastInnertube();
    const info = await yt.getBasicInfo(videoId);
    const basic = info.basic_info;
    if (basic?.title) {
      const duration = typeof basic.duration === 'number' ? basic.duration : undefined;
      return {
        title: basic.title,
        tracks: [
          {
            videoId,
            title: basic.title,
            author: basic.author || 'YouTube',
            thumbnail:
              basic.thumbnail?.[0]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            duration,
            durationText: formatDurationSeconds(duration),
          },
        ],
      };
    }
  } catch (err: any) {
    console.warn('[Importer] Innertube video lookup failed, trying yt-search:', err?.message || err);
  }

  // Tier 3: yt-search fallback
  const info = await ytSearch({ videoId });
  return {
    title: info.title || 'YouTube Track',
    tracks: [
      {
        videoId,
        title: info.title || 'Unknown Title',
        author: info.author?.name || 'YouTube',
        thumbnail: info.thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        duration: typeof info.seconds === 'number' ? info.seconds : undefined,
        durationText: info.timestamp || formatDurationSeconds(info.seconds),
      },
    ],
  };
}

export async function parseYouTube(rawUrl: string): Promise<ParsedPlaylist> {
  const url = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
  const urlObj = new URL(url);
  const listId = urlObj.searchParams.get('list');
  const singleVideoId = extractYouTubeVideoId(urlObj);

  // Single YouTube / YouTube Music song link (or radio mix RD* where user pasted a track URL)
  if ((!listId || (listId.startsWith('RD') && singleVideoId)) && singleVideoId) {
    return resolveSingleYouTubeVideo(singleVideoId);
  }

  if (!listId) {
    throw new Error('Invalid YouTube URL — provide a video or playlist link');
  }

  try {
    const yt = await getFastInnertube();
    const isMusic = urlObj.hostname === 'music.youtube.com';
    let playlist;
    try {
      playlist = isMusic ? await yt.music.getPlaylist(listId) : await yt.getPlaylist(listId);
    } catch (e) {
      console.warn('[Importer] Falling back to standard yt.getPlaylist', e);
      playlist = await yt.getPlaylist(listId);
    }

    const p = playlist as any;
    const playlistTitle = p.info?.title || p.header?.title?.text || p.title || 'YouTube Playlist';
    const limit = Math.min(p.items?.length || 0, MAX_TRACKS);
    const resolved: ResolvedTrack[] = [];

    for (let i = 0; i < limit; i++) {
      try {
        const item = p.items[i] as any;
        if (item?.id) {
          const title = item.title?.text || item.title || item.name || 'Unknown Title';
          const author =
            item.author?.name ||
            item.author ||
            item.authors?.[0]?.name ||
            item.artists?.[0]?.name ||
            'Unknown Artist';

          resolved.push({
            videoId: item.id,
            title: typeof title === 'string' ? title : String(title),
            author: typeof author === 'string' ? author : String(author),
            thumbnail:
              item.thumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
            duration: typeof item.duration?.seconds === 'number' ? item.duration.seconds : undefined,
            durationText: item.duration?.text,
          });
        }
      } catch (err) {
        console.error('[Importer] Skipping playlist item due to parse error:', err);
      }
    }

    if (resolved.length === 0 && singleVideoId) {
      return resolveSingleYouTubeVideo(singleVideoId);
    }

    return {
      title: playlistTitle,
      tracks: resolved,
    };
  } catch (playlistErr) {
    if (singleVideoId) {
      console.warn('[Importer] Playlist fetch failed, falling back to single video:', singleVideoId);
      return resolveSingleYouTubeVideo(singleVideoId);
    }
    throw playlistErr;
  }
}

export async function parseAnyUrl(url: string): Promise<ParsedPlaylist> {
  const normalized = url.trim();
  if (
    normalized.includes('spotify.com') ||
    normalized.includes('spotify.link') ||
    normalized.includes('spoti.fi')
  ) {
    return parseSpotify(normalized);
  }
  if (normalized.includes('music.apple.com') || normalized.includes('apple.com')) {
    return parseAppleMusic(normalized);
  }
  if (normalized.includes('youtube.com') || normalized.includes('youtu.be')) {
    return parseYouTube(normalized);
  }
  throw new Error('Unsupported platform — paste a YouTube, Spotify, or Apple Music link.');
}
