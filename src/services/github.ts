/**
 * GitHub 服务模块
 *
 * 提供分组导出，以满足不同的使用场景。
 */

import axios from "axios";

import { getGithubConfig, isStaticDataMode } from "@/config";

import * as ContentServiceModule from "./github/core/content/service";
import { hydrateInitialContent } from "./github/core/content/hydrationStore";
import { staticDataProvider } from "./github/providers";
import type { RepoMetadata } from "./github/providers";
import {
  markProxyServiceFailed as proxyMarkProxyServiceFailed,
  markProxyServiceSucceeded as proxyMarkProxyServiceSucceeded,
  getCurrentProxyService as proxyGetCurrentProxyService,
  transformImageUrl as proxyTransformImageUrl,
} from "./github/proxy/ProxyService";

type SearchServiceModule = typeof import("./github/core/search");
type ClearCachesModule = typeof import("./github/cache/clearCaches");

interface ServerRepoConfigResponse {
  status?: "success" | "error";
  data?: {
    repoOwner?: string;
    repoName?: string;
    repoBranch?: string;
  };
}

async function getRepoInfo(): Promise<RepoMetadata> {
  if (isStaticDataMode()) {
    return staticDataProvider.getRepoInfo();
  }

  const response = await axios.get<ServerRepoConfigResponse>("/api/github?action=getConfig");
  if (response.data.status !== "success" || response.data.data === undefined) {
    throw new Error("Invalid repository configuration response");
  }

  const { repoOwner = "", repoName = "", repoBranch } = response.data.data;
  if (repoOwner === "" || repoName === "") {
    throw new Error("Repository configuration is missing on server");
  }

  return {
    repoOwner,
    repoName,
    repoBranch:
      repoBranch !== undefined && repoBranch !== "" ? repoBranch : getGithubConfig().repoBranch,
  };
}

/**
 * 分组导出
 *
 * @example
 * ```typescript
 * import { GitHub } from '@/services/github';
 *
 * const contents = await GitHub.Content.getContents(path);
 * ```
 */
export const GitHub = {
  Repo: {
    getRepoInfo,
  },

  Content: {
    getContents: ContentServiceModule.getContents,
    getFileContent: ContentServiceModule.getFileContent,
    hydrate: hydrateInitialContent,
  },

  Search: {
    searchCode: (...args: Parameters<SearchServiceModule["searchCodeWithApi"]>) =>
      import("./github/core/search").then(async ({ searchCodeWithApi }) => {
        const { items } = await searchCodeWithApi(...args);
        return items;
      }),
  },

  Branch: {
    resolveHeadSha: (branch: string, signal?: AbortSignal) =>
      import("./github/core/search/trees").then(({ resolveBranchHeadSha }) =>
        resolveBranchHeadSha(branch, signal),
      ),
  },

  Cache: {
    clearCache: (...args: Parameters<ClearCachesModule["clearCaches"]>) =>
      import("./github/cache/clearCaches").then(({ clearCaches }) => clearCaches(...args)),
  },

  Proxy: {
    markProxyServiceFailed: proxyMarkProxyServiceFailed,
    markProxyServiceSucceeded: proxyMarkProxyServiceSucceeded,
    getCurrentProxyService: proxyGetCurrentProxyService,
    transformImageUrl: proxyTransformImageUrl,
  },
} as const;
