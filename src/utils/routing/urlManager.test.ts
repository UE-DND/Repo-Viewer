import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  buildRepoHref,
  getPathFromUrl,
  getRepoHistoryOptions,
  getPreviewFromUrl,
  readRepoRoute,
  writeRepoRoute,
} from "./urlManager";

describe("urlManager special character handling flow", () => {
  let currentUrl: URL;
  let historyState: unknown = null;
  const globalObj = globalThis as unknown as { window: unknown };
  const originalWindow = globalObj.window;

  beforeEach(() => {
    currentUrl = new URL("http://localhost/");
    historyState = null;

    const mockWindow = {
      location: {
        get href() {
          return currentUrl.href;
        },
        get pathname() {
          return currentUrl.pathname;
        },
        get search() {
          return currentUrl.search;
        },
        get hash() {
          return currentUrl.hash;
        },
      },
      history: {
        get state() {
          return historyState;
        },
        pushState: (state: unknown, _title: string, url?: string | null) => {
          historyState = state;
          if (url) {
            currentUrl = new URL(url, currentUrl.href);
          }
        },
        replaceState: (state: unknown, _title: string, url?: string | null) => {
          historyState = state;
          if (url) {
            currentUrl = new URL(url, currentUrl.href);
          }
        },
      },
    };

    globalObj.window = mockWindow;
  });

  afterEach(() => {
    globalObj.window = originalWindow;
  });

  it("preserves path containing '#' when updating URL and reading it back", () => {
    const specialPath = "docs/C#/README.md";
    writeRepoRoute({ path: specialPath, branch: "main" }, "main");

    // Get back the path from window.location
    const parsedPath = getPathFromUrl();
    expect(parsedPath).toBe(specialPath);
  });

  it("preserves path containing '?' when updating URL and reading it back", () => {
    const specialPath = "faq/what?why.md";
    writeRepoRoute({ path: specialPath, branch: "main" }, "main");

    const parsedPath = getPathFromUrl();
    expect(parsedPath).toBe(specialPath);
  });

  it("preserves preview parameter when path contains '#'", () => {
    const specialPath = "docs/C#";
    writeRepoRoute({ path: specialPath, preview: "README.md", branch: "main" }, "main");

    const parsedPath = getPathFromUrl();
    const parsedPreview = getPreviewFromUrl();

    expect(parsedPath).toBe(specialPath);
    expect(parsedPreview).toBe("README.md");
  });

  it("restores branch, preview, and heading links on non-root deployments", () => {
    const route = {
      path: "docs/a?b",
      branch: "dev/release",
      preview: "File %23.md",
      anchor: "配置",
    };
    const href = buildRepoHref(route, "main", "/Repo-Viewer/");
    expect(href).toBe(
      "/Repo-Viewer/docs/a%3Fb?branch=dev%2Frelease&anchor=%E9%85%8D%E7%BD%AE#preview=File%20%2523.md",
    );
    currentUrl = new URL(href.slice("/Repo-Viewer".length), currentUrl);
    expect(readRepoRoute("main")).toEqual(route);
  });

  it("honors legacy history branch and an ordinary hash anchor", () => {
    currentUrl = new URL("/docs#%E6%A0%87%E9%A2%98", currentUrl);
    historyState = { path: "docs", branch: "legacy/branch" };
    expect(readRepoRoute("main")).toEqual({
      path: "docs",
      branch: "legacy/branch",
      anchor: "标题",
    });
  });

  it("supports a linked entry with an unclassified path", () => {
    currentUrl = new URL("/docs?entry=docs%2Fguide.v2", currentUrl);
    expect(readRepoRoute("main")).toEqual({ path: "docs", branch: "main", entry: "docs/guide.v2" });
  });
});

describe("repository navigation history", () => {
  const directory = { path: "docs", branch: "main" };
  const preview = { ...directory, preview: "README.md" };

  it("can return from a preview opened within the directory", () => {
    expect(getRepoHistoryOptions(directory, preview, false, false)).toEqual({
      replace: false,
      returnToDirectory: true,
    });
  });

  it("replaces another preview in the same folder but pushes a heading jump", () => {
    expect(
      getRepoHistoryOptions(preview, { ...preview, preview: "other.md" }, false, true),
    ).toEqual({
      replace: true,
      returnToDirectory: true,
    });
    expect(getRepoHistoryOptions(preview, { ...preview, anchor: "heading" }, false, true)).toEqual({
      replace: false,
      returnToDirectory: false,
    });
  });

  it("opens a cross-branch preview in its own entry", () => {
    expect(getRepoHistoryOptions(directory, { ...preview, branch: "dev" }, false, true)).toEqual({
      replace: false,
      returnToDirectory: false,
    });
  });

  it("canonicalizes an unclassified Markdown link without creating another entry", () => {
    expect(
      getRepoHistoryOptions({ ...directory, entry: "docs/README.md" }, preview, true, false),
    ).toEqual({
      replace: true,
      returnToDirectory: false,
    });
  });
});
