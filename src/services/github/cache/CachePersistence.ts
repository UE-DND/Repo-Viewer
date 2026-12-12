import { logger } from "@/utils/logging/logger";

export interface CacheConfig {
  defaultTTL: number;
  maxTTL: number;
  minTTL: number;
  enableAdaptiveTTL: boolean;
  frequentAccessThreshold: number;
  frequentAccessMultiplier: number;
  maxSize: number;
  memoryPressureThreshold: number;
  enablePersistence: boolean;
  useIndexedDB: boolean;
  storageKey: string;
}

export interface CacheItemMeta {
  value: unknown;
  timestamp: number;
  accessCount: number;
  lastAccess: number;
}

export interface IndexedDBCacheRecord {
  key: string;
  data: CacheItemMeta;
  timestamp: number;
}

export function isValidCacheItemMeta(value: unknown): value is CacheItemMeta {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const r = value as Record<string, unknown>;
  return (
    typeof r["timestamp"] === "number" &&
    Number.isFinite(r["timestamp"]) &&
    typeof r["accessCount"] === "number" &&
    Number.isFinite(r["accessCount"]) &&
    typeof r["lastAccess"] === "number" &&
    Number.isFinite(r["lastAccess"])
  );
}

export function isValidIndexedDBRecord(value: unknown): value is IndexedDBCacheRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const r = value as Record<string, unknown>;
  return (
    typeof r["key"] === "string" &&
    typeof r["timestamp"] === "number" &&
    Number.isFinite(r["timestamp"]) &&
    isValidCacheItemMeta(r["data"])
  );
}

export const buildDbName = (storageKey: string): string =>
  `RepoViewerCache_${storageKey.replace(/[^a-zA-Z0-9]/g, "_")}`;

function runStoreRequest<T, R = unknown>(
  db: IDBDatabase,
  config: CacheConfig,
  mode: IDBTransactionMode,
  fallback: T,
  errorLabel: string,
  makeRequest: (store: IDBObjectStore) => IDBRequest<R>,
  mapResult: (result: R) => T,
): Promise<T> {
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(config.storageKey)) {
        logger.warn(`IndexedDB object store 不存在: ${config.storageKey}`);
        resolve(fallback);
        return;
      }
      const tx = db.transaction([config.storageKey], mode);
      const onFail = (): void => {
        logger.warn(`IndexedDB 事务失败: ${config.storageKey}`, tx.error);
        resolve(fallback);
      };
      tx.onerror = onFail;
      tx.onabort = onFail;
      const req = makeRequest(tx.objectStore(config.storageKey));
      req.onsuccess = () => resolve(mapResult(req.result));
      req.onerror = () => {
        logger.warn(errorLabel, req.error);
        resolve(fallback);
      };
    } catch (error) {
      logger.warn(`IndexedDB 操作异常: ${config.storageKey}`, error);
      resolve(fallback);
    }
  });
}

export function initIndexedDB(
  dbName: string,
  config: CacheConfig,
  onVersionChange?: () => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = (version: number): void => {
      const req = indexedDB.open(dbName, version);
      req.onerror = () => {
        logger.warn("IndexedDB打开失败", req.error);
        reject(new Error(`IndexedDB打开失败: ${req.error?.message ?? "Unknown error"}`));
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onerror = (e) => logger.warn("IndexedDB运行时错误", e);
        db.onversionchange = () => {
          logger.info("IndexedDB版本变更，关闭连接");
          db.close();
          onVersionChange?.();
        };
        resolve(db);
      };
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(config.storageKey)) {
          const store = db.createObjectStore(config.storageKey, { keyPath: "key" });
          store.createIndex("timestamp", "timestamp", { unique: false });
          store.createIndex("lastAccess", "lastAccess", { unique: false });
        }
      };
      req.onblocked = () => {
        logger.warn("IndexedDB升级被阻塞，可能有其他标签页正在使用数据库");
        setTimeout(() => reject(new Error("IndexedDB升级被阻塞")), 5000);
      };
    };

    const probe = indexedDB.open(dbName);
    probe.onsuccess = () => {
      const db = probe.result;
      const nextVersion = db.objectStoreNames.contains(config.storageKey)
        ? db.version
        : db.version + 1;
      db.close();
      open(nextVersion);
    };
    probe.onerror = () => open(1);
  });
}

export function deleteDatabase(dbName: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => {
        logger.warn(`删除IndexedDB数据库失败: ${dbName}`, req.error);
        resolve();
      };
      req.onblocked = () => {
        logger.warn(`删除IndexedDB数据库被阻塞: ${dbName}`);
        setTimeout(resolve, 1000);
      };
    } catch (error) {
      logger.warn(`删除IndexedDB数据库异常: ${dbName}`, error);
      resolve();
    }
  });
}

export const loadItemFromIndexedDB = (
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
): Promise<CacheItemMeta | undefined> =>
  runStoreRequest(
    db,
    config,
    "readonly",
    undefined,
    `从IndexedDB读取缓存项失败: ${key}`,
    (store) => store.get(key),
    (result: { data?: unknown } | undefined) => {
      if (result === undefined) {
        return undefined;
      }
      if (!isValidCacheItemMeta(result.data)) {
        logger.warn(`跳过损坏的IndexedDB缓存项: ${key}`);
        return undefined;
      }
      return result.data;
    },
  );

export const saveItemToIndexedDB = (
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
  item: CacheItemMeta,
): Promise<void> =>
  runStoreRequest(
    db,
    config,
    "readwrite",
    undefined,
    `保存缓存项到IndexedDB失败: ${key}`,
    (store) =>
      store.put({ key, data: item, timestamp: item.timestamp, lastAccess: item.lastAccess }),
    () => undefined,
  );

export const deleteItemFromIndexedDB = (
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
): Promise<void> =>
  runStoreRequest(
    db,
    config,
    "readwrite",
    undefined,
    `从IndexedDB删除缓存项失败: ${key}`,
    (store) => store.delete(key),
    () => undefined,
  );

export const clearIndexedDB = (db: IDBDatabase, config: CacheConfig): Promise<void> =>
  runStoreRequest(
    db,
    config,
    "readwrite",
    undefined,
    `清除IndexedDB失败: ${config.storageKey}`,
    (store) => store.clear(),
    () => undefined,
  );

export const loadAllFromIndexedDB = (
  db: IDBDatabase,
  config: CacheConfig,
): Promise<IndexedDBCacheRecord[]> =>
  runStoreRequest(
    db,
    config,
    "readonly",
    [] as IndexedDBCacheRecord[],
    `读取IndexedDB全部缓存项失败: ${config.storageKey}`,
    (store) => store.getAll(),
    (result) => result as IndexedDBCacheRecord[],
  );

export function getLocalStorageKeys(storageKey: string): string[] {
  const prefix = `${storageKey}_`;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(prefix) === true) {
      keys.push(k.slice(prefix.length));
    }
  }
  return keys;
}

function runLocalStorage<T>(label: string, fallback: T, fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    logger.warn(label, error);
    return fallback;
  }
}

export const loadItemFromLocalStorage = (
  config: CacheConfig,
  key: string,
): CacheItemMeta | undefined =>
  runLocalStorage("从localStorage加载缓存项失败", undefined, () => {
    const raw = localStorage.getItem(`${config.storageKey}_${key}`);
    if (raw === null) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidCacheItemMeta(parsed)) {
      logger.warn(`跳过损坏的localStorage缓存项: ${key}`);
      return undefined;
    }
    return parsed;
  });

export const saveItemToLocalStorage = (
  config: CacheConfig,
  key: string,
  item: CacheItemMeta,
): void =>
  runLocalStorage("保存缓存项到localStorage失败", undefined, () =>
    localStorage.setItem(`${config.storageKey}_${key}`, JSON.stringify(item)),
  );

export const deleteItemFromLocalStorage = (config: CacheConfig, key: string): void =>
  runLocalStorage("从localStorage删除缓存项失败", undefined, () =>
    localStorage.removeItem(`${config.storageKey}_${key}`),
  );

export const clearLocalStorage = (config: CacheConfig): void =>
  runLocalStorage("清除localStorage失败", undefined, () => {
    for (const key of getLocalStorageKeys(config.storageKey)) {
      localStorage.removeItem(`${config.storageKey}_${key}`);
    }
  });
