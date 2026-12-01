/**
 * GitHub 服务模块
 *
 * 提供分组导出，以满足不同的使用场景。
 */

import axios from "axios";

import { getGithubConfig, isStaticDataMode } from "@/config";

import * as ContentServiceModule from "./github/core/content/service";
import * as AuthModule from "./github/core/Auth";
import * as ConfigModule from "./github/core/Config";
import { staticDataProvider } from "./github/providers";
import type { RepoMetadata } from "./github/providers";
import {
  markProxyServiceFailed as proxyMarkProxyServiceFailed,
  markProxyServiceSucceeded as proxyMarkProxyServiceSucceeded,
  getCurrentProxyService as proxyGetCurrentProxyService,
  transformImageUrl as proxyTransformImageUrl,
} from "./github/proxy/ProxyService";

type SearchServiceModule = typeof import("./github/core/search");
type BranchServiceModule = typeof import("./github/core/BranchService");
type ClearCachesModule = typeof import("./github/cache/clearCaches");

const loadSearchService = (() => {
  let modulePromise: Promise<SearchServiceModule> | null = null;
  return (): Promise<SearchServiceModule> => {
    modulePromise ??= import("./github/core/search");
    return modulePromise;
  };
})();

const loadBranchService = (() => {
  let modulePromise: Promise<BranchServiceModule> | null = null;
  return (): Promise<BranchServiceModule> => {
    modulePromise ??= import("./github/core/BranchService");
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
          ...(typeof repoBranch === "string" && repoBranch.length > 0
            ? { defaultBranch: repoBranch }
            : {}),
        };
      }
    }
  } catch {
    // 回退到构建期环境变量配置
  }

  return {
    repoOwner: fallback.repoOwner,
    repoName: fallback.repoName,
    defaultBranch: fallback.repoBranch,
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
 * const branches = await GitHub.Branch.getBranches();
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
    searchMultipleBranchesWithTreesApi: (
      ...args: Parameters<SearchServiceModule["searchMultipleBranchesWithTreesApi"]>
    ) =>
      loadSearchService().then(({ searchMultipleBranchesWithTreesApi }) =>
        searchMultipleBranchesWithTreesApi(...args),
      ),
    searchCode: (...args: Parameters<SearchServiceModule["searchCodeWithApi"]>) =>
      loadSearchService().then(async ({ searchCodeWithApi }) => {
        const { items } = await searchCodeWithApi(...args);
        return items;
      }),
  },

  Branch: {
    getBranches: (...args: Parameters<BranchServiceModule["getBranches"]>) =>
      loadBranchService().then(({ getBranches }) => getBranches(...args)),
    resolveHeadSha: (branch: string, signal?: AbortSignal) =>
      import("./github/core/search/trees").then(({ resolveBranchHeadSha }) =>
        resolveBranchHeadSha(branch, signal),
      ),
    getCurrentBranch: ConfigModule.getCurrentBranch,
    setCurrentBranch: ConfigModule.setCurrentBranch,
    getDefaultBranchName: ConfigModule.getDefaultBranch,
    initializeStaticBranches: ConfigModule.initializeStaticBranches,
  },

  Cache: {
    clearCache: (...args: Parameters<ClearCachesModule["clearCaches"]>) =>
      loadClearCaches().then(({ clearCaches }) => clearCaches(...args)),
  },

  Auth: {
    getTokenCount: AuthModule.getTokenCount,
    hasToken: AuthModule.hasToken,
  },

  Proxy: {
    markProxyServiceFailed: proxyMarkProxyServiceFailed,
    markProxyServiceSucceeded: proxyMarkProxyServiceSucceeded,
    getCurrentProxyService: proxyGetCurrentProxyService,
    transformImageUrl: proxyTransformImageUrl,
  },
} as const;
