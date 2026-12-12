import { logger } from "@/utils/logging/logger";
import { AdvancedCache } from "./AdvancedCache";
import type { CacheConfig } from "./CachePersistence";

const BASE_CACHE_CONFIG: Omit<CacheConfig, "defaultTTL" | "storageKey"> = {
  maxTTL: 60 * 60 * 1000,
  minTTL: 30 * 1000,
  enableAdaptiveTTL: true,
  frequentAccessThreshold: 3,
  frequentAccessMultiplier: 3,
  maxSize: 100,
  memoryPressureThreshold: 0.8,
  enablePersistence: true,
  useIndexedDB: true,
};

const CONTENT_CACHE_CONFIG: CacheConfig = {
  ...BASE_CACHE_CONFIG,
  defaultTTL: 10 * 60 * 1000,
  storageKey: "repo_viewer_content_cache_v2",
};

const FILE_CACHE_CONFIG: CacheConfig = {
  ...BASE_CACHE_CONFIG,
  defaultTTL: 30 * 60 * 1000,
  maxTTL: 2 * 60 * 60 * 1000,
  storageKey: "repo_viewer_file_cache_v2",
};

class CacheManagerImpl {
  private contentCache: AdvancedCache<string, unknown> | null = null;
  private fileCache: AdvancedCache<string, string> | null = null;
  private initialized = false;
  private initializationPromise: Promise<void> | null = null;

  public initialize(): Promise<void> {
    if (this.initialized) {
      return Promise.resolve();
    }
    this.initializationPromise ??= this.initializeImpl().finally(() => {
      this.initializationPromise = null;
    });
    return this.initializationPromise;
  }

  private async initializeImpl(): Promise<void> {
    const contentCache = new AdvancedCache<string, unknown>(CONTENT_CACHE_CONFIG);
    const fileCache = new AdvancedCache<string, string>(FILE_CACHE_CONFIG);
    await Promise.all([contentCache.initializePersistence(), fileCache.initializePersistence()]);
    this.contentCache = contentCache;
    this.fileCache = fileCache;
    this.initialized = true;
  }

  public getContentCache(): AdvancedCache<string, unknown> {
    return (this.contentCache ??= new AdvancedCache<string, unknown>(CONTENT_CACHE_CONFIG));
  }

  public getFileCache(): AdvancedCache<string, string> {
    return (this.fileCache ??= new AdvancedCache<string, string>(FILE_CACHE_CONFIG));
  }

  public async clearAllCaches(): Promise<void> {
    await Promise.all([this.contentCache?.clear(), this.fileCache?.clear()]);
    logger.info("已清除所有API缓存");
  }
}

export const CacheManager = new CacheManagerImpl();
