const README_NAMES = ["readme.md", "readme.markdown", "readme.mdown"];

export function findDirectoryReadme<T extends { name: string; type: string }>(
  entries: readonly T[],
  allowedFileTypes: readonly string[] = [],
): T | undefined {
  let match: T | undefined;
  let matchRank = README_NAMES.length;

  for (const entry of entries) {
    if (entry.type !== "file") {
      continue;
    }

    const name = entry.name.toLowerCase();
    const rank = README_NAMES.indexOf(name);
    if (
      rank === -1 ||
      (allowedFileTypes.length > 0 && !allowedFileTypes.includes(name.slice("readme.".length)))
    ) {
      continue;
    }

    // GitHub's response and the rendered list may order files differently.
    if (
      match === undefined ||
      rank < matchRank ||
      (rank === matchRank && entry.name < match.name)
    ) {
      match = entry;
      matchRank = rank;
    }
  }

  return match;
}
