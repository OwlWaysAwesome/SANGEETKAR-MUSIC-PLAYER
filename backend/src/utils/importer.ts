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

export async function resolveTrackJIT(query: string, trackObj: any): Promise<any> {
  try {
    const r = await ytSearch(query);
    if (r.videos && r.videos.length > 0) {
      const v = r.videos[0];
      trackObj.videoId = v.videoId;
      trackObj.thumbnail = trackObj.thumbnail || v.thumbnail || `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`;
      if (typeof v.seconds === 'number') trackObj.duration = v.seconds;
      if (v.timestamp) trackObj.durationText = v.timestamp;
    }
  } catch (e) {
    console.error('[Importer] Failed JIT resolve:', query, e);
  }
  return trackObj;
}

export async function parseSpotify(url: string): Promise<ParsedPlaylist> {
  const preview = await getPreview(url);
  const playlistTitle = preview.title || 'Spotify Playlist';
  const playlistImage = preview.image || '';

  const tracksInfo = await getTracks(url);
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
  const res = await axios.get(url, { timeout: 12000 });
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
  if (urlObj.hostname === 'youtu.be') {
    const id = urlObj.pathname.replace(/^\//, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  const v = urlObj.searchParams.get('v');
  if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

  const match = urlObj.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export async function parseYouTube(rawUrl: string): Promise<ParsedPlaylist> {
  const url = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
  const urlObj = new URL(url);
  const listId = urlObj.searchParams.get('list');
  const singleVideoId = extractYouTubeVideoId(urlObj);

  // Support pasting a single YouTube / YouTube Music song link!
  if (!listId && singleVideoId) {
    const info = await ytSearch({ videoId: singleVideoId });
    return {
      title: info.title || 'YouTube Track',
      tracks: [
        {
          videoId: singleVideoId,
          title: info.title || 'Unknown Title',
          author: info.author?.name || 'YouTube',
          thumbnail: info.thumbnail || `https://img.youtube.com/vi/${singleVideoId}/hqdefault.jpg`,
          duration: typeof info.seconds === 'number' ? info.seconds : undefined,
          durationText: info.timestamp,
        },
      ],
    };
  }

  if (!listId) {
    throw new Error('Invalid YouTube URL — provide a video or playlist link');
  }

  const yt = await Innertube.create();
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
          thumbnail: item.thumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.id}/hqdefault.jpg`,
          duration: typeof item.duration?.seconds === 'number' ? item.duration.seconds : undefined,
          durationText: item.duration?.text,
        });
      }
    } catch (err) {
      console.error('[Importer] Skipping playlist item due to parse error:', err);
    }
  }

  return {
    title: playlistTitle,
    tracks: resolved,
  };
}

export async function parseAnyUrl(url: string): Promise<ParsedPlaylist> {
  const normalized = url.trim();
  if (normalized.includes('spotify.com')) {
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
