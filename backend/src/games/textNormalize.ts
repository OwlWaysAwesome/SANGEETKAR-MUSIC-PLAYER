/**
 * Shared text normalization, metadata sanitization, and bounded Levenshtein fuzzy matching
 * for Guess the Song and Globle alias matching.
 */

const NOISE_PAREN_RE =
  /\s*[\(\[]([^)\]]*(?:feat\.?|ft\.?|featuring|with\s+|remaster(?:ed)?|official|video|audio|lyric|lyrics|visualizer|hd|hq|4k|8k|live|acoustic|radio\s*edit|single\s*version|album\s*version|deluxe|explicit|clean|bonus\s*track|slowed|reverb|sped\s*up|music\s*video|mv|full\s*song|from\s+["']?[^)\]]+)[^)\]]*)[\)\]]/gi;

const TRAILING_FEAT_RE = /\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i;
const TRAILING_PIPE_RE = /\s*\|.*$/;
const TRAILING_DASH_NOISE_RE =
  /\s*[-–—]\s*(?:remaster(?:ed)?(?:\s*\d{4})?|radio\s*edit|single\s*version|album\s*version|official\s*(?:music\s*)?(?:video|audio|lyric\s*video)|live(?:\s+at\s+.*)?|acoustic|deluxe|mono|stereo|from\s+.*|original\s+motion\s+picture.*)$/i;

const GENERIC_UPLOADER_RE =
  /(t-series|sony\s*music|zeemusic|zee\s*music|vevo|topic|records|official|music\s*india|tips\s*official|yrf|saregama|colors|lyrical|audio|channel|worldwide|eros\s*now|shemaroo|speed\s*records|desi\s*music\s*factory)/i;

/**
 * Strip diacritics, normalize unicode apostrophes/punctuation, collapse whitespace, lowercase.
 */
export function normalizeText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strip remaster, live, official video, lyrics, and featured artist tags from a song title.
 */
export function cleanSongTitle(rawTitle: string): string {
  let cleaned = String(rawTitle || '').trim();
  // Multiple passes in case of chained parentheticals: "Song (feat. X) (Remastered 2011)"
  for (let i = 0; i < 3; i++) {
    const next = cleaned
      .replace(NOISE_PAREN_RE, '')
      .replace(TRAILING_PIPE_RE, '')
      .replace(TRAILING_FEAT_RE, '')
      .replace(TRAILING_DASH_NOISE_RE, '')
      .trim();
    if (next === cleaned) break;
    cleaned = next;
  }
  // Also strip remaining trailing empty parens or stray emojis
  cleaned = cleaned
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s*\(\s*\)\s*/g, ' ')
    .replace(/\s*\[\s*\]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || String(rawTitle || '').trim();
}

/**
 * Clean uploader/artist label into primary artist string.
 */
export function cleanArtistName(rawArtist: string): string {
  return String(rawArtist || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Extract clean { title, artist } from raw YouTube/Spotify/Apple playlist metadata.
 */
export function extractCleanTrackMeta(
  rawTitle: string,
  rawArtist: string
): { title: string; artist: string } {
  const cleanedRawTitle = cleanSongTitle(rawTitle);
  const cleanedRawArtist = cleanArtistName(rawArtist);
  const artistUsable =
    Boolean(cleanedRawArtist) && !GENERIC_UPLOADER_RE.test(cleanedRawArtist);

  // If title is in "Artist - Song Title" format (common in YouTube playlists)
  const dashMatch = cleanedRawTitle.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = cleanSongTitle(dashMatch[2].trim());
    if (!artistUsable || normalizeText(left) === normalizeText(cleanedRawArtist)) {
      return { title: right, artist: left };
    }
    // Check if right matches the provided artist (swapped "Title - Artist")
    if (normalizeText(right) === normalizeText(cleanedRawArtist)) {
      return { title: cleanSongTitle(left), artist: cleanedRawArtist };
    }
    return { title: right, artist: left };
  }

  return {
    title: cleanedRawTitle,
    artist: artistUsable ? cleanedRawArtist : cleanedRawArtist || 'Unknown Artist',
  };
}

/**
 * Canonical deduplication key: normalized(primaryArtist)::normalized(baseTitle)
 * Ensures different YouTube/Spotify uploads or remasters of the same song never repeat.
 */
export function buildSongDedupKey(artist: string, title: string): string {
  const baseTitle = normalizeText(cleanSongTitle(title));
  const primaryArtist = normalizeText(
    cleanArtistName(artist).split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0] || artist
  );
  return `${primaryArtist}::${baseTitle}`;
}

/**
 * Classic Levenshtein edit distance with early exit when exceeding maxDist.
 */
export function levenshteinDistance(a: string, b: string, maxDist = 3): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[lb];
}

function allowedTypos(len: number): number {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

/**
 * Fuzzy string comparison supporting typo tolerance up to 2 chars for longer strings
 * and token-by-token tolerance for multi-word titles/artists.
 */
export function fuzzyMatchesPhrase(guessNorm: string, targetNorm: string): boolean {
  if (!guessNorm || !targetNorm) return false;
  if (guessNorm === targetNorm) return true;

  // Strip leading "the " for comparison convenience (e.g. "Weeknd" vs "The Weeknd")
  const gNoThe = guessNorm.replace(/^the\s+/, '');
  const tNoThe = targetNorm.replace(/^the\s+/, '');
  if (gNoThe && tNoThe && gNoThe === tNoThe) return true;

  // Direct phrase Levenshtein check
  const maxD = allowedTypos(tNoThe.length);
  if (levenshteinDistance(gNoThe, tNoThe, maxD) <= maxD) return true;

  // Also check without spaces (handles "star boy" vs "starboy", "postmalone" vs "post malone")
  const gCompact = gNoThe.replace(/\s+/g, '');
  const tCompact = tNoThe.replace(/\s+/g, '');
  const compactMax = allowedTypos(tCompact.length);
  if (tCompact.length >= 4 && levenshteinDistance(gCompact, tCompact, compactMax) <= compactMax) {
    return true;
  }

  // Word-level matching when lengths match (each word allows up to its own typo budget)
  const gWords = gNoThe.split(' ').filter(Boolean);
  const tWords = tNoThe.split(' ').filter(Boolean);
  if (gWords.length === tWords.length && tWords.length > 1) {
    let totalEdits = 0;
    let allOk = true;
    for (let i = 0; i < tWords.length; i++) {
      const wMax = allowedTypos(tWords[i].length);
      const d = levenshteinDistance(gWords[i], tWords[i], wMax);
      if (d > wMax) {
        allOk = false;
        break;
      }
      totalEdits += d;
    }
    if (allOk && totalEdits <= Math.min(3, tWords.length)) return true;
  }

  return false;
}

/**
 * Checks whether a longer guess string contains a target phrase as a contiguous window of words
 * (e.g., player typed "The Weeknd Blinding Lights" in a single guess).
 */
function containsFuzzyPhrase(guessNorm: string, targetNorm: string): boolean {
  if (!guessNorm || !targetNorm) return false;
  if (fuzzyMatchesPhrase(guessNorm, targetNorm)) return true;

  const tNoThe = targetNorm.replace(/^the\s+/, '');
  const gWords = guessNorm.split(' ').filter(Boolean);
  const tWords = tNoThe.split(' ').filter(Boolean);
  if (tWords.length === 0 || gWords.length < tWords.length) return false;

  // Avoid trivial 1-2 char accidental substring matches inside unrelated guesses
  if (tNoThe.length < 3) {
    return gWords.includes(tNoThe);
  }

  // Slide a window of length tWords.length (and ±1 to cover split/merged words)
  const minW = Math.max(1, tWords.length - 1);
  const maxW = Math.min(gWords.length, tWords.length + 1);
  for (let wLen = minW; wLen <= maxW; wLen++) {
    for (let start = 0; start <= gWords.length - wLen; start++) {
      const slice = gWords.slice(start, start + wLen).join(' ');
      if (fuzzyMatchesPhrase(slice, tNoThe)) {
        return true;
      }
    }
  }

  return false;
}

export interface SongMatchTarget {
  title: string;
  artist: string;
  alternateTitles?: string[];
  alternateArtists?: string[];
}

/**
 * Evaluates a player's submitted guess against the hidden track's artist(s) and base title.
 */
export function evaluateSongGuess(
  rawGuess: string,
  target: SongMatchTarget
): { matchedArtist: boolean; matchedTitle: boolean } {
  const guessNorm = normalizeText(cleanSongTitle(rawGuess));
  if (!guessNorm || guessNorm.length < 2) {
    return { matchedArtist: false, matchedTitle: false };
  }

  // Candidate titles (cleaned base title + parenthetical stripped + alternates)
  const baseTitle = cleanSongTitle(target.title);
  const noParenTitle = baseTitle.replace(/\s*[\(\[][^)\]]*[\)\]]/g, '').trim();
  const titleCandidates = Array.from(
    new Set(
      [baseTitle, noParenTitle, ...(target.alternateTitles || [])]
        .map((t) => normalizeText(t))
        .filter((t) => t.length >= 2)
    )
  );

  // Candidate artists (full artist string + individual artists split on comma/&/feat/x + alternates)
  const cleanedArtist = cleanArtistName(target.artist);
  const splitArtists = cleanedArtist
    .split(/,|&|\band\b|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bx\b/i)
    .map((a) => a.trim())
    .filter(Boolean);
  const artistCandidates = Array.from(
    new Set(
      [cleanedArtist, ...splitArtists, ...(target.alternateArtists || [])]
        .map((a) => normalizeText(a))
        .filter((a) => a.length >= 2)
    )
  );

  const matchedTitle = titleCandidates.some((t) => containsFuzzyPhrase(guessNorm, t));
  const matchedArtist = artistCandidates.some((a) => containsFuzzyPhrase(guessNorm, a));

  return { matchedArtist, matchedTitle };
}
