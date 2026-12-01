import { afterEach, describe, expect, it, vi } from "vite-plus/test";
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

describe("ConfigLoader static mode defaults", () => {
  afterEach(() => {
    vi.restoreAllMocks();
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
      VITE_DATA_MODE: "static",
      VITE_DOWNLOAD_PROXY_URL: "https://custom-proxy.example",
    });

    const config = loader.loadConfig();

    expect(config.data.mode).toBe("static");
    expect(config.proxy.urls).toEqual(["https://custom-proxy.example"]);
  });

  it("keeps default proxies enabled in api mode", () => {
    const loader = new ConfigLoader();
    vi.spyOn(loader, "getEnvSource").mockReturnValue({
      DATA_MODE: "api",
    });

    const config = loader.loadConfig();

    expect(config.data.mode).toBe("api");
    expect(config.proxy.urls.length).toBeGreaterThan(0);
  });
});
