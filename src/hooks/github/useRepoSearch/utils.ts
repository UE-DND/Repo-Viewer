import type { RepoSearchApiItem, RepoSearchCodeItem, RepoSearchItem } from "./types";

export function sanitizeExtensions(extensions: string[] | string): string[] {
  const values = Array.isArray(extensions) ? extensions : [extensions];
  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const rawValue of values) {
    const trimmed = rawValue.trim().toLowerCase();
    if (trimmed.length === 0) {
      continue;
    }
    const extension = trimmed.startsWith(".") ? trimmed.slice(1) : trimmed;
    if (extension.length === 0 || seen.has(extension)) {
      continue;
    }
    seen.add(extension);
    normalized.push(extension);
  }

  return normalized;
}

export function mergeSearchResults(
  codeItems: RepoSearchCodeItem[],
  treesItems: RepoSearchApiItem[],
): RepoSearchItem[] {
  const seen = new Set(codeItems.map((item) => JSON.stringify([item.branch, item.path])));

  return [
    ...codeItems,
    ...treesItems.filter((item) => !seen.has(JSON.stringify([item.branch, item.path]))),
  ];
}
