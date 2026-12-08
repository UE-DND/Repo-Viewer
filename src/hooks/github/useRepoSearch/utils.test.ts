import { describe, expect, it } from "vite-plus/test";
import type { RepoSearchApiItem, RepoSearchCodeItem } from "./types";
import { mergeSearchResults, sanitizeExtensions } from "./utils";

const codeItem = (path: string): RepoSearchCodeItem => ({
  branch: "main",
  path,
  name: path.split("/").pop() ?? path,
  sha: "code-sha",
  source: "code-search",
});

const treesItem = (path: string, branch: string): RepoSearchApiItem =>
  ({
    path,
    name: path.split("/").pop() ?? path,
    sha: `${branch}-sha`,
    type: "file",
    source: "github-api",
    branch,
  }) as RepoSearchApiItem;

describe("useRepoSearch utils", () => {
  it("sanitizeExtensions 会去除点号、去重并转小写", () => {
    expect(sanitizeExtensions([".TS", "ts", "py", ".PY"])).toEqual(["ts", "py"]);
    expect(sanitizeExtensions([" md "])).toEqual(["md"]);
    expect(sanitizeExtensions([".", ""])).toEqual([]);
  });

  it("默认分支的同名文件以 Code Search 结果优先去重", () => {
    const result = mergeSearchResults(
      [codeItem("src/util.ts")],
      [treesItem("src/util.ts", "main")],
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.source).toBe("code-search");
  });

  it("非默认分支的同名文件不被 Code Search 结果误杀", () => {
    const result = mergeSearchResults(
      [codeItem("src/util.ts")],
      [treesItem("src/util.ts", "develop")],
    );

    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({ branch: "develop", source: "github-api" });
  });

  it("无 Code Search 结果时保留全部 Trees 结果", () => {
    const result = mergeSearchResults([], [treesItem("a.ts", "main"), treesItem("b.ts", "main")]);

    expect(result).toHaveLength(2);
  });

  it("不同非默认分支的同路径文件各自保留", () => {
    const result = mergeSearchResults(
      [codeItem("src/util.ts")],
      [treesItem("src/util.ts", "develop"), treesItem("src/util.ts", "release")],
    );

    expect(result).toHaveLength(3);
  });
});
