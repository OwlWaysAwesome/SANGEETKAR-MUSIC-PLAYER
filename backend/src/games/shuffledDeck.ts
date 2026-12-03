import crypto from 'crypto';

/**
 * Cryptographically unbiased Fisher-Yates shuffle using Node's crypto.randomInt.
 * Never relies on naive Math.random().
 */
export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface ShuffledDeckOptions<T> {
  /** Returns all dedup/history keys for an item (e.g., [trackId, artist::baseTitle]) */
  getKeys: (item: T) => string[];
  /** Canonical primary history key emitted back to clients for persistence */
  getPrimaryKey: (item: T) => string;
  /** Number of most recent played items excluded at reshuffle boundary (default 25) */
  boundaryExcludeCount?: number;
}

/**
 * Server-authoritative anti-repeat shuffled deck.
 * - Deduplicates pool items across all keys returned by `getKeys`.
 * - Accepts cross-room exclusion seeds from clients' localStorage history.
 * - Pops strictly from a Fisher-Yates shuffled deck until the pool is exhausted.
 * - On exhaustion, reshuffles while keeping the last N (default 25) recently played
 *   items out of the front of the new cycle to prevent back-to-back boundary repeats.
 */
export class ShuffledDeck<T> {
  private pool: T[] = [];
  private deck: T[] = [];
  private usedKeys = new Set<string>();
  private recentOrder: string[] = [];
  private readonly getKeys: (item: T) => string[];
  private readonly getPrimaryKey: (item: T) => string;
  private readonly boundaryExcludeCount: number;

  constructor(items: readonly T[], options: ShuffledDeckOptions<T>) {
    this.getKeys = options.getKeys;
    this.getPrimaryKey = options.getPrimaryKey;
    this.boundaryExcludeCount = options.boundaryExcludeCount ?? 25;
    this.setPool(items);
  }

  /**
   * Deduplicate and load a pool, rebuilding the active shuffled deck.
   */
  setPool(items: readonly T[]): void {
    const seen = new Set<string>();
    const deduped: T[] = [];

    for (const item of items) {
      const keys = this.getKeys(item).filter(Boolean);
      if (keys.length === 0) continue;
      if (keys.some((k) => seen.has(k))) continue;
      for (const k of keys) seen.add(k);
      deduped.push(item);
    }

    this.pool = deduped;
    this.rebuildDeck();
  }

  /**
   * Merge externally persisted history keys (from room members' localStorage).
   * Keys are treated as previously seen and moved behind unseen items.
   */
  seedUsedKeys(keys: readonly string[]): void {
    let added = false;
    for (const raw of keys) {
      const key = typeof raw === 'string' ? raw.trim() : '';
      if (!key) continue;
      if (!this.usedKeys.has(key)) {
        this.usedKeys.add(key);
        this.recentOrder.push(key);
        added = true;
      }
    }
    if (this.recentOrder.length > 500) {
      this.recentOrder = this.recentOrder.slice(-500);
    }
    if (added && this.pool.length > 0) {
      // Remove any newly seeded keys from the front of the remaining deck if unseen items exist
      const unseen = this.deck.filter((item) => !this.isUsed(item));
      if (unseen.length > 0) {
        this.deck = unseen;
      }
    }
  }

  get poolSize(): number {
    return this.pool.length;
  }

  get remainingCount(): number {
    return this.deck.length;
  }

  private isUsed(item: T): boolean {
    const keys = this.getKeys(item);
    return keys.some((k) => this.usedKeys.has(k));
  }

  private markUsed(item: T): void {
    const keys = this.getKeys(item).filter(Boolean);
    for (const k of keys) {
      this.usedKeys.add(k);
    }
    const primary = this.getPrimaryKey(item);
    if (primary) {
      this.recentOrder = this.recentOrder.filter((k) => k !== primary);
      this.recentOrder.push(primary);
      if (this.recentOrder.length > 500) {
        this.recentOrder = this.recentOrder.slice(-500);
      }
    }
  }

  private rebuildDeck(): void {
    if (this.pool.length === 0) {
      this.deck = [];
      return;
    }

    const unseen = this.pool.filter((item) => !this.isUsed(item));
    if (unseen.length > 0) {
      this.deck = fisherYatesShuffle(unseen);
      return;
    }

    // Entire pool exhausted -> reshuffle while excluding the last N recently played items
    // from the front of the new cycle to prevent back-to-back boundary repeats.
    const guardCount = Math.min(this.boundaryExcludeCount, Math.max(0, this.pool.length - 1));
    const recentBoundarySet = new Set(
      guardCount > 0 ? this.recentOrder.slice(-guardCount) : []
    );

    const eligible: T[] = [];
    const deferred: T[] = [];

    for (const item of this.pool) {
      const keys = this.getKeys(item);
      const isBoundary = keys.some((k) => recentBoundarySet.has(k));
      if (isBoundary) {
        deferred.push(item);
      } else {
        eligible.push(item);
      }
    }

    // Reset usedKeys to only the boundary items so the rest of the pool gets a clean cycle
    this.usedKeys.clear();
    for (const item of deferred) {
      for (const k of this.getKeys(item)) {
        this.usedKeys.add(k);
      }
    }

    if (eligible.length > 0) {
      this.deck = [...fisherYatesShuffle(eligible), ...fisherYatesShuffle(deferred)];
    } else {
      this.deck = fisherYatesShuffle(this.pool);
    }
  }

  /**
   * Pop the next item from the shuffled deck, automatically reshuffling cleanly on exhaustion.
   */
  draw(): T | null {
    if (this.pool.length === 0) return null;

    if (this.deck.length === 0) {
      this.rebuildDeck();
    }

    const next = this.deck.shift() ?? null;
    if (next) {
      this.markUsed(next);
    }
    return next;
  }
}
