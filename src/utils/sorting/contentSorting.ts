import { pinyin } from "pinyin-pro";
import type { GitHubContent } from "@/types";

export function getSortKey(name: string): string {
  return /[\u4e00-\u9fa5]/u.test(name)
    ? pinyin(name, { toneType: "none", type: "array" }).join("").toLowerCase()
    : name.toLowerCase();
}

export function sortContentsByPinyin(contents: GitHubContent[]): GitHubContent[] {
  return contents.toSorted((a, b) => {
    if (a.type !== b.type) {
      return a.type === "dir" ? -1 : 1;
    }
    return getSortKey(a.name).localeCompare(getSortKey(b.name), "en", {
      numeric: true,
      sensitivity: "base",
    });
  });
}
