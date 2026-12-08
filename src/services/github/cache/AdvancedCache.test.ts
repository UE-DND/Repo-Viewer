import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CacheConfig, CacheItemMeta } from "./CacheTypes";

const {
  initIndexedDBMock,
  loadAllFromIndexedDBMock,
  loadItemFromIndexedDBMock,
  deleteItemFromIndexedDBMock,
  deleteDatabaseMock,
  loggerWarnMock,
} = vi.hoisted(() => ({
  initIndexedDBMock: vi.fn(),
  loadAllFromIndexedDBMock: vi.fn(),
  loadItemFromIndexedDBMock: vi.fn(),
  deleteItemFromIndexedDBMock: vi.fn(async () => {}),
  deleteDatabaseMock: vi.fn(async () => {}),
  loggerWarnMock: vi.fn(),
}));

vi.mock("@/utils/logging/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: loggerWarnMock,
    error: vi.fn(),
  },
}));

vi.mock("./CachePersistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./CachePersistence")>();
  return {
    ...actual,
    initIndexedDB: initIndexedDBMock,
    loadAllFromIndexedDB: loadAllFromIndexedDBMock,
    loadItemFromIndexedDB: loadItemFromIndexedDBMock,
    deleteItemFromIndexedDB: deleteItemFromIndexedDBMock,
    deleteDatabase: deleteDatabaseMock,
  };
});

import { AdvancedCache } from "./AdvancedCache";

const TEST_CONFIG: CacheConfig = {
  defaultTTL: 60_000,
  maxTTL: 300_000,
  minTTL: 10_000,
  enableAdaptiveTTL: true,
  frequentAccessThreshold: 3,
  frequentAccessMultiplier: 2,
  maxSize: 50,
  memoryPressureThreshold: 0.9,
  enablePersistence: true,
  useIndexedDB: true,
  storageKey: "test_cache",
};

describe("AdvancedCache corrupt persistence handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("indexedDB", {});
    initIndexedDBMock.mockResolvedValue({ close: vi.fn() } as unknown as IDBDatabase);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("skips corrupt IndexedDB entries without wiping valid cached records", async () => {
    const now = Date.now();
    const validMeta: CacheItemMeta = {
      value: [{ name: "README.md", path: "README.md", type: "file" }],
      timestamp: now,
      accessCount: 1,
      lastAccess: now,
    };

    loadAllFromIndexedDBMock.mockResolvedValueOnce([
      { key: "corrupt:null", data: null, timestamp: now },
      { key: "corrupt:partial", data: { value: "x" }, timestamp: now },
      { key: "dir:main:", data: validMeta, timestamp: now },
    ]);

    const cache = new AdvancedCache<string, unknown>(TEST_CONFIG);
    await cache.initializePersistence();

    expect(deleteDatabaseMock).not.toHaveBeenCalled();
    expect(loggerWarnMock).toHaveBeenCalledTimes(2);
    await expect(cache.get("dir:main:")).resolves.toEqual(validMeta.value);
    loadItemFromIndexedDBMock.mockResolvedValueOnce(undefined);
    await expect(cache.get("corrupt:null")).resolves.toBeUndefined();
  });
});
