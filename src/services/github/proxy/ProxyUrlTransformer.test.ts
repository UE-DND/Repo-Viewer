import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ResolvedAssetLocation } from "../providers";

const { isStaticDataModeMock, resolveAssetUrlMock } = vi.hoisted(() => ({
  isStaticDataModeMock: vi.fn(() => false),
  resolveAssetUrlMock: vi.fn<() => ResolvedAssetLocation | null>(() => null),
}));

vi.mock("@/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config")>();
  return {
    ...actual,
    getGithubConfig: () => ({ repoOwner: "o", repoName: "r", repoBranch: "main" }),
    getRuntimeConfig: () => ({ isDev: false }),
    isStaticDataMode: isStaticDataModeMock,
    getDataConfig: () => ({
      mode: isStaticDataModeMock() ? "static" : "api",
      staticBasePath: "/static-repo",
      maxTextPreviewBytes: 10 * 1024 * 1024,
    }),
  };
});

vi.mock("../providers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../providers")>();
  return {
    ...actual,
    staticDataProvider: {
      ...actual.staticDataProvider,
      resolveAssetUrl: resolveAssetUrlMock,
    },
  };
});

vi.mock("../core/Config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../core/Config")>();
  return {
    ...actual,
    GITHUB_REPO_BRANCH: "main",
  };
});

import { ProxyUrlTransformer } from "./ProxyUrlTransformer";

describe("ProxyUrlTransformer.applyProxyToUrl", () => {
  beforeEach(() => {
    isStaticDataModeMock.mockReturnValue(false);
    resolveAssetUrlMock.mockReset();
    resolveAssetUrlMock.mockReturnValue(null);
  });
  it("encodes CJK path segments", () => {
    const result = ProxyUrlTransformer.applyProxyToUrl(
      "https://raw.githubusercontent.com/o/r/main/图片.png",
      "https://gh-proxy.com",
    );
    expect(result).toBe(
      "https://gh-proxy.com/raw.githubusercontent.com/o/r/main/%E5%9B%BE%E7%89%87.png",
    );
  });

  it("preserves query strings when encoding special characters", () => {
    const result = ProxyUrlTransformer.applyProxyToUrl(
      "https://raw.githubusercontent.com/o/r/main/pic.svg?sanitize=true",
      "https://gh-proxy.com",
    );
    expect(result).toBe(
      "https://gh-proxy.com/raw.githubusercontent.com/o/r/main/pic.svg?sanitize=true",
    );
  });

  it("preserves query strings and fragments with CJK paths", () => {
    const result = ProxyUrlTransformer.applyProxyToUrl(
      "https://raw.githubusercontent.com/o/r/main/图.svg?raw=true#sec",
      "https://gh-proxy.com",
    );
    expect(result).toBe(
      "https://gh-proxy.com/raw.githubusercontent.com/o/r/main/%E5%9B%BE.svg?raw=true#sec",
    );
  });
});

describe("ProxyUrlTransformer.transformImageUrl in static mode", () => {
  beforeEach(() => {
    isStaticDataModeMock.mockReturnValue(true);
    resolveAssetUrlMock.mockReset();
  });

  it("passes through same-origin bundled static asset URLs without rewriting", () => {
    const result = ProxyUrlTransformer.transformImageUrl(
      "/static-repo/files/main/.github/assets/dark.png",
      "README.md",
      (url) => `https://proxy.example/${url}`,
    );
    expect(result).toBe("/static-repo/files/main/.github/assets/dark.png");
  });

  it("resolves relative markdown image assets to bundled static paths or remote URLs", () => {
    resolveAssetUrlMock.mockReturnValueOnce({
      url: "/static-repo/files/main/.github/assets/dark.png",
      storage: "bundled",
    });

    const bundledResult = ProxyUrlTransformer.transformImageUrl(
      ".github/assets/dark.png",
      "README.md",
      (url) => `https://proxy.example/${url}`,
    );
    expect(bundledResult).toBe("/static-repo/files/main/.github/assets/dark.png");

    resolveAssetUrlMock.mockReturnValueOnce({
      url: "https://raw.githubusercontent.com/o/r/sha123/docs/huge.png",
      storage: "remote",
    });

    const remoteResult = ProxyUrlTransformer.transformImageUrl(
      "./huge.png",
      "docs/guide.md",
      (url) => url,
    );
    expect(remoteResult).toBe("https://raw.githubusercontent.com/o/r/sha123/docs/huge.png");
  });

  it("treats relative paths starting with http or containing github.com as repository assets", () => {
    resolveAssetUrlMock.mockReturnValueOnce({
      url: "/static-repo/files/main/docs/http-diagram.png",
      storage: "bundled",
    });

    const httpPrefixed = ProxyUrlTransformer.transformImageUrl(
      "http-diagram.png",
      "docs/guide.md",
      (url) => `https://proxy.example/${url}`,
    );
    expect(httpPrefixed).toBe("/static-repo/files/main/docs/http-diagram.png");
    expect(resolveAssetUrlMock).toHaveBeenCalledWith("docs/http-diagram.png", expect.any(String));

    resolveAssetUrlMock.mockReturnValueOnce({
      url: "/static-repo/files/main/docs/github.com/logo.png",
      storage: "bundled",
    });

    const githubSubdir = ProxyUrlTransformer.transformImageUrl(
      "github.com/logo.png",
      "docs/guide.md",
      (url) => `https://proxy.example/${url}`,
    );
    expect(githubSubdir).toBe("/static-repo/files/main/docs/github.com/logo.png");
    expect(resolveAssetUrlMock).toHaveBeenCalledWith(
      "docs/github.com/logo.png",
      expect.any(String),
    );
  });
});
