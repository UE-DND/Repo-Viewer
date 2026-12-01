import { describe, expect, it } from "vite-plus/test";
import {
  parseByteSize,
  parseGitLfsPointer,
  shouldExcludeStaticPath,
  toSafeBranchKey,
} from "./staticSnapshot";

describe("toSafeBranchKey", () => {
  it("keeps simple branch names unchanged", () => {
    expect(toSafeBranchKey("master")).toBe("master");
    expect(toSafeBranchKey("release-v1.2_0")).toBe("release-v1.2_0");
  });

  it("sanitizes slashes and special characters deterministically without percent encoding", () => {
    const keyA = toSafeBranchKey("feature/docs/v2");
    const keyB = toSafeBranchKey("feature/docs/v2");
    const keyC = toSafeBranchKey("feature-docs-v2");

    expect(keyA).toBe(keyB);
    expect(keyA).toMatch(/^feature-docs-v2~[0-9a-f]{8}$/u);
    expect(keyA).not.toContain("/");
    expect(keyA).not.toContain("%");
    expect(keyA).not.toBe(keyC);
  });

  it("keeps path keys distinct on case-insensitive filesystems and reserves the hashed namespace", () => {
    expect(toSafeBranchKey("Docs").toLowerCase()).not.toBe(toSafeBranchKey("docs"));
    const escaped = toSafeBranchKey("feature/docs");
    expect(toSafeBranchKey(escaped)).not.toBe(escaped);
  });
});

describe("parseByteSize", () => {
  it("parses byte units and falls back on invalid inputs", () => {
    expect(parseByteSize("0", 1024)).toBe(0);
    expect(parseByteSize("2MB", 0)).toBe(2 * 1024 * 1024);
    expect(parseByteSize("512 kb", 0)).toBe(512 * 1024);
    expect(parseByteSize("1.5GiB", 0)).toBe(Math.floor(1.5 * 1024 * 1024 * 1024));
    expect(parseByteSize("-5", 100)).toBe(100);
    expect(parseByteSize("0", 100, { min: 1 })).toBe(100);
    expect(parseByteSize("invalid", 2048)).toBe(2048);
  });
});

describe("parseGitLfsPointer", () => {
  it("detects valid Git LFS pointers and extracts real byte size", () => {
    const pointer = [
      "version https://git-lfs.github.com/spec/v1",
      "oid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393",
      "size 52428800",
      "",
    ].join("\n");

    expect(parseGitLfsPointer(pointer)).toEqual({
      oid: "4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393",
      size: 52428800,
    });
    expect(parseGitLfsPointer(new TextEncoder().encode(pointer))).toEqual({
      oid: "4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393",
      size: 52428800,
    });
  });

  it("returns null for regular files", () => {
    expect(parseGitLfsPointer("# Hello World\n")).toBeNull();
    expect(parseGitLfsPointer(new Uint8Array(0))).toBeNull();
  });
});

describe("shouldExcludeStaticPath", () => {
  it("excludes sensitive and generated directories while allowing safe assets", () => {
    expect(shouldExcludeStaticPath(".git/config")).toBe(true);
    expect(shouldExcludeStaticPath("packages/app/node_modules/pkg/index.js")).toBe(true);
    expect(shouldExcludeStaticPath(".env")).toBe(true);
    expect(shouldExcludeStaticPath(".env.local")).toBe(true);
    expect(shouldExcludeStaticPath("certs/private.pem")).toBe(true);
    expect(shouldExcludeStaticPath("public/static-repo/manifest.json")).toBe(true);
    expect(shouldExcludeStaticPath("public/initial-content/manifest.json")).toBe(true);
    expect(shouldExcludeStaticPath("../secret.txt")).toBe(true);

    expect(shouldExcludeStaticPath(".env.example")).toBe(false);
    expect(shouldExcludeStaticPath(".github/assets/dark.png")).toBe(false);
    expect(shouldExcludeStaticPath("docs/guide.md")).toBe(false);
  });

  it("applies custom prefix and glob exclude patterns", () => {
    const patterns = ["archive", "**/*.tmp", "drafts/*.md"];
    expect(shouldExcludeStaticPath("archive/old.zip", patterns)).toBe(true);
    expect(shouldExcludeStaticPath("docs/notes.tmp", patterns)).toBe(true);
    expect(shouldExcludeStaticPath("drafts/intro.md", patterns)).toBe(true);
    expect(shouldExcludeStaticPath("src/App.tsx", patterns)).toBe(false);
  });
});
