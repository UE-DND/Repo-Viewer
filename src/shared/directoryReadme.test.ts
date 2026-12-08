import { describe, expect, it } from "vite-plus/test";
import { findDirectoryReadme } from "./directoryReadme";

describe("findDirectoryReadme", () => {
  const notes = { name: "0-README-notes.md", type: "file" };
  const markdown = { name: "README.MaRkDoWn", type: "file" };
  const md = { name: "README.md", type: "file" };
  const entries = [notes, markdown, md];

  it("selects the same README regardless of listing order", () => {
    expect(findDirectoryReadme(entries)).toBe(md);
    expect(findDirectoryReadme(entries.toReversed())).toBe(md);
  });

  it("uses an allowed README extension and ignores adjacent notes and directories", () => {
    expect(findDirectoryReadme(entries, ["markdown"])).toBe(markdown);
    expect(findDirectoryReadme([notes, { name: "README.md", type: "dir" }])).toBeUndefined();
  });
});
