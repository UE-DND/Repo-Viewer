interface CacheEntry<T> {
  value: T;
  createdAt: number;
  lastAccess: number;
  hitCount: number;
}

export interface SmartCacheOptions {
  maxSize?: number;
  cleanupThreshold?: number;
  cleanupRatio?: number;
  ttl?: number;
  ttlMode?: "creation" | "sliding";
  timeWeight?: number;
  frequencyWeight?: number;
}

export class SmartCache<K, V> {
  private readonly cache = new Map<K, CacheEntry<V>>();
  private readonly maxSize: number;
  private readonly cleanupThreshold: number;
  private readonly cleanupRatio: number;
  private readonly ttl: number | undefined;
  private readonly ttlMode: "creation" | "sliding";
  private readonly timeWeight: number;
  private readonly frequencyWeight: number;

  constructor(options: SmartCacheOptions = {}) {
    this.maxSize = options.maxSize ?? 50;
    this.cleanupThreshold = options.cleanupThreshold ?? 0.8;
    this.cleanupRatio = options.cleanupRatio ?? 0.2;
    this.ttl = options.ttl;
    this.ttlMode = options.ttlMode ?? "creation";
    this.timeWeight = options.timeWeight ?? 1;
    this.frequencyWeight = options.frequencyWeight ?? 1;
  }

  private isExpired(entry: CacheEntry<V>): boolean {
    if (this.ttl === undefined) {
      return false;
    }
    return (
      Date.now() - (this.ttlMode === "sliding" ? entry.lastAccess : entry.createdAt) > this.ttl
    );
  }

  get(key: K): V | null {
    const entry = this.cache.get(key);
    if (entry === undefined) {
      return null;
    }
    if (this.isExpired(entry)) {
      this.cache.delete(key);
      return null;
    }
    entry.lastAccess = Date.now();
    entry.hitCount++;
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize * this.cleanupThreshold && !this.cache.has(key)) {
      this.cleanup();
    }
    const existing = this.cache.get(key);
    const now = Date.now();
    this.cache.set(key, {
      value,
      createdAt: now,
      lastAccess: now,
      hitCount: existing !== undefined ? existing.hitCount + 1 : 1,
    });
  }

  has(key: K): boolean {
    const entry = this.cache.get(key);
    if (entry === undefined) {
      return false;
    }
    if (this.isExpired(entry)) {
      this.cache.delete(key);
      return false;
    }
    return true;
  }

  delete(key: K): boolean {
    return this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }

  private cleanup(): void {
    const now = Date.now();
    const scored = Array.from(this.cache.entries(), ([key, entry]) => ({
      key,
      score:
        (entry.hitCount * this.frequencyWeight) /
        (1 + ((now - entry.lastAccess) / 60_000) * this.timeWeight),
    })).sort((a, b) => a.score - b.score);

    const toRemove = Math.max(1, Math.floor(this.cache.size * this.cleanupRatio));
    for (const { key } of scored.slice(0, toRemove)) {
      this.cache.delete(key);
    }
  }
}
