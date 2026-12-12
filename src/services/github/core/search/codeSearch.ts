import axios from "axios";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { logger } from "@/utils/logging/logger";
import { createAbortError, isAbortError } from "@/utils/network/abort";
import { buildGitHubRawUrl, buildGitHubWebUrl } from "../../providers";

export interface CodeSearchOptions {
  keyword: string;
  branch: string;
  pathPrefix?: string;
  extensions?: string[];
  limit?: number;
  signal?: AbortSignal;
}

export interface CodeSearchResultItem {
  branch: string;
  path: string;
  name: string;
  extension?: string;
  snippet?: string;
  htmlUrl?: string;
  downloadUrl?: string;
  sha?: string;
}

interface ServerCodeSearchResponse {
  status: string;
  data?: {
    totalCount?: number;
    incompleteResults?: boolean;
    items?: Array<{
      name?: string;
      path?: string;
      sha?: string;
      htmlUrl?: string;
      textMatches?: { fragment: string }[];
    }>;
  };
}

export async function searchCodeWithApi(
  options: CodeSearchOptions,
): Promise<{ items: CodeSearchResultItem[]; incomplete: boolean }> {
  const keyword = options.keyword.trim();
  if (isStaticDataMode() || keyword.length === 0) {
    return { items: [], incomplete: false };
  }

  const { repoOwner, repoName } = getGithubConfig();
  const params = new URLSearchParams({
    action: "searchCode",
    keyword,
    limit: String(options.limit ?? 100),
  });
  const pathPrefix = options.pathPrefix?.trim() ?? "";
  if (pathPrefix.length > 0) {
    params.set("pathPrefix", pathPrefix);
  }
  const extensions = (options.extensions ?? [])
    .map((e) => e.trim().toLowerCase().replace(/^\./, ""))
    .filter(Boolean);
  if (extensions.length > 0) {
    params.set("extensions", extensions.join(","));
  }

  try {
    const { data: payload } = await axios.get<ServerCodeSearchResponse>(
      `/api/github?${params.toString()}`,
      options.signal !== undefined ? { signal: options.signal } : undefined,
    );
    if (payload.status !== "success" || !Array.isArray(payload.data?.items)) {
      throw new Error("Code Search 响应格式错误");
    }

    const safeBranch = options.branch.trim();
    const items: CodeSearchResultItem[] = [];
    for (const item of payload.data.items) {
      const path = item.path ?? "";
      if (path.length === 0) {
        continue;
      }
      const fallbackName = path.slice(path.lastIndexOf("/") + 1);
      const name = item.name !== undefined && item.name.length > 0 ? item.name : fallbackName;
      const dot = fallbackName.lastIndexOf(".");
      const extension =
        dot > 0 && dot < fallbackName.length - 1 ? fallbackName.slice(dot + 1).toLowerCase() : "";
      const snippet = item.textMatches?.[0]?.fragment.replace(/\s+/g, " ").trim().slice(0, 180);

      items.push({
        branch: safeBranch,
        path,
        name,
        ...(extension !== "" ? { extension } : {}),
        ...(item.sha !== undefined && item.sha !== "" ? { sha: item.sha } : {}),
        ...(snippet !== undefined && snippet !== "" ? { snippet } : {}),
        htmlUrl: buildGitHubWebUrl(repoOwner, repoName, safeBranch, path, "blob"),
        downloadUrl: buildGitHubRawUrl(repoOwner, repoName, safeBranch, path),
      });
    }

    return {
      items,
      incomplete:
        payload.data.incompleteResults === true ||
        (payload.data.totalCount ?? 0) > payload.data.items.length,
    };
  } catch (error) {
    const cause = error instanceof Error ? error : new Error(String(error));
    if (isAbortError(cause)) {
      throw createAbortError("Request aborted");
    }
    logger.error("Code Search 搜索失败:", cause);
    throw new Error(`Code Search 搜索失败: ${cause.message}`);
  }
}
