import { logger } from "@/utils/logging/logger";
import {
  buildDbName,
  clearIndexedDB,
  clearLocalStorage,
  deleteDatabase,
  deleteItemFromIndexedDB,
  deleteItemFromLocalStorage,
  getLocalStorageKeys,
  initIndexedDB,
  isValidIndexedDBRecord,
  loadAllFromIndexedDB,
  loadItemFromIndexedDB,
  loadItemFromLocalStorage,
  saveItemToIndexedDB,
  saveItemToLocalStorage,
  type CacheConfig,
  type CacheItemMeta,
} from "./CachePersistence";

function calculateTTL(config: CacheConfig, item: CacheItemMeta): number {
  if (!config.enableAdaptiveTTL) {
    return config.defaultTTL;
  }
  const ttl =
    item.accessCount >= config.frequentAccessThreshold
      ? config.defaultTTL * config.frequentAccessMultiplier
      : config.defaultTTL;
  return Math.min(Math.max(ttl, config.minTTL), config.maxTTL);
}

function extractRecordKey(entry: unknown): string | undefined {
  return typeof entry === "object" &&
    entry !== null &&
    typeof (entry as { key?: unknown }).key === "string"
    ? (entry as { key: string }).key
    : undefined;
}

export class AdvancedCache<K extends string, V> {
  /** Native Map preserves insertion order for O(1) LRU eviction. */
  private readonly cache = new Map<K, CacheItemMeta>();
  private readonly dbName: string;
  private useIndexedDB: boolean;
  private db: IDBDatabase | null = null;

  constructor(private readonly config: CacheConfig) {
    this.useIndexedDB = config.useIndexedDB;
    this.dbName = buildDbName(config.storageKey);
    this.scheduleCleanup();
  }

  private lruGet(key: K): CacheItemMeta | undefined {
    const item = this.cache.get(key);
    if (item !== undefined) {
      this.cache.delete(key);
      this.cache.set(key, item);
    }
    return item;
  }

  private lruSet(key: K, item: CacheItemMeta): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.config.maxSize) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(key, item);
  }

  public async initializePersistence(): Promise<void> {
    if (this.useIndexedDB && typeof indexedDB !== "undefined") {
      const clearHandle = (): void => {
        this.db = null;
      };
      try {
        this.db = await initIndexedDB(this.dbName, this.config, clearHandle);
        await this.loadFromIndexedDB(this.db);
      } catch (error: unknown) {
        logger.warn(`IndexedDB初始化失败，尝试重新初始化: ${this.config.storageKey}`, error);
        try {
          this.db?.close();
          this.db = null;
          await deleteDatabase(this.dbName);
          this.db = await initIndexedDB(this.dbName, this.config, clearHandle);
          await this.loadFromIndexedDB(this.db);
        } catch (retryError: unknown) {
          logger.warn(
            `IndexedDB重新初始化失败，回退到localStorage: ${this.config.storageKey}`,
            retryError,
          );
          this.useIndexedDB = false;
          this.loadFromLocalStorage();
        }
      }
    } else if (typeof localStorage !== "undefined") {
      this.loadFromLocalStorage();
    }
  }

  async get(key: K): Promise<V | undefined> {
    let item = this.lruGet(key);
    if (item === undefined && this.config.enablePersistence) {
      item =
        this.useIndexedDB && this.db !== null
          ? await loadItemFromIndexedDB(this.db, this.config, key)
          : loadItemFromLocalStorage(this.config, key);
      if (item !== undefined) {
        this.lruSet(key, item);
      }
    }
    if (item === undefined) {
      return undefined;
    }

    const now = Date.now();
    if (now - item.timestamp > calculateTTL(this.config, item)) {
      await this.delete(key);
      return undefined;
    }

    item.accessCount++;
    item.lastAccess = now;
    if (this.config.enablePersistence) {
      void this.persistSave(key, item);
    }
    return item.value as V;
  }

  async set(key: K, value: V): Promise<void> {
    const load = this.cache.size / this.config.maxSize;
    if (load >= this.config.memoryPressureThreshold) {
      const ratio = load >= 0.95 ? 0.5 : load >= 0.9 ? 0.3 : 0.2;
      const toRemove = Math.floor(this.config.maxSize * ratio);
      const ranked = Array.from(this.cache.entries(), ([k, v]) => ({
        key: k,
        score: v.accessCount * 1000 + v.lastAccess,
      })).sort((a, b) => a.score - b.score);
      for (const { key: k } of ranked.slice(0, toRemove)) {
        await this.delete(k);
      }
    }

    const now = Date.now();
    const item: CacheItemMeta = { value, timestamp: now, accessCount: 1, lastAccess: now };
    this.lruSet(key, item);
    if (this.config.enablePersistence) {
      void this.persistSave(key, item);
    }
  }

  async delete(key: K): Promise<boolean> {
    const deleted = this.cache.delete(key);
    if (deleted && this.config.enablePersistence) {
      if (this.useIndexedDB && this.db !== null) {
        await deleteItemFromIndexedDB(this.db, this.config, key);
      } else {
        deleteItemFromLocalStorage(this.config, key);
      }
    }
    return deleted;
  }

  async clear(): Promise<void> {
    this.cache.clear();
    if (this.config.enablePersistence) {
      if (this.useIndexedDB && this.db !== null) {
        await clearIndexedDB(this.db, this.config);
      } else {
        clearLocalStorage(this.config);
      }
    }
  }

  private async persistSave(key: string, item: CacheItemMeta): Promise<void> {
    if (this.useIndexedDB && this.db !== null) {
      await saveItemToIndexedDB(this.db, this.config, key, item);
    } else {
      saveItemToLocalStorage(this.config, key, item);
    }
  }

  private scheduleCleanup(): void {
    const interval = this.cache.size > 100 ? 120_000 : this.cache.size > 50 ? 180_000 : 300_000;
    setTimeout(() => {
      void this.performPeriodicCleanup().finally(() => this.scheduleCleanup());
    }, interval);
  }

  private async performPeriodicCleanup(): Promise<void> {
    const now = Date.now();
    for (const [key, item] of this.cache) {
      if (now - item.timestamp > calculateTTL(this.config, item)) {
        await this.delete(key);
      }
    }
    if (this.config.enablePersistence && this.useIndexedDB && this.db !== null) {
      const db = this.db;
      for (const entry of (await loadAllFromIndexedDB(db, this.config)) as unknown[]) {
        if (!isValidIndexedDBRecord(entry)) {
          const key = extractRecordKey(entry);
          logger.warn(`清理损坏的IndexedDB缓存项: ${key ?? "<unknown>"}`);
          if (key !== undefined) {
            await deleteItemFromIndexedDB(db, this.config, key);
          }
        } else if (now - entry.data.timestamp > calculateTTL(this.config, entry.data)) {
          await deleteItemFromIndexedDB(db, this.config, entry.key);
        }
      }
    }
  }

  private async loadFromIndexedDB(db: IDBDatabase): Promise<void> {
    const now = Date.now();
    for (const entry of (await loadAllFromIndexedDB(db, this.config)) as unknown[]) {
      if (!isValidIndexedDBRecord(entry)) {
        logger.warn(`跳过损坏的IndexedDB缓存项: ${extractRecordKey(entry) ?? "<unknown>"}`);
      } else if (now - entry.timestamp <= calculateTTL(this.config, entry.data)) {
        this.lruSet(entry.key as K, entry.data);
      }
    }
  }

  private loadFromLocalStorage(): void {
    try {
      const now = Date.now();
      for (const key of getLocalStorageKeys(this.config.storageKey)) {
        const item = loadItemFromLocalStorage(this.config, key);
        if (item !== undefined && now - item.timestamp <= calculateTTL(this.config, item)) {
          this.lruSet(key as K, item);
        }
      }
    } catch (error: unknown) {
      logger.warn("从localStorage加载缓存失败", error);
    }
  }
}
