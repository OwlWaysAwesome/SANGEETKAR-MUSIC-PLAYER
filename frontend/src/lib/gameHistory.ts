const GLOBLE_HISTORY_KEY = 'sangeetkar_game_history_globle';
const GTS_HISTORY_KEY = 'sangeetkar_game_history_gts';
const MAX_HISTORY_ITEMS = 300;

function readList(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .slice(-MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

function appendItem(storageKey: string, value: string): void {
  const cleaned = value.trim();
  if (!cleaned) return;
  try {
    const current = readList(storageKey).filter((v) => v !== cleaned);
    current.push(cleaned);
    localStorage.setItem(storageKey, JSON.stringify(current.slice(-MAX_HISTORY_ITEMS)));
  } catch {
    // ignore storage quota errors
  }
}

export function getGlobleHistorySeed(): string[] {
  return readList(GLOBLE_HISTORY_KEY);
}

export function getGtsHistorySeed(): string[] {
  return readList(GTS_HISTORY_KEY);
}

export function recordGameHistoryKey(gameType: 'globle' | 'guess_the_song', key: string): void {
  if (gameType === 'globle') {
    appendItem(GLOBLE_HISTORY_KEY, key);
  } else {
    appendItem(GTS_HISTORY_KEY, key);
  }
}
