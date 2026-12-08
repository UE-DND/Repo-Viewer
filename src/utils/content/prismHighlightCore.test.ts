import { describe, expect, it } from "vite-plus/test";
import { highlightContent } from "./prismHighlightCore";

describe("prismHighlightCore", () => {
  it("falls back to escaped text when no language is available", () => {
    expect(highlightContent("<div>", null)).toEqual(["&lt;div&gt;"]);
  });

  it("keeps literal angle brackets from affecting later highlighted lines", () => {
    expect(highlightContent(">\nword\n", "toml")).toEqual(["&gt;", "word", "\u00A0"]);
  });
});
