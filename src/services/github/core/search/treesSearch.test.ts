import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createAbortError } from "@/utils/network/abort";

vi.mock("@/utils/logging/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("./trees", () => ({
  getBranchTreeListing: vi.fn(),
}));

vi.mock("../content/service", () => ({
  getContents: vi.fn(),
}));

import { searchBranchWithTreesApi, searchMultipleBranchesWithTreesApi } from "./treesSearch";
import { getBranchTreeListing } from "./trees";

const mockedGetBranchTree = vi.mocked(getBranchTreeListing);

describe("searchMultipleBranchesWithTreesApi", () => {
  beforeEach(() => {
    mockedGetBranchTree.mockReset();
  });

  it("applies all extension filters in Trees API fallback", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        { path: "docs/readme.md", type: "blob", sha: "1", url: "https://example.com/1" },
        { path: "src/readme.ts", type: "blob", sha: "2", url: "https://example.com/2" },
        { path: "src/readme.js", type: "blob", sha: "3", url: "https://example.com/3" },
        { path: "docs/guide.md", type: "blob", sha: "4", url: "https://example.com/4" },
      ],
    });

    const results = await searchMultipleBranchesWithTreesApi("readme", ["main"], "", ["md", ".TS"]);

    expect(results).toHaveLength(1);
    expect(results[0]?.results.map((item) => item.path)).toEqual([
      "docs/readme.md",
      "src/readme.ts",
    ]);
  });

  it("keeps single-extension filtering behavior compatible", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        { path: "src/component.tsx", type: "blob", sha: "1", url: "https://example.com/1" },
        { path: "src/component.ts", type: "blob", sha: "2", url: "https://example.com/2" },
      ],
    });

    const results = await searchMultipleBranchesWithTreesApi("component", ["main"], "", "tsx");

    expect(results[0]?.results.map((item) => item.path)).toEqual(["src/component.tsx"]);
  });

  it("forwards abort signals to branch tree loading", async () => {
    const controller = new AbortController();
    mockedGetBranchTree.mockImplementation(async (_branch, signal) => {
      expect(signal).toBe(controller.signal);
      throw createAbortError("Request aborted");
    });

    await expect(
      searchMultipleBranchesWithTreesApi("component", ["main"], "", "tsx", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("does not return files from sibling directories with matching path prefix", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        { path: "src/components/Button.tsx", type: "blob", sha: "1", url: "https://example.com/1" },
        {
          path: "src/components-v2/Button.tsx",
          type: "blob",
          sha: "2",
          url: "https://example.com/2",
        },
      ],
    });

    const results = await searchMultipleBranchesWithTreesApi("Button", ["main"], "src/components");

    expect(results[0]?.results.map((item) => item.path)).toEqual(["src/components/Button.tsx"]);
  });

  it("supports search terms containing path segments", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        {
          path: "src/components/button/index.tsx",
          type: "blob",
          sha: "1",
          url: "https://example.com/1",
        },
      ],
    });

    const results = await searchMultipleBranchesWithTreesApi("button/index", ["main"]);

    expect(results[0]?.results.map((item) => item.path)).toEqual([
      "src/components/button/index.tsx",
    ]);
  });

  it("URL-encodes branch and path segments in result links", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        {
          path: "docs/指南#v1.md",
          type: "blob",
          sha: "1",
          url: "https://example.com/1",
        },
      ],
    });

    const results = await searchMultipleBranchesWithTreesApi("指南", ["main"]);

    const item = results[0]?.results[0];
    expect(item).toBeDefined();
    expect(item?.download_url?.endsWith(`/main/docs/${encodeURIComponent("指南#v1.md")}`)).toBe(
      true,
    );
    expect(item?.html_url?.endsWith(`/blob/main/docs/${encodeURIComponent("指南#v1.md")}`)).toBe(
      true,
    );
    expect(item?.download_url).not.toContain("#");
  });
  it("reports truncated results and excludes folders that differ only by capitalization", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: true,
      tree: [
        { path: "docs/guide.md", type: "blob" },
        { path: "Docs/guide.md", type: "blob" },
      ],
    });
    const result = await searchBranchWithTreesApi("guide", "main", "docs");
    expect(result.truncated).toBe(true);
    expect(result.items.map((item) => item.path)).toEqual(["docs/guide.md"]);
  });

  it("distinguishes an unavailable tree from an empty result", async () => {
    mockedGetBranchTree.mockResolvedValue(null);
    await expect(searchBranchWithTreesApi("guide", "main")).rejects.toThrow(
      "Branch tree unavailable",
    );
  });
});
