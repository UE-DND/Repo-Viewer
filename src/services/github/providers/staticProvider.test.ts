import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { StaticBranchTreePayload, StaticRepoManifest } from "@/types";

vi.mock("@/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config")>();
  return {
    ...actual,
    getDataConfig: () => ({
      mode: "static",
      staticBasePath: "/static-repo",
      maxTextPreviewBytes: 10 * 1024 * 1024,
    }),
  };
});

import { clearStaticDataProviderCache, staticDataProvider } from "./staticProvider";

const SAMPLE_MANIFEST: StaticRepoManifest = {
  version: 1,
  generatedAt: "2026-12-01T00:00:00.000Z",
  source: "local-git",
  maxFileSize: 2 * 1024 * 1024,
  repo: {
    owner: "UE-DND",
    name: "Repo-Viewer",
    defaultBranch: "master",
  },
  branches: {
    dev: {
      branchKey: "dev",
      commitSha: "devsha",
      treePath: "/static-repo/branches/dev/tree.json",
      fileCount: 1,
      bundledCount: 1,
      remoteCount: 0,
      lfsCount: 0,
      bundledBytes: 100,
    },
    master: {
      branchKey: "master",
      commitSha: "mastersha",
      treePath: "/static-repo/branches/master/tree.json",
      fileCount: 4,
      bundledCount: 2,
      remoteCount: 1,
      lfsCount: 1,
      bundledBytes: 200,
    },
  },
};

const MASTER_TREE: StaticBranchTreePayload = {
  version: 1,
  generatedAt: "2026-12-01T00:00:00.000Z",
  branch: "master",
  branchKey: "master",
  commitSha: "mastersha",
  entries: [
    { name: ".github", path: ".github", type: "dir", sha: "d1" },
    { name: "assets", path: ".github/assets", type: "dir", sha: "d2" },
    {
      name: "dark.png",
      path: ".github/assets/dark.png",
      type: "file",
      sha: "f1",
      size: 100,
      storage: "bundled",
      downloadPath: "/static-repo/files/master/.github/assets/dark.png",
    },
    { name: "docs", path: "docs", type: "dir", sha: "d3" },
    {
      name: "guide.md",
      path: "docs/guide.md",
      type: "file",
      sha: "f2",
      size: 100,
      storage: "bundled",
      downloadPath: "/static-repo/files/master/docs/guide.md",
    },
    {
      name: "C# 指南.md",
      path: "docs/C# 指南.md",
      type: "file",
      sha: "f5",
      size: 120,
      storage: "bundled",
      downloadPath: "/static-repo/files/master/docs/C# 指南.md",
    },
    {
      name: "video.mp4",
      path: "docs/video.mp4",
      type: "file",
      sha: "f3",
      size: 50_000_000,
      storage: "remote",
      remoteUrl: "https://raw.githubusercontent.com/UE-DND/Repo-Viewer/mastersha/docs/video.mp4",
    },
    {
      name: "weights.bin",
      path: "docs/weights.bin",
      type: "file",
      sha: "f4",
      size: 99_000_000,
      storage: "lfs",
      remoteUrl: "https://raw.githubusercontent.com/UE-DND/Repo-Viewer/master/docs/weights.bin",
    },
  ],
};

describe("staticDataProvider", () => {
  beforeEach(() => {
    clearStaticDataProviderCache();
    vi.unstubAllGlobals();
  });

  it("browses the manifest's default branch and includes dot-prefixed entries", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "/static-repo/manifest.json") {
        return { ok: true, status: 200, statusText: "OK", json: async () => SAMPLE_MANIFEST };
      }
      if (url === "/static-repo/branches/master/tree.json") {
        return Response.json({
          ...MASTER_TREE,
          entries: [
            ...MASTER_TREE.entries,
            { name: ".gitignore", path: ".gitignore", type: "file", sha: "f6" },
            { name: ".notes.txt", path: ".github/.notes.txt", type: "file", sha: "f7" },
            { name: ".gitkeep", path: "docs/.gitkeep", type: "file", sha: "f8" },
            { name: "empty", path: "empty", type: "dir", sha: "d4" },
          ],
        });
      }
      return { ok: false, status: 404, statusText: "Not Found" };
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(staticDataProvider.getRepoInfo()).resolves.toEqual({
      repoOwner: "UE-DND",
      repoName: "Repo-Viewer",
      repoBranch: "master",
    });
    await expect(staticDataProvider.getBranchTree("dev")).resolves.toBeNull();
    await expect(staticDataProvider.getContents("", "dev")).rejects.toThrow(
      "静态快照只提供默认分支",
    );

    const rootContents = await staticDataProvider.getContents("");
    expect(rootContents.map((item) => item.name)).toEqual([
      ".github",
      "docs",
      ".gitignore",
      "empty",
    ]);
    await expect(staticDataProvider.getContents("empty")).resolves.toEqual([]);
    await expect(staticDataProvider.getContents("missing")).rejects.toThrow("目录不存在: missing");
    const githubContents = await staticDataProvider.getContents(".github", "master");
    expect(githubContents.map((item) => item.name)).toEqual(["assets", ".notes.txt"]);

    const docsContents = await staticDataProvider.getContents("docs", "master");
    expect(docsContents).toHaveLength(4);
    expect(docsContents.find((i) => i.name === "guide.md")?.download_url).toBe(
      "/static-repo/files/master/docs/guide.md",
    );
    expect(docsContents.find((i) => i.name === "C# 指南.md")?.download_url).toBe(
      "/static-repo/files/master/docs/C%23%20%E6%8C%87%E5%8D%97.md",
    );
    expect(docsContents.find((i) => i.name === "video.mp4")?.staticStorage).toBe("remote");
    expect(docsContents.find((i) => i.name === "weights.bin")?.staticStorage).toBe("lfs");

    expect(staticDataProvider.resolveAssetUrl(".github/assets/dark.png", "master")).toEqual({
      url: "/static-repo/files/master/.github/assets/dark.png",
      storage: "bundled",
    });

    const treeItems = await staticDataProvider.getBranchTree("master");
    expect(treeItems?.some((item) => item.path === "docs/guide.md" && item.type === "blob")).toBe(
      true,
    );
    expect(fetchMock.mock.calls).toEqual([
      ["/static-repo/manifest.json", { method: "GET", cache: "no-cache" }],
      ["/static-repo/branches/master/tree.json", { method: "GET" }],
    ]);

    staticDataProvider.clearCache();
    expect(staticDataProvider.resolveAssetUrl(".github/assets/dark.png", "master")).toBeNull();
  });

  it("fails manifest loading when the default branch is absent and accepts a corrected manifest", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          ...SAMPLE_MANIFEST,
          repo: { ...SAMPLE_MANIFEST.repo, defaultBranch: "main" },
        }),
      )
      .mockResolvedValueOnce(Response.json(SAMPLE_MANIFEST));
    vi.stubGlobal("fetch", fetchMock);

    await expect(staticDataProvider.getRepoInfo()).rejects.toThrow("manifest.json");
    await expect(staticDataProvider.getRepoInfo()).resolves.toMatchObject({ repoBranch: "master" });
  });

  it("rejects mismatched branch trees and retries the manifest's opaque path", async () => {
    const treePath = "/static-repo/branches/snapshot-20261201/master/tree.json";
    const manifest = {
      ...SAMPLE_MANIFEST,
      branches: { master: { ...SAMPLE_MANIFEST.branches["master"], treePath } },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(manifest))
      .mockResolvedValueOnce(
        Response.json({ ...MASTER_TREE, generatedAt: "2026-11-30T00:00:00.000Z" }),
      )
      .mockResolvedValueOnce(Response.json({ ...MASTER_TREE, branch: "dev" }))
      .mockResolvedValueOnce(Response.json({ ...MASTER_TREE, branchKey: "dev" }))
      .mockResolvedValueOnce(Response.json({ ...MASTER_TREE, commitSha: "previous-sha" }))
      .mockResolvedValueOnce(Response.json(MASTER_TREE));
    vi.stubGlobal("fetch", fetchMock);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(staticDataProvider.getContents("docs", "master")).rejects.toThrow(
        "静态分支索引与快照清单不匹配",
      );
    }
    await expect(staticDataProvider.getContents("docs", "master")).resolves.toHaveLength(4);
    expect(fetchMock.mock.calls.slice(1).map(([url]) => url)).toEqual(
      Array<string>(5).fill(treePath),
    );
  });

  it("keeps requests started before a cache clear out of the new snapshot cache", async () => {
    const root = "/static-repo";
    const manifestPath = `${root}/manifest.json`;
    const oldTreePath = `${root}/branches/snapshot-1/master/tree.json`;
    const newTreePath = `${root}/branches/snapshot-2/master/tree.json`;
    const generatedAt = "2026-12-02T00:00:00.000Z";
    const oldTreeStarted = Promise.withResolvers<void>();
    const oldTreeResponse = Promise.withResolvers<Response>();
    const manifestRequested = vi
      .fn()
      .mockReturnValueOnce({
        ...SAMPLE_MANIFEST,
        branches: { master: { ...SAMPLE_MANIFEST.branches["master"], treePath: oldTreePath } },
      })
      .mockReturnValueOnce({
        ...SAMPLE_MANIFEST,
        generatedAt,
        branches: { master: { ...SAMPLE_MANIFEST.branches["master"], treePath: newTreePath } },
      });
    const fetchMock = vi.fn(async (url: string) => {
      if (url === manifestPath) {
        return Response.json(manifestRequested());
      }
      if (url === oldTreePath) {
        oldTreeStarted.resolve();
        return oldTreeResponse.promise;
      }
      if (url === newTreePath) {
        return Response.json({ ...MASTER_TREE, generatedAt, entries: [] });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const oldRequest = staticDataProvider.getContents("docs", "master");
    await oldTreeStarted.promise;
    staticDataProvider.clearCache();
    await expect(staticDataProvider.getContents("", "master")).resolves.toEqual([]);
    oldTreeResponse.resolve(Response.json(MASTER_TREE));
    await expect(oldRequest).resolves.toHaveLength(4);

    await expect(staticDataProvider.getContents("", "master")).resolves.toEqual([]);
    expect(staticDataProvider.resolveAssetUrl("docs/guide.md", "master")).toBeNull();
    expect(manifestRequested).toHaveBeenCalledTimes(2);
  });
});
