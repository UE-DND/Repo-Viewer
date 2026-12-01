import { describe, expect, it } from "vite-plus/test";
import { resolveDocumentLink } from "./linkNavigation";

const route = { branch: "dev/stable", path: "docs", preview: "README.md" };

describe("resolveDocumentLink", () => {
  it("preserves the current preview and decodes its heading link", () => {
    expect(resolveDocumentLink("#%E6%A0%87%E9%A2%98", "docs/README.md", route)).toEqual({
      kind: "repo",
      target: { ...route, anchor: "标题" },
    });
  });

  it("resolves cross-directory links and leaves entry type for the repository", () => {
    expect(resolveDocumentLink("../guide.v2/README#usage", "docs/README.md", route)).toEqual({
      kind: "repo",
      target: {
        path: "guide.v2",
        branch: "dev/stable",
        entry: "guide.v2/README",
        anchor: "usage",
      },
    });
  });

  it("uses the repository root for absolute paths and decodes each name once", () => {
    expect(resolveDocumentLink("/Bibliography%2520notes.md", "docs/README.md", route)).toEqual({
      kind: "repo",
      target: {
        path: "",
        branch: "dev/stable",
        entry: "Bibliography%20notes.md",
      },
    });
  });

  it("keeps external links actionable and avoids misinterpreting unavailable anchors", () => {
    expect(resolveDocumentLink("https://example.org/docs", "docs/README.md", route)).toEqual({
      kind: "external",
      href: "https://example.org/docs",
    });
    expect(resolveDocumentLink("#invalid%xx", "docs/README.md", route)).toEqual({
      kind: "invalid",
    });
  });
});
