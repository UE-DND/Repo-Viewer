import { logger } from "@/utils/logging/logger";
import type { CacheConfig, CacheItemMeta } from "./CacheTypes";

export function isValidCacheItemMeta(value: unknown): value is CacheItemMeta {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record["timestamp"] === "number" &&
    Number.isFinite(record["timestamp"]) &&
    typeof record["accessCount"] === "number" &&
    Number.isFinite(record["accessCount"]) &&
    typeof record["lastAccess"] === "number" &&
    Number.isFinite(record["lastAccess"])
  );
}

export function isValidIndexedDBRecord(
  value: unknown,
): value is { key: string; data: CacheItemMeta; timestamp: number } {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record["key"] === "string" &&
    typeof record["timestamp"] === "number" &&
    Number.isFinite(record["timestamp"]) &&
    isValidCacheItemMeta(record["data"])
  );
}

/**
 * 构建数据库名称
 *
 * @param storageKey - 存储键名
 * @returns 数据库名称
 */
export const buildDbName = (storageKey: string): string =>
  `RepoViewerCache_${storageKey.replace(/[^a-zA-Z0-9]/g, "_")}`;

/**
 * 确保对象存储已创建
 *
 * @param db - IndexedDB数据库实例
 * @param storageKey - 存储键名
 * @returns void
 */
const ensureObjectStore = (db: IDBDatabase, storageKey: string): void => {
  if (db.objectStoreNames.contains(storageKey)) {
    return;
  }
  const store = db.createObjectStore(storageKey, { keyPath: "key" });
  store.createIndex("timestamp", "timestamp", { unique: false });
  store.createIndex("lastAccess", "lastAccess", { unique: false });
  logger.debug(`创建IndexedDB object store: ${storageKey}`);
};

const attachDatabaseHandlers = (db: IDBDatabase, onVersionChange?: () => void): void => {
  db.onerror = (event) => {
    logger.warn("IndexedDB运行时错误", event);
  };
  db.onversionchange = () => {
    logger.info("IndexedDB版本变更，关闭连接");
    db.close();
    onVersionChange?.();
  };
};

const withObjectStore = <T>(
  db: IDBDatabase,
  config: CacheConfig,
  mode: IDBTransactionMode,
  fallback: T,
  executor: (
    store: IDBObjectStore,
    resolve: (value: T) => void,
    transaction: IDBTransaction,
  ) => void,
): Promise<T> => {
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(config.storageKey)) {
        logger.warn(`IndexedDB object store 不存在: ${config.storageKey}`);
        resolve(fallback);
        return;
      }
      const transaction = db.transaction([config.storageKey], mode);
      const store = transaction.objectStore(config.storageKey);
      const resolveWithFallback = (): void => {
        logger.warn(`IndexedDB 事务失败: ${config.storageKey}`, transaction.error);
        resolve(fallback);
      };
      transaction.onerror = resolveWithFallback;
      transaction.onabort = resolveWithFallback;
      executor(store, resolve, transaction);
    } catch (error) {
      logger.warn(`IndexedDB 操作异常: ${config.storageKey}`, error);
      resolve(fallback);
    }
  });
};

export async function initIndexedDB(
  dbName: string,
  config: CacheConfig,
  onVersionChange?: () => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const openWithHandlers = (version: number): void => {
      const request = indexedDB.open(dbName, version);
      request.onerror = () => {
        logger.warn("IndexedDB打开失败", request.error);
        reject(new Error(`IndexedDB打开失败: ${request.error?.message ?? "Unknown error"}`));
      };
      request.onsuccess = () => {
        const db = request.result;
        attachDatabaseHandlers(db, onVersionChange);
        resolve(db);
      };
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        ensureObjectStore(db, config.storageKey);
      };
      request.onblocked = () => {
        logger.warn("IndexedDB升级被阻塞，可能有其他标签页正在使用数据库");
        setTimeout(() => {
          reject(new Error("IndexedDB升级被阻塞"));
        }, 5000);
      };
    };

    const versionRequest = indexedDB.open(dbName);
    versionRequest.onsuccess = () => {
      const currentDb = versionRequest.result;
      const needsUpgrade = !currentDb.objectStoreNames.contains(config.storageKey);
      const currentVersion = currentDb.version;
      currentDb.close();
      openWithHandlers(needsUpgrade ? currentVersion + 1 : currentVersion);
    };
    versionRequest.onerror = () => {
      logger.debug("无法获取IndexedDB版本，尝试创建新数据库");
      openWithHandlers(1);
    };
  });
}

export async function deleteDatabase(dbName: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const deleteRequest = indexedDB.deleteDatabase(dbName);
      deleteRequest.onsuccess = () => {
        logger.debug(`删除IndexedDB数据库成功: ${dbName}`);
        resolve();
      };
      deleteRequest.onerror = () => {
        logger.warn(`删除IndexedDB数据库失败: ${dbName}`, deleteRequest.error);
        resolve();
      };
      deleteRequest.onblocked = () => {
        logger.warn(`删除IndexedDB数据库被阻塞: ${dbName}`);
        setTimeout(() => {
          resolve();
        }, 1000);
      };
    } catch (error) {
      logger.warn(`删除IndexedDB数据库异常: ${dbName}`, error);
      resolve();
    }
  });
}

/**
 * 从IndexedDB加载缓存项
 */
export function loadItemFromIndexedDB(
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
): Promise<CacheItemMeta | undefined> {
  return withObjectStore<CacheItemMeta | undefined>(
    db,
    config,
    "readonly",
    undefined,
    (store, resolve) => {
      const request = store.get(key);
      request.onsuccess = () => {
        const result = request.result as { data?: unknown } | undefined;
        if (result === undefined) {
          resolve(undefined);
          return;
        }
        if (!isValidCacheItemMeta(result.data)) {
          logger.warn(`跳过损坏的IndexedDB缓存项: ${key}`);
          resolve(undefined);
          return;
        }
        resolve(result.data);
      };
      request.onerror = () => {
        logger.warn(`从IndexedDB读取缓存项失败: ${key}`, request.error);
        resolve(undefined);
      };
    },
  );
}

/**
 * 保存缓存项到IndexedDB
 */
export function saveItemToIndexedDB(
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
  item: CacheItemMeta,
): Promise<void> {
  return withObjectStore(db, config, "readwrite", undefined, (store, resolve) => {
    const request = store.put({
      key,
      data: item,
      timestamp: item.timestamp,
      lastAccess: item.lastAccess,
    });
    request.onsuccess = () => {
      resolve(undefined);
    };
    request.onerror = () => {
      logger.warn(`保存缓存项到IndexedDB失败: ${key}`, request.error);
      resolve(undefined);
    };
  });
}

/**
 * 从IndexedDB删除缓存项
 */
export function deleteItemFromIndexedDB(
  db: IDBDatabase,
  config: CacheConfig,
  key: string,
): Promise<void> {
  return withObjectStore(db, config, "readwrite", undefined, (store, resolve) => {
    const request = store.delete(key);
    request.onsuccess = () => {
      resolve(undefined);
    };
    request.onerror = () => {
      logger.warn(`从IndexedDB删除缓存项失败: ${key}`, request.error);
      resolve(undefined);
    };
  });
}

/**
 * 清空IndexedDB中的所有缓存
 */
export function clearIndexedDB(db: IDBDatabase, config: CacheConfig): Promise<void> {
  return withObjectStore(db, config, "readwrite", undefined, (store, resolve) => {
    const request = store.clear();
    request.onsuccess = () => {
      resolve(undefined);
    };
    request.onerror = () => {
      logger.warn(`清除IndexedDB失败: ${config.storageKey}`, request.error);
      resolve(undefined);
    };
  });
}

/**
 * 从IndexedDB加载所有缓存项
 */
export function loadAllFromIndexedDB(
  db: IDBDatabase,
  config: CacheConfig,
): Promise<{ key: string; data: CacheItemMeta; timestamp: number }[]> {
  return withObjectStore(
    db,
    config,
    "readonly",
    [] as { key: string; data: CacheItemMeta; timestamp: number }[],
    (store, resolve) => {
      const request = store.getAll();
      request.onsuccess = () => {
        resolve(request.result as { key: string; data: CacheItemMeta; timestamp: number }[]);
      };
      request.onerror = () => {
        logger.warn(`读取IndexedDB全部缓存项失败: ${config.storageKey}`, request.error);
        resolve([]);
      };
    },
  );
}

/**
 * 从LocalStorage加载缓存项
 */
export function loadItemFromLocalStorage(
  config: CacheConfig,
  key: string,
): CacheItemMeta | undefined {
  try {
    const item = localStorage.getItem(`${config.storageKey}_${key}`);
    if (item === null) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(item);
    if (!isValidCacheItemMeta(parsed)) {
      logger.warn(`跳过损坏的localStorage缓存项: ${key}`);
      return undefined;
    }
    return parsed;
  } catch (error) {
    logger.warn("从localStorage加载缓存项失败", error);
    return undefined;
  }
}

/**
 * 保存缓存项到LocalStorage
 */
export function saveItemToLocalStorage(
  config: CacheConfig,
  key: string,
  item: CacheItemMeta,
): void {
  try {
    localStorage.setItem(`${config.storageKey}_${key}`, JSON.stringify(item));
  } catch (error) {
    logger.warn("保存缓存项到localStorage失败", error);
  }
}

/**
 * 从LocalStorage删除缓存项
 */
export function deleteItemFromLocalStorage(config: CacheConfig, key: string): void {
  try {
    localStorage.removeItem(`${config.storageKey}_${key}`);
  } catch (error) {
    logger.warn("从localStorage删除缓存项失败", error);
  }
}

/**
 * 清空LocalStorage中的所有缓存
 */
export function clearLocalStorage(config: CacheConfig): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(`${config.storageKey}_`) === true) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => {
      localStorage.removeItem(key);
    });
  } catch (error) {
    logger.warn("清除localStorage失败", error);
  }
}
