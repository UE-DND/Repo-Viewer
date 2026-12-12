import type { GitHubContent } from "@/types";
import { throwIfAborted } from "@/utils/network/abort";
import { buildGitHubRawUrl, buildGitHubWebUrl } from "../../providers";
import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from "../Config";
import { getBranchTreeListing } from "./trees";

type FileTypeFilter = string | string[] | undefined;

export async function searchBranchWithTreesApi(
  searchTerm: string,
  branch: string,
  pathPrefix = "",
  fileTypeFilter?: FileTypeFilter,
  signal?: AbortSignal,
): Promise<{ items: GitHubContent[]; truncated: boolean }> {
  throwIfAborted(signal);

  const listing = await getBranchTreeListing(branch, signal);
  if (listing === null) {
    throw new Error("Branch tree unavailable");
  }

  const normalizedTerm = searchTerm.trim().toLowerCase();
  const normalizedPrefix = pathPrefix.replace(/\/+$/u, "");
  const extFilters = new Set(
    (Array.isArray(fileTypeFilter) ? fileTypeFilter : [fileTypeFilter])
      .map((v) => v?.trim().toLowerCase().replace(/^\./, "") ?? "")
      .filter(Boolean),
  );

  const items: GitHubContent[] = [];
  for (const item of listing.tree) {
    if (item.type !== "blob") {
      continue;
    }
    const itemPath = item.path ?? "";
    if (!itemPath.toLowerCase().includes(normalizedTerm)) {
      continue;
    }
    if (normalizedPrefix !== "" && !itemPath.startsWith(`${normalizedPrefix}/`)) {
      continue;
    }

    const fileName = itemPath.slice(itemPath.lastIndexOf("/") + 1);
    if (extFilters.size > 0) {
      const dot = fileName.lastIndexOf(".");
      if (!extFilters.has(dot !== -1 ? fileName.slice(dot + 1).toLowerCase() : "")) {
        continue;
      }
    }

    items.push({
      name: fileName,
      path: itemPath,
      type: "file",
      sha: item.sha ?? "",
      url: item.url ?? "",
      html_url:
        item.htmlUrl ?? buildGitHubWebUrl(GITHUB_REPO_OWNER, GITHUB_REPO_NAME, branch, itemPath),
      download_url:
        item.downloadUrl !== undefined
          ? item.downloadUrl
          : buildGitHubRawUrl(GITHUB_REPO_OWNER, GITHUB_REPO_NAME, branch, itemPath),
      ...(item.staticStorage !== undefined ? { staticStorage: item.staticStorage } : {}),
      ...(item.size !== undefined ? { size: item.size } : {}),
    });
  }

  return { items, truncated: listing.truncated };
}
