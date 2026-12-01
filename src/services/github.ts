/**
 * GitHub 服务模块
 *
 * 提供分组导出，以满足不同的使用场景。
 */

import axios from "axios";

import { getGithubConfig, isStaticDataMode } from "@/config";

import * as ContentServiceModule from "./github/core/content/service";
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

const loadSearchService = (() => {
  let modulePromise: Promise<SearchServiceModule> | null = null;
  return (): Promise<SearchServiceModule> => {
    modulePromise ??= import("./github/core/search");
    return modulePromise;
  };
})();

const loadClearCaches = (() => {
  let modulePromise: Promise<ClearCachesModule> | null = null;
  return (): Promise<ClearCachesModule> => {
    modulePromise ??= import("./github/cache/clearCaches");
    return modulePromise;
  };
})();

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

  const fallback = getGithubConfig();
  try {
    const response = await axios.get<ServerRepoConfigResponse>("/api/github?action=getConfig");
    if (response.data.status === "success") {
      const { repoOwner, repoName, repoBranch } = response.data.data ?? {};
      if (
        typeof repoOwner === "string" &&
        repoOwner.length > 0 &&
        typeof repoName === "string" &&
        repoName.length > 0
      ) {
        return {
          repoOwner,
          repoName,
          repoBranch:
            typeof repoBranch === "string" && repoBranch !== "" ? repoBranch : fallback.repoBranch,
        };
      }
    }
  } catch {
    // 回退到构建期环境变量配置
  }

  return {
    repoOwner: fallback.repoOwner,
    repoName: fallback.repoName,
    repoBranch: fallback.repoBranch,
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
    hydrate: ContentServiceModule.hydrateInitialContent,
  },

  Search: {
    searchCode: (...args: Parameters<SearchServiceModule["searchCodeWithApi"]>) =>
      loadSearchService().then(async ({ searchCodeWithApi }) => {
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
      loadClearCaches().then(({ clearCaches }) => clearCaches(...args)),
  },

  Proxy: {
    markProxyServiceFailed: proxyMarkProxyServiceFailed,
    markProxyServiceSucceeded: proxyMarkProxyServiceSucceeded,
    getCurrentProxyService: proxyGetCurrentProxyService,
    transformImageUrl: proxyTransformImageUrl,
  },
} as const;
