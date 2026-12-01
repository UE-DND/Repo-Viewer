import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const getProxyUrls = vi.hoisted(() => vi.fn(() => ["https://gh-proxy.com"]));

vi.mock("@/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config")>();
  return {
    ...actual,
    getProxyConfig: () => ({ urls: getProxyUrls(), recoveryTime: 60_000 }),
  };
});

import { getCurrentProxyService } from "./ProxyService";
import { proxyHealthManager } from "./ProxyHealthManager";
import { fetchResponseWithStaticHybridFallback } from "../core/content/remoteFetch";

describe("ProxyHealthManager", () => {
  beforeEach(() => {
    getProxyUrls.mockReturnValue(["https://gh-proxy.com"]);
    proxyHealthManager.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns empty string when every proxy is down", () => {
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");

    expect(proxyHealthManager.getBestProxy()).toBe("");
    expect(getCurrentProxyService()).toBe("");
  });

  it("allows retrying a down proxy after the recovery window", () => {
    vi.useFakeTimers();
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");

    vi.advanceTimersByTime(61_000);

    expect(proxyHealthManager.getBestProxy()).toBe("https://gh-proxy.com");
  });

  it("re-promotes a proxy to healthy after a successful request", () => {
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    proxyHealthManager.recordFailure("https://gh-proxy.com");
    expect(proxyHealthManager.getBestProxy()).toBe("");

    proxyHealthManager.recordSuccess("https://gh-proxy.com");

    expect(proxyHealthManager.getBestProxy()).toBe("https://gh-proxy.com");
  });

  it("tries the next available proxy even when the failed proxy still ranks first", async () => {
    const first = "https://proxy-a.example";
    const backup = "https://proxy-b.example";
    getProxyUrls.mockReturnValue([first, backup]);
    proxyHealthManager.reset();
    proxyHealthManager.recordFailure(backup);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response("file from backup"));
    vi.stubGlobal("fetch", fetchMock);

    const path = "raw.githubusercontent.com/owner/repo/main/file.txt";
    const response = await fetchResponseWithStaticHybridFallback(`https://${path}`);

    await expect(response.text()).resolves.toBe("file from backup");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${first}/${path}`,
      `${backup}/${path}`,
    ]);
  });
});
