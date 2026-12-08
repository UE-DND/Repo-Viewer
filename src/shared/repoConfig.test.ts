import { describe, expect, it } from "vite-plus/test";
import {
  CONFIG_DEFAULTS,
  normalizeBaseUrl,
  parseByteSizeValue,
  parseLogLevel,
  parseRepoSpec,
  parseStaticSource,
  parseTokenList,
  resolvePublicAppConfig,
  resolveStaticBuildConfig,
  validateRepoViewerFileConfig,
} from "./repoConfig";

describe("parseByteSizeValue", () => {
  it("parses byte units and falls back on invalid inputs", () => {
    expect(parseByteSizeValue("0", 1024)).toBe(0);
    expect(parseByteSizeValue("2MB", 0)).toBe(2 * 1024 * 1024);
    expect(parseByteSizeValue("512 kb", 0)).toBe(512 * 1024);
    expect(parseByteSizeValue("1.5GiB", 0)).toBe(Math.floor(1.5 * 1024 * 1024 * 1024));
    expect(parseByteSizeValue("-5", 100)).toBe(100);
    expect(parseByteSizeValue("0", 100, { min: 1 })).toBe(100);
    expect(parseByteSizeValue("invalid", 2048)).toBe(2048);
  });
});

describe("parseRepoSpec", () => {
  it("parses owner/repo and owner/repo@branch specs", () => {
    expect(parseRepoSpec("UE-DND/Repo-Viewer")).toEqual({
      owner: "UE-DND",
      name: "Repo-Viewer",
    });
    expect(parseRepoSpec("UE-DND/Repo-Viewer@master")).toEqual({
      owner: "UE-DND",
      name: "Repo-Viewer",
      branch: "master",
    });
    expect(parseRepoSpec("UE-DND/Repo-Viewer@release/v2")).toEqual({
      owner: "UE-DND",
      name: "Repo-Viewer",
      branch: "release/v2",
    });
  });

  it("accepts full GitHub repository URLs and .git suffixes", () => {
    expect(parseRepoSpec("https://github.com/UE-DND/Repo-Viewer.git")).toEqual({
      owner: "UE-DND",
      name: "Repo-Viewer",
    });
    expect(parseRepoSpec("https://github.com/UE-DND/Repo-Viewer/@main")).toEqual({
      owner: "UE-DND",
      name: "Repo-Viewer",
      branch: "main",
    });
  });

  it("returns null for malformed specs", () => {
    expect(parseRepoSpec("")).toBeNull();
    expect(parseRepoSpec("only-owner")).toBeNull();
    expect(parseRepoSpec("owner/repo@")).toBeNull();
    expect(parseRepoSpec("a/b/c")).toBeNull();
    expect(parseRepoSpec("../evil")).toBeNull();
  });
});

describe("parseTokenList", () => {
  it("splits comma, space, and newline delimited tokens while filtering placeholders", () => {
    expect(
      parseTokenList("ghp_a, ghp_b\nghp_a  your_token_here\r\nmy_placeholder_val, ghp_c"),
    ).toEqual(["ghp_a", "ghp_b", "ghp_c"]);
    expect(parseTokenList(undefined)).toEqual([]);
  });
});

describe("parseStaticSource", () => {
  it("parses auto, remote, local, worktree, and path specs", () => {
    expect(parseStaticSource(undefined)).toEqual({ mode: "auto" });
    expect(parseStaticSource("auto")).toEqual({ mode: "auto" });
    expect(parseStaticSource("remote")).toEqual({ mode: "remote" });
    expect(parseStaticSource("local")).toEqual({ mode: "local", worktree: false });
    expect(parseStaticSource("worktree")).toEqual({ mode: "local", worktree: true });
    expect(parseStaticSource("./content")).toEqual({
      mode: "local",
      dir: "./content",
      worktree: false,
    });
    expect(parseStaticSource("local:../docs")).toEqual({
      mode: "local",
      dir: "../docs",
      worktree: false,
    });
    expect(parseStaticSource("worktree:./drafts")).toEqual({
      mode: "local",
      dir: "./drafts",
      worktree: true,
    });
  });
});

describe("parseLogLevel & normalizeBaseUrl", () => {
  it("normalizes log levels and base paths", () => {
    expect(parseLogLevel(undefined)).toBe("error");
    expect(parseLogLevel("SILENT")).toBe("silent");
    expect(parseLogLevel("warn")).toBe("warn");
    expect(parseLogLevel("debug")).toBe("debug");
    expect(parseLogLevel("unknown")).toBe("error");

    expect(normalizeBaseUrl(undefined)).toBe("/");
    expect(normalizeBaseUrl("/")).toBe("/");
    expect(normalizeBaseUrl("Repo-Viewer")).toBe("/Repo-Viewer/");
    expect(normalizeBaseUrl("/Repo-Viewer/")).toBe("/Repo-Viewer/");
  });
});

describe("validateRepoViewerFileConfig", () => {
  it("validates a well-formed config object", () => {
    const validated = validateRepoViewerFileConfig({
      $schema: "./repo-viewer.schema.json",
      repo: "alice/docs@main",
      site: {
        title: "Docs",
        keywords: ["docs", "kb"],
        footerLeftText: "Hello",
      },
      homepage: {
        allowedFolders: ["notes"],
        allowedFileTypes: ["md"],
      },
      download: {
        hideFolders: ["dist"],
      },
      preview: {
        maxTextSize: "8MB",
      },
      static: {
        maxFileSize: "5MB",
        remoteExtensions: ["pdf"],
        exclude: ["drafts/**"],
        remoteRefStrategy: "branch",
        basePath: "/snap",
      },
    });

    expect(validated.repo).toBe("alice/docs@main");
    expect(validated.static?.remoteRefStrategy).toBe("branch");
  });

  it("rejects unknown keys and invalid field values", () => {
    expect(() => validateRepoViewerFileConfig({ hompage: {} })).toThrow(
      'Unknown configuration key "hompage"',
    );
    expect(() => validateRepoViewerFileConfig({ repo: "bad-repo" })).toThrow('Invalid "repo"');
    expect(() => validateRepoViewerFileConfig({ static: { remoteRefStrategy: "tag" } })).toThrow(
      'Invalid "static.remoteRefStrategy"',
    );
  });
});

describe("resolvePublicAppConfig & resolveStaticBuildConfig", () => {
  it("applies precedence env > repo-viewer.config.json > defaults and derives filter flags", () => {
    const fileConfig = validateRepoViewerFileConfig({
      repo: "file-owner/file-repo@release",
      site: {
        title: "File Title",
        description: "File Desc",
        keywords: ["a", "b"],
      },
      homepage: {
        allowedFolders: ["docs"],
        allowedFileTypes: [".MD", "pdf"],
      },
      download: {
        hideFolders: ["dist"],
      },
      preview: {
        maxTextSize: "6MB",
      },
      static: {
        maxFileSize: "4MB",
        remoteExtensions: [".PDF", "mp4"],
        exclude: ["tmp/**"],
        remoteRefStrategy: "branch",
        basePath: "/custom-snap",
      },
    });

    const fromFileOnly = resolvePublicAppConfig({ env: {}, fileConfig });
    expect(fromFileOnly.github).toEqual({
      repoOwner: "file-owner",
      repoName: "file-repo",
      repoBranch: "release",
    });
    expect(fromFileOnly.site.title).toBe("File Title");
    expect(fromFileOnly.site.keywords).toBe("a, b");
    expect(fromFileOnly.features.homepageFilter).toEqual({
      enabled: true,
      allowedFolders: ["docs"],
      allowedFileTypes: ["md", "pdf"],
    });
    expect(fromFileOnly.features.hideDownload).toEqual({
      enabled: true,
      hiddenFolders: ["dist"],
    });
    expect(fromFileOnly.data.maxTextPreviewBytes).toBe(6 * 1024 * 1024);
    expect(fromFileOnly.data.staticBasePath).toBe("/custom-snap");

    const withEnvOverride = resolvePublicAppConfig({
      env: {
        GITHUB_REPO: "env-owner/env-repo",
        SITE_TITLE: "Env Title",
        HOMEPAGE_ALLOWED_FOLDERS: "guides,api",
        LOG_LEVEL: "debug",
      },
      fileConfig,
    });
    expect(withEnvOverride.github).toEqual({
      repoOwner: "env-owner",
      repoName: "env-repo",
      repoBranch: CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK,
    });
    expect(withEnvOverride.site.title).toBe("Env Title");
    expect(withEnvOverride.site.description).toBe("File Desc");
    expect(withEnvOverride.features.homepageFilter.allowedFolders).toEqual(["guides", "api"]);
    expect(withEnvOverride.logging.level).toBe("debug");

    const staticBuild = resolveStaticBuildConfig({
      env: {
        STATIC_MAX_FILE_SIZE: "0",
        STATIC_SOURCE: "worktree:./notes",
      },
      fileConfig,
    });
    expect(staticBuild.repo).toEqual({
      owner: "file-owner",
      name: "file-repo",
      branch: "release",
    });
    expect(staticBuild.maxFileSize).toBe(0);
    expect(staticBuild.source).toEqual({ mode: "local", dir: "./notes", worktree: true });
    expect(staticBuild.remoteExtensions).toEqual(["pdf", "mp4"]);
    expect(staticBuild.excludePatterns).toEqual(["tmp/**"]);
    expect(staticBuild.remoteRefStrategy).toBe("branch");
    expect(staticBuild.staticBasePath).toBe("/custom-snap");
  });

  it("keeps homepage and download filters disabled when lists are empty", () => {
    const config = resolvePublicAppConfig({ env: {} });
    expect(config.features.homepageFilter.enabled).toBe(false);
    expect(config.features.hideDownload.enabled).toBe(false);
    expect(config.logging.level).toBe("error");
  });

  it("disables download proxies for none, direct, and off keywords", () => {
    for (const value of ["none", "DIRECT", "off"]) {
      const config = resolvePublicAppConfig({ env: { DOWNLOAD_PROXY_URL: value } });
      expect(config.proxy.urls).toEqual([]);
    }
  });
});
