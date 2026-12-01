/**
 * 本地文件搜索模块
 *
 * 使用 Git Trees API 进行多分支文件搜索。
 *
 * @module search/treesSearch
 */

import type { GitHubContent } from "@/types";
import { createAbortError } from "@/utils/network/abort";

import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from "../Config";

type FileTypeFilter = string | string[] | undefined;

function normalizeFileTypeFilters(fileTypeFilter: FileTypeFilter): Set<string> {
  const values = Array.isArray(fileTypeFilter) ? fileTypeFilter : [fileTypeFilter];
  const normalized = new Set<string>();

  for (const value of values) {
    const trimmed = value?.trim().toLowerCase();
    if (trimmed === undefined || trimmed === "") {
      continue;
    }

    normalized.add(trimmed.startsWith(".") ? trimmed.slice(1) : trimmed);
  }

  return normalized;
}

/**
 * 使用 Trees API 在多个分支中搜索
 */
export async function searchMultipleBranchesWithTreesApi(
  searchTerm: string,
  branches: string[],
  pathPrefix = "",
  fileTypeFilter?: FileTypeFilter,
  signal?: AbortSignal,
): Promise<{ branch: string; results: GitHubContent[] }[]> {
  if (signal?.aborted === true) {
    throw createAbortError("Request aborted");
  }

  const searchPromises = branches.map(async (branch) => ({
    branch,
    results: (
      await searchBranchWithTreesApi(searchTerm, branch, pathPrefix, fileTypeFilter, signal)
    ).items,
  }));

  return Promise.all(searchPromises);
}

/**
 * 在单个分支中使用 Trees API 搜索
 */
export async function searchBranchWithTreesApi(
  searchTerm: string,
  branch: string,
  pathPrefix = "",
  fileTypeFilter?: FileTypeFilter,
  signal?: AbortSignal,
): Promise<{ items: GitHubContent[]; truncated: boolean }> {
  if (signal?.aborted === true) {
    throw createAbortError("Request aborted");
  }

  const { getBranchTreeListing } = await import("./trees");
  const listing = await getBranchTreeListing(branch, signal);
  if (listing === null) {
    throw new Error("Branch tree unavailable");
  }

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const normalizedPrefix = pathPrefix.replace(/\/+$/u, "");
  const normalizedFileTypeFilters = normalizeFileTypeFilters(fileTypeFilter);

  const results: GitHubContent[] = [];

  for (const item of listing.tree) {
    if (item.type !== "blob") {
      continue;
    }

    const itemPath = item.path ?? "";
    const fileName = itemPath.includes("/")
      ? itemPath.slice(itemPath.lastIndexOf("/") + 1)
      : itemPath;

    if (!itemPath.toLowerCase().includes(normalizedSearchTerm)) {
      continue;
    }

    if (normalizedPrefix !== "" && !itemPath.startsWith(`${normalizedPrefix}/`)) {
      continue;
    }

    if (normalizedFileTypeFilters.size > 0) {
      const ext = fileName.includes(".")
        ? fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase()
        : "";
      if (!normalizedFileTypeFilters.has(ext)) {
        continue;
      }
    }

    const safeBranchSegments = branch.split("/").map(encodeURIComponent).join("/");
    const normalizedPath = itemPath.replace(/^\/+/u, "");
    const encodedPath = normalizedPath.split("/").map(encodeURIComponent).join("/");

    const result: GitHubContent = {
      name: fileName,
      path: itemPath,
      type: "file",
      sha: item.sha ?? "",
      url: item.url ?? "",
      html_url:
        item.htmlUrl ??
        `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/blob/${safeBranchSegments}/${encodedPath}`,
      download_url:
        item.downloadUrl !== undefined
          ? item.downloadUrl
          : `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/${safeBranchSegments}/${encodedPath}`,
      ...(item.staticStorage !== undefined ? { staticStorage: item.staticStorage } : {}),
    };

    if (item.size !== undefined) {
      result.size = item.size;
    }

    results.push(result);
  }

  return { items: results, truncated: listing.truncated };
}
