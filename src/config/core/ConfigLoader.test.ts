import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ConfigLoader, parseProxyUrls } from "./ConfigLoader";

describe("parseProxyUrls", () => {
  it("splits comma-separated URLs and trims whitespace", () => {
    expect(parseProxyUrls(" https://a.com , https://b.com ")).toEqual([
      "https://a.com",
      "https://b.com",
    ]);
  });

  it("filters empty segments", () => {
    expect(parseProxyUrls("https://a.com,, ,https://b.com")).toEqual([
      "https://a.com",
      "https://b.com",
    ]);
  });

  it("returns an empty array for blank or disabled proxy keywords", () => {
    expect(parseProxyUrls("   ")).toEqual([]);
    expect(parseProxyUrls("none")).toEqual([]);
    expect(parseProxyUrls("DIRECT")).toEqual([]);
    expect(parseProxyUrls("off")).toEqual([]);
  });
});

describe("ConfigLoader defaults and overrides", () => {
  beforeEach(() => {
    for (const key of [
      "GITHUB_REPO",
      "DATA_MODE",
      "DOWNLOAD_PROXY_URL",
      "MAX_TEXT_PREVIEW_SIZE",
      "STATIC_BASE_PATH",
      "HOMEPAGE_ALLOWED_FOLDERS",
      "HOMEPAGE_ALLOWED_FILETYPES",
      "HIDE_DOWNLOAD_FOLDERS",
      "LOG_LEVEL",
    ]) {
      vi.stubEnv(key, undefined);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("disables default proxies in static mode and reads the text preview limit", () => {
    const loader = new ConfigLoader();
    vi.spyOn(loader, "getEnvSource").mockReturnValue({
      DATA_MODE: "static",
      MAX_TEXT_PREVIEW_SIZE: "12MB",
    });

    const config = loader.loadConfig();

    expect(config.data.mode).toBe("static");
    expect(config.data.staticBasePath).toBe("/static-repo");
    expect(config.data.maxTextPreviewBytes).toBe(12 * 1024 * 1024);
    expect(config.proxy.urls).toEqual([]);
  });

  it("respects explicit proxy overrides in static mode", () => {
    const loader = new ConfigLoader();
    vi.spyOn(loader, "getEnvSource").mockReturnValue({
      DATA_MODE: "static",
      DOWNLOAD_PROXY_URL: "https://custom-proxy.example",
    });

    const config = loader.loadConfig();

    expect(config.data.mode).toBe("static");
    expect(config.proxy.urls).toEqual(["https://custom-proxy.example"]);
  });

  it("keeps default proxies enabled in api mode and derives filter activation from lists", () => {
    const loader = new ConfigLoader();
    vi.spyOn(loader, "getEnvSource").mockReturnValue({
      GITHUB_REPO: "octo/demo@release/v1",
      DATA_MODE: "api",
      HOMEPAGE_ALLOWED_FOLDERS: "docs, src",
      HIDE_DOWNLOAD_FOLDERS: "dist",
      LOG_LEVEL: "warn",
    });

    const config = loader.loadConfig();

    expect(config.github).toEqual({
      repoOwner: "octo",
      repoName: "demo",
      repoBranch: "release/v1",
    });
    expect(config.data.mode).toBe("api");
    expect(config.proxy.urls.length).toBeGreaterThan(0);
    expect(config.features.homepageFilter.enabled).toBe(true);
    expect(config.features.homepageFilter.allowedFolders).toEqual(["docs", "src"]);
    expect(config.features.hideDownload.enabled).toBe(true);
    expect(config.features.hideDownload.hiddenFolders).toEqual(["dist"]);
    expect(config.logging.level).toBe("warn");
  });
});
