import axios from "axios";

import { getGithubConfig, isStaticDataMode } from "@/config";
import { getContents, getFileContent } from "./github/core/content/service";
import { hydrateInitialContent } from "./github/core/content/hydrationStore";
import { staticDataProvider, type RepoMetadata } from "./github/providers";
import {
  getCurrentProxyService,
  markProxyServiceFailed,
  markProxyServiceSucceeded,
  transformImageUrl,
} from "./github/proxy/ProxyHealthManager";

type SearchServiceModule = typeof import("./github/core/search");
type ClearCachesModule = typeof import("./github/cache/clearCaches");

interface ServerRepoConfigResponse {
  status?: "success" | "error";
  data?: { repoOwner?: string; repoName?: string; repoBranch?: string };
}

async function getRepoInfo(): Promise<RepoMetadata> {
  if (isStaticDataMode()) {
    return staticDataProvider.getRepoInfo();
  }

  const { data } = await axios.get<ServerRepoConfigResponse>("/api/github?action=getConfig");
  if (data.status !== "success" || data.data === undefined) {
    throw new Error("Invalid repository configuration response");
  }

  const { repoOwner = "", repoName = "", repoBranch } = data.data;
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

export const GitHub = {
  Repo: { getRepoInfo },
  Content: { getContents, getFileContent, hydrate: hydrateInitialContent },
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
    markProxyServiceFailed,
    markProxyServiceSucceeded,
    getCurrentProxyService,
    transformImageUrl,
  },
} as const;
