import type { GitHubContent } from "@/types";
import { sortContentsByPinyin } from "@/utils/sorting/contentSorting";

export interface HomepageFilterConfig {
  enabled: boolean;
  allowedFolders: string[];
  allowedFileTypes: string[];
}

export function processContents(
  contents: GitHubContent[],
  isHomepage: boolean,
  filterConfig: HomepageFilterConfig,
): GitHubContent[] {
  const sorted = sortContentsByPinyin(contents);
  if (!isHomepage || !filterConfig.enabled) {
    return sorted;
  }
  return sorted.filter((item) => {
    if (item.type === "dir") {
      return (
        filterConfig.allowedFolders.length === 0 || filterConfig.allowedFolders.includes(item.name)
      );
    }
    if (filterConfig.allowedFileTypes.length === 0) {
      return true;
    }
    const ext = item.name.slice(item.name.lastIndexOf(".") + 1).toLowerCase();
    return ext !== "" && filterConfig.allowedFileTypes.includes(ext);
  });
}
