import { logger } from "@/utils/logging/logger";
import type { CacheConfig, CacheItemMeta } from "./CacheTypes";
import { calculateTTL } from "./CacheUtils";
import {
  buildDbName,
  clearIndexedDB,
  clearLocalStorage,
  deleteDatabase,
  deleteItemFromIndexedDB,
  deleteItemFromLocalStorage,
  initIndexedDB,
  isValidIndexedDBRecord,
  loadAllFromIndexedDB,
  loadItemFromIndexedDB,
  loadItemFromLocalStorage,
  saveItemToIndexedDB,
  saveItemToLocalStorage,
} from "./CachePersistence";
import { LRUCache } from "./LRUCache";

/**
 * 高级缓存类
 *
 * 提供LRU缓存功能，支持持久化存储（IndexedDB/LocalStorage）、
 * 自适应TTL、内存管理和缓存统计。
 *
 * @template K - 缓存键类型（必须为string）
 * @template V - 缓存值类型
 */
export class AdvancedCache<K extends string, V> {
  private readonly cache: LRUCache<K>;
  private readonly config: CacheConfig;
  private readonly dbName: string;
  private useIndexedDB: boolean;
  private db: IDBDatabase | null = null;

  constructor(config: CacheConfig) {
    this.cache = new LRUCache<K>(config.maxSize);
    this.config = config;
    this.useIndexedDB = config.useIndexedDB;
    this.dbName = buildDbName(this.config.storageKey);

    this.startPeriodicCleanup();
  }

  /**
   * 初始化持久化存储
   *
   * 优先使用IndexedDB，失败时回退到LocalStorage。
   */
  public async initializePersistence(): Promise<void> {
    if (this.useIndexedDB && typeof indexedDB !== "undefined") {
      const clearHandle = (): void => {
        this.db = null;
      };
      try {
        this.db = await initIndexedDB(this.dbName, this.config, clearHandle);
        await this.loadFromIndexedDB(this.db);
        logger.debug(`IndexedDB初始化成功: ${this.config.storageKey}`);
      } catch (error: unknown) {
        logger.warn(`IndexedDB初始化失败，尝试重新初始化: ${this.config.storageKey}`, error);
        try {
          if (this.db !== null) {
            this.db.close();
            this.db = null;
          }
          await deleteDatabase(this.dbName);
          this.db = await initIndexedDB(this.dbName, this.config, clearHandle);
          await this.loadFromIndexedDB(this.db);
          logger.info(`IndexedDB重新初始化成功: ${this.config.storageKey}`);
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

  /**
   * 获取缓存项
   */
  async get(key: K): Promise<V | undefined> {
    let item = this.cache.get(key);

    if (item === undefined && this.config.enablePersistence) {
      item = await this.loadItemFromPersistence(key);
      if (item !== undefined) {
        this.cache.set(key, item);
      }
    }

    if (item === undefined) {
      return undefined;
    }

    const now = Date.now();
    const ttl = calculateTTL(this.config, item);

    if (now - item.timestamp > ttl) {
      await this.delete(key);
      return undefined;
    }

    item.accessCount++;
    item.lastAccess = now;

    if (this.config.enablePersistence) {
      void this.saveItemToPersistence(key, item);
    }

    return item.value as V;
  }

  /**
   * 设置缓存项
   */
  async set(key: K, value: V): Promise<void> {
    const now = Date.now();
    await this.checkMemoryPressureAndCleanup();

    const item: CacheItemMeta = {
      value,
      timestamp: now,
      accessCount: 1,
      lastAccess: now,
    };

    this.cache.set(key, item);

    if (this.config.enablePersistence) {
      void this.saveItemToPersistence(key, item);
    }
  }

  private async checkMemoryPressureAndCleanup(): Promise<void> {
    const currentLoad = this.cache.size / this.config.maxSize;

    if (currentLoad >= this.config.memoryPressureThreshold) {
      const cleanupRatio = currentLoad >= 0.95 ? 0.5 : currentLoad >= 0.9 ? 0.3 : 0.2;
      const itemsToRemove = Math.floor(this.config.maxSize * cleanupRatio);
      await this.cleanupLeastUsed(itemsToRemove);
      logger.debug(
        `内存压力清理（负载 ${(currentLoad * 100).toFixed(1)}%）：删除了${itemsToRemove.toString()}个缓存项（清理比例 ${(cleanupRatio * 100).toFixed(0)}%）`,
      );
    }
  }

  private async cleanupLeastUsed(count: number): Promise<void> {
    const items: { key: K; score: number }[] = [];

    this.cache.forEach((item, key) => {
      const score = item.accessCount * 1000 + item.lastAccess;
      items.push({ key, score });
    });

    items.sort((a, b) => a.score - b.score);

    for (const { key } of items.slice(0, count)) {
      await this.delete(key);
    }
  }

  /**
   * 删除缓存项
   */
  async delete(key: K): Promise<boolean> {
    const result = this.cache.delete(key);
    if (result && this.config.enablePersistence) {
      await this.deleteItemFromPersistence(key);
    }
    return result;
  }

  /**
   * 清空缓存
   */
  async clear(): Promise<void> {
    this.cache.clear();

    if (this.config.enablePersistence) {
      await this.clearPersistence();
    }
  }

  size(): number {
    return this.cache.size;
  }

  private startPeriodicCleanup(): void {
    const getCleanupInterval = (): number => {
      const size = this.cache.size;
      if (size > 100) {
        return 2 * 60 * 1000;
      } else if (size > 50) {
        return 3 * 60 * 1000;
      } else {
        return 5 * 60 * 1000;
      }
    };

    const scheduleNextCleanup = (): void => {
      const interval = getCleanupInterval();
      setTimeout(() => {
        void this.performPeriodicCleanup().finally(scheduleNextCleanup);
      }, interval);
    };

    scheduleNextCleanup();
  }

  private async performPeriodicCleanup(): Promise<void> {
    const now = Date.now();
    const expiredKeys: K[] = [];

    this.cache.forEach((item, key) => {
      const ttl = calculateTTL(this.config, item);
      if (now - item.timestamp > ttl) {
        expiredKeys.push(key);
      }
    });

    for (const key of expiredKeys) {
      await this.delete(key);
    }

    if (this.config.enablePersistence && this.useIndexedDB && this.db !== null) {
      await this.cleanupExpiredPersistenceEntries(this.db);
    }

    if (expiredKeys.length > 0) {
      logger.debug(`定期清理：删除了${expiredKeys.length.toString()}个过期缓存项`);
    }
  }

  private async cleanupExpiredPersistenceEntries(db: IDBDatabase): Promise<void> {
    const items = await loadAllFromIndexedDB(db, this.config);
    const now = Date.now();
    for (const entry of items as unknown[]) {
      if (!isValidIndexedDBRecord(entry)) {
        const key = extractRecordKey(entry);
        logger.warn(`清理损坏的IndexedDB缓存项: ${key ?? "<unknown>"}`);
        if (key !== undefined) {
          await deleteItemFromIndexedDB(db, this.config, key);
        }
        continue;
      }
      const ttl = calculateTTL(this.config, entry.data);
      if (now - entry.data.timestamp > ttl) {
        await deleteItemFromIndexedDB(db, this.config, entry.key);
      }
    }
  }

  private async loadItemFromPersistence(key: string): Promise<CacheItemMeta | undefined> {
    if (this.useIndexedDB && this.db !== null) {
      return loadItemFromIndexedDB(this.db, this.config, key);
    }
    return loadItemFromLocalStorage(this.config, key);
  }

  private async saveItemToPersistence(key: string, item: CacheItemMeta): Promise<void> {
    if (this.useIndexedDB && this.db !== null) {
      await saveItemToIndexedDB(this.db, this.config, key, item);
      return;
    }
    saveItemToLocalStorage(this.config, key, item);
  }

  private async deleteItemFromPersistence(key: string): Promise<void> {
    if (this.useIndexedDB && this.db !== null) {
      await deleteItemFromIndexedDB(this.db, this.config, key);
      return;
    }
    deleteItemFromLocalStorage(this.config, key);
  }

  private async clearPersistence(): Promise<void> {
    if (this.useIndexedDB && this.db !== null) {
      await clearIndexedDB(this.db, this.config);
      return;
    }
    clearLocalStorage(this.config);
  }

  private async loadFromIndexedDB(db: IDBDatabase): Promise<void> {
    const items = await loadAllFromIndexedDB(db, this.config);
    let loadedCount = 0;
    const now = Date.now();
    for (const entry of items as unknown[]) {
      if (!isValidIndexedDBRecord(entry)) {
        const key = extractRecordKey(entry);
        logger.warn(`跳过损坏的IndexedDB缓存项: ${key ?? "<unknown>"}`);
        continue;
      }
      const ttl = calculateTTL(this.config, entry.data);
      if (now - entry.timestamp <= ttl) {
        this.cache.set(entry.key as K, entry.data);
        loadedCount += 1;
      }
    }
    logger.debug(`从IndexedDB恢复缓存: ${loadedCount.toString()}项 (${this.config.storageKey})`);
  }

  private loadFromLocalStorage(): void {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(`${this.config.storageKey}_`) === true) {
          keys.push(key.substring(`${this.config.storageKey}_`.length));
        }
      }

      let loadedCount = 0;
      for (const key of keys) {
        const item = loadItemFromLocalStorage(this.config, key);
        if (item !== undefined) {
          const now = Date.now();
          const ttl = calculateTTL(this.config, item);
          if (now - item.timestamp <= ttl) {
            this.cache.set(key as K, item);
            loadedCount += 1;
          }
        }
      }

      logger.debug(
        `从localStorage恢复缓存: ${loadedCount.toString()}项 (${this.config.storageKey})`,
      );
    } catch (error: unknown) {
      logger.warn("从localStorage加载缓存失败", error);
    }
  }
}

function extractRecordKey(entry: unknown): string | undefined {
  if (
    typeof entry === "object" &&
    entry !== null &&
    typeof (entry as { key?: unknown }).key === "string"
  ) {
    return (entry as { key: string }).key;
  }
  return undefined;
}
