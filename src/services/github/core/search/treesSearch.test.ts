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

import { searchBranchWithTreesApi } from "./treesSearch";
import { getBranchTreeListing } from "./trees";

const mockedGetBranchTree = vi.mocked(getBranchTreeListing);

describe("searchBranchWithTreesApi", () => {
  beforeEach(() => {
    mockedGetBranchTree.mockReset();
  });

  it("applies all extension filters", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        { path: "docs/readme.md", type: "blob", sha: "1", url: "https://example.com/1" },
        { path: "src/readme.ts", type: "blob", sha: "2", url: "https://example.com/2" },
        { path: "src/readme.js", type: "blob", sha: "3", url: "https://example.com/3" },
        { path: "docs/guide.md", type: "blob", sha: "4", url: "https://example.com/4" },
      ],
    });

    const { items } = await searchBranchWithTreesApi("readme", "main", "", ["md", ".TS"]);

    expect(items.map((item) => item.path)).toEqual(["docs/readme.md", "src/readme.ts"]);
  });

  it("keeps single-extension filtering behavior compatible", async () => {
    mockedGetBranchTree.mockResolvedValue({
      truncated: false,
      tree: [
        { path: "src/component.tsx", type: "blob", sha: "1", url: "https://example.com/1" },
        { path: "src/component.ts", type: "blob", sha: "2", url: "https://example.com/2" },
      ],
    });

    const { items } = await searchBranchWithTreesApi("component", "main", "", "tsx");

    expect(items.map((item) => item.path)).toEqual(["src/component.tsx"]);
  });

  it("forwards abort signals to branch tree loading", async () => {
    const controller = new AbortController();
    mockedGetBranchTree.mockImplementation(async (_branch, signal) => {
      expect(signal).toBe(controller.signal);
      throw createAbortError("Request aborted");
    });

    await expect(
      searchBranchWithTreesApi("component", "main", "", "tsx", controller.signal),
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

    const { items } = await searchBranchWithTreesApi("Button", "main", "src/components");

    expect(items.map((item) => item.path)).toEqual(["src/components/Button.tsx"]);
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

    const { items } = await searchBranchWithTreesApi("button/index", "main");

    expect(items.map((item) => item.path)).toEqual(["src/components/button/index.tsx"]);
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

    const branch = "release/文档";
    const { items } = await searchBranchWithTreesApi("指南", branch);

    const item = items[0];
    const suffix = `/release/${encodeURIComponent("文档")}/docs/${encodeURIComponent("指南#v1.md")}`;
    expect(mockedGetBranchTree).toHaveBeenCalledWith(branch, undefined);
    expect(item?.download_url?.endsWith(suffix)).toBe(true);
    expect(item?.html_url?.endsWith(`/blob${suffix}`)).toBe(true);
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
