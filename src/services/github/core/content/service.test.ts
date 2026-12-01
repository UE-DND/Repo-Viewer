import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { GitHubContent } from "@/types";
import { createAbortError } from "@/utils/network/abort";

const {
  axiosGetMock,
  getCurrentProxyServiceMock,
  getAvailableProxyServicesMock,
  markProxyServiceFailedMock,
  markProxyServiceSucceededMock,
  applyProxyToUrlMock,
  handleApiErrorMock,
  isStaticDataModeMock,
  staticGetContentsMock,
  getStaticSnapshotIdMock,
} = vi.hoisted(() => ({
  axiosGetMock: vi.fn(),
  getCurrentProxyServiceMock: vi.fn(() => "https://proxy.example.com"),
  getAvailableProxyServicesMock: vi.fn(() => ["https://proxy.example.com"]),
  markProxyServiceFailedMock: vi.fn(),
  markProxyServiceSucceededMock: vi.fn(),
  applyProxyToUrlMock: vi.fn(
    (url: string, proxyUrl: string) => `${proxyUrl}/${url.replace(/^https?:\/\//u, "")}`,
  ),
  handleApiErrorMock: vi.fn((error: Response) => new Error(`HTTP ${error.status.toString()}`)),
  isStaticDataModeMock: vi.fn(() => false),
  staticGetContentsMock: vi.fn<() => Promise<GitHubContent[]>>(async () => []),
  getStaticSnapshotIdMock: vi.fn(async () => "snapshot-1"),
}));

vi.mock("@/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config")>();
  return {
    ...actual,
    isStaticDataMode: isStaticDataModeMock,
  };
});

vi.mock("../../providers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../providers")>();
  return {
    ...actual,
    getStaticSnapshotId: getStaticSnapshotIdMock,
    staticDataProvider: {
      ...actual.staticDataProvider,
      getContents: staticGetContentsMock,
    },
  };
});

vi.mock("axios", () => ({
  default: {
    get: axiosGetMock,
  },
}));

vi.mock("@/utils/logging/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../config/ProxyForceManager", () => ({
  getForceServerProxy: vi.fn(() => false),
}));

vi.mock("../Auth", () => ({
  getAuthHeaders: vi.fn(() => ({ Authorization: "Bearer test-token" })),
  handleApiError: handleApiErrorMock,
}));

vi.mock("../Config", () => ({
  getApiUrl: vi.fn((path: string, branch: string) => `https://api.example.com/${branch}/${path}`),
  getCurrentBranch: vi.fn(() => "main"),
}));

vi.mock("../../schemas/apiSchemas", () => ({
  safeValidateGitHubContentsResponse: vi.fn((data: unknown) => ({ success: true, data })),
}));

vi.mock("../../schemas/dataTransformers", () => ({
  filterAndNormalizeGitHubContents: vi.fn((data: unknown) => data),
  transformGitHubContentsResponse: vi.fn((data: unknown) => data),
}));

vi.mock("../../proxy/ProxyService", () => ({
  getCurrentProxyService: getCurrentProxyServiceMock,
  getAvailableProxyServices: getAvailableProxyServicesMock,
  markProxyServiceFailed: markProxyServiceFailedMock,
  markProxyServiceSucceeded: markProxyServiceSucceededMock,
}));

vi.mock("../../proxy/ProxyUrlTransformer", () => ({
  ProxyUrlTransformer: {
    applyProxyToUrl: applyProxyToUrlMock,
  },
}));

vi.mock("./cacheState", () => ({
  ensureCacheInitialized: vi.fn(async () => {}),
  getCachedDirectoryContents: vi.fn<(key: string) => Promise<GitHubContent[] | null>>(
    async () => null,
  ),
  getCachedFileContent: vi.fn<(key: string) => Promise<string | null>>(async () => null),
  isCacheAvailable: vi.fn(() => false),
  storeDirectoryContents: vi.fn(async () => {}),
  storeFileContent: vi.fn<(key: string, content: string) => Promise<void>>(async () => {}),
}));

vi.mock("./cacheKeys", () => ({
  buildContentsCacheKey: vi.fn((path: string, branch: string) => `${branch}:${path}`),
}));

vi.mock("./hydrationStore", () => ({
  consumeHydratedDirectory: vi.fn(async () => null),
  consumeHydratedFile: vi.fn(async () => null),
  hydrateInitialContent: vi.fn(),
  INITIAL_CONTENT_EXCLUDE_FILES: [],
}));

if (typeof window === "undefined") {
  vi.stubGlobal("window", globalThis);
}

import { getForceServerProxy } from "../../config/ProxyForceManager";
import {
  getCachedDirectoryContents,
  getCachedFileContent,
  storeDirectoryContents,
  storeFileContent,
} from "./cacheState";
const { clearBatcherCache, getContents, getFileContent } = await import("./service");

describe("content service abort handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.stubGlobal("window", globalThis);
    clearBatcherCache();
    vi.mocked(getForceServerProxy).mockReturnValue(false);
    isStaticDataModeMock.mockReturnValue(false);
    getCurrentProxyServiceMock.mockReturnValue("https://proxy.example.com");
    getAvailableProxyServicesMock.mockReturnValue(["https://proxy.example.com"]);
    getStaticSnapshotIdMock.mockResolvedValue("snapshot-1");
    vi.mocked(getCachedDirectoryContents).mockResolvedValue(null);
    vi.mocked(getCachedFileContent).mockResolvedValue(null);
    vi.mocked(storeFileContent).mockResolvedValue(undefined);
    applyProxyToUrlMock.mockImplementation(
      (url: string, proxyUrl: string) => `${proxyUrl}/${url.replace(/^https?:\/\//u, "")}`,
    );
  });

  it("uses the requested branch for a directory instead of the selected branch", async () => {
    vi.mocked(getForceServerProxy).mockReturnValue(true);
    axiosGetMock.mockResolvedValueOnce({ data: [] });

    await expect(getContents("docs", undefined, { branch: "release/v2" })).resolves.toEqual([]);

    expect(getCachedDirectoryContents).toHaveBeenCalledWith("release/v2:docs");
    expect(axiosGetMock).toHaveBeenCalledWith(
      "/api/github?action=getContents&path=docs&branch=release%2Fv2",
      undefined,
    );
  });

  it("rejects a listing at the API entry limit for folder downloads", async () => {
    vi.mocked(getForceServerProxy).mockReturnValue(true);
    axiosGetMock.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, () => ({})) });

    await expect(getContents("docs", undefined, { archive: true })).rejects.toThrow("entry limit");
    expect(getCachedDirectoryContents).not.toHaveBeenCalled();
    expect(storeDirectoryContents).not.toHaveBeenCalled();
  });

  it("propagates abort to direct fetch requests", async () => {
    let fetchSignal: AbortSignal | null | undefined;
    let resolveFetchStarted: (() => void) | null = null;
    const fetchStarted = new Promise<void>((resolve) => {
      resolveFetchStarted = resolve;
    });
    const fetchMock = vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      fetchSignal = init?.signal;
      resolveFetchStarted?.();

      return new Promise<Response>((_, reject) => {
        fetchSignal?.addEventListener("abort", () => reject(createAbortError("Request aborted")), {
          once: true,
        });
      });
    });
    const controller = new AbortController();
    vi.stubGlobal("fetch", fetchMock);

    const promise = getContents("docs", controller.signal);
    await fetchStarted;
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchSignal?.aborted).toBe(true);
  });

  it("propagates abort to server proxy axios requests", async () => {
    vi.mocked(getForceServerProxy).mockReturnValue(true);
    const controller = new AbortController();
    let resolveAxiosStarted: (() => void) | null = null;
    const axiosStarted = new Promise<void>((resolve) => {
      resolveAxiosStarted = resolve;
    });

    axiosGetMock.mockImplementationOnce(async (_url, config) => {
      const signal = config?.signal as AbortSignal | undefined;
      resolveAxiosStarted?.();

      return new Promise((_, reject) => {
        signal?.addEventListener(
          "abort",
          () =>
            reject(
              Object.assign(new Error("canceled"), {
                name: "CanceledError",
                code: "ERR_CANCELED",
              }),
            ),
          { once: true },
        );
      });
    });

    const promise = getContents("docs", controller.signal);
    await axiosStarted;
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(axiosGetMock).toHaveBeenCalledWith(
      "/api/github?action=getContents&path=docs&branch=main",
      {
        signal: controller.signal,
      },
    );
  });

  it("propagates abort to file content fetch requests", async () => {
    let fetchSignal: AbortSignal | null | undefined;
    let resolveFetchStarted: (() => void) | null = null;
    const fetchStarted = new Promise<void>((resolve) => {
      resolveFetchStarted = resolve;
    });
    const fetchMock = vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      fetchSignal = init?.signal;
      resolveFetchStarted?.();

      return new Promise<Response>((_, reject) => {
        fetchSignal?.addEventListener("abort", () => reject(createAbortError("Request aborted")), {
          once: true,
        });
      });
    });
    const controller = new AbortController();
    vi.stubGlobal("fetch", fetchMock);

    const promise = getFileContent(
      "https://raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
      controller.signal,
    );
    await fetchStarted;
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchSignal?.aborted).toBe(true);
  });

  it("routes API errors through handleApiError for token rotation", async () => {
    handleApiErrorMock.mockClear();
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      headers: new Headers(),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getFileContent("https://raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md"),
    ).rejects.toThrow("获取文件内容失败");

    expect(handleApiErrorMock).toHaveBeenCalledTimes(1);
    expect(handleApiErrorMock.mock.calls[0]?.[0].status).toBe(401);
  });

  it("prefers direct proxy URL for file content requests", async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => "proxy content",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const content = await getFileContent(
      "https://raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
    );

    expect(content).toBe("proxy content");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://proxy.example.com/raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
    );
  });

  it("falls back to server API when direct proxy request fails in force mode", async () => {
    vi.mocked(getForceServerProxy).mockReturnValue(true);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => "fallback content",
      });
    vi.stubGlobal("fetch", fetchMock);

    const content = await getFileContent(
      "https://raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
    );

    expect(content).toBe("fallback content");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://proxy.example.com/raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
    );
    expect(String(fetchMock.mock.calls[1]?.[0] ?? "")).toContain(
      "/api/github?action=getGitHubAsset&url=",
    );
  });

  it("uses staticDataProvider and leaves the API directory cache untouched", async () => {
    isStaticDataModeMock.mockReturnValue(true);
    const apiContents: GitHubContent[] = [
      {
        name: "old-api.txt",
        path: "old-api.txt",
        type: "file",
        sha: "old-api-sha",
        download_url: "https://raw.githubusercontent.com/test-owner/test-repo/main/old-api.txt",
      },
    ];
    vi.mocked(getCachedDirectoryContents).mockResolvedValue(apiContents);
    staticGetContentsMock.mockResolvedValueOnce([
      {
        name: "README.md",
        path: "README.md",
        type: "file",
        sha: "abc",
        download_url: "/static-repo/files/main/README.md",
        staticStorage: "bundled",
      },
    ]);

    const contents = await getContents("docs");

    expect(staticGetContentsMock).toHaveBeenCalledWith("docs", "main", undefined);
    expect(axiosGetMock).not.toHaveBeenCalled();
    expect(contents.map((item) => item.name)).toEqual(["README.md"]);
    expect(getCachedDirectoryContents).not.toHaveBeenCalled();
    expect(storeDirectoryContents).not.toHaveBeenCalled();

    isStaticDataModeMock.mockReturnValue(false);
    await expect(getContents("docs")).resolves.toEqual(apiContents);
  });

  it("isolates text caches by static snapshot when a remote URL stays unchanged", async () => {
    const fileUrl = "https://raw.githubusercontent.com/test-owner/test-repo/main/notes.txt";
    const cachedFiles = new Map([[`file:${fileUrl}`, "api text"]]);
    vi.mocked(getCachedFileContent).mockImplementation(async (key) => cachedFiles.get(key) ?? null);
    vi.mocked(storeFileContent).mockImplementation(async (key, content) => {
      cachedFiles.set(key, content);
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("snapshot one"))
      .mockResolvedValueOnce(new Response("snapshot two"));
    vi.stubGlobal("fetch", fetchMock);
    isStaticDataModeMock.mockReturnValue(true);

    await expect(getFileContent(fileUrl)).resolves.toBe("snapshot one");
    await expect(getFileContent(fileUrl)).resolves.toBe("snapshot one");
    getStaticSnapshotIdMock.mockResolvedValue("snapshot-2");
    await expect(getFileContent(fileUrl)).resolves.toBe("snapshot two");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    isStaticDataModeMock.mockReturnValue(false);
    await expect(getFileContent(fileUrl)).resolves.toBe("api text");
  });

  it("fetches bundled static files directly and falls back remote large files to raw.githubusercontent.com without /api/github", async () => {
    isStaticDataModeMock.mockReturnValue(true);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => "bundled markdown",
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        text: async () => "",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => "direct raw large file",
      });
    vi.stubGlobal("fetch", fetchMock);

    const bundledContent = await getFileContent("/static-repo/files/main/README.md");
    expect(bundledContent).toBe("bundled markdown");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/static-repo/files/main/README.md");

    const remoteUrl = "https://raw.githubusercontent.com/test-owner/test-repo/sha123/big.txt";
    const remoteContent = await getFileContent(remoteUrl);
    expect(remoteContent).toBe("direct raw large file");
    expect(markProxyServiceFailedMock).toHaveBeenCalledWith("https://proxy.example.com");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://proxy.example.com/raw.githubusercontent.com/test-owner/test-repo/sha123/big.txt",
    );
    expect(fetchMock.mock.calls[2]?.[0]).toBe(remoteUrl);
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/api/github"))).toBe(
      false,
    );
  });
});
