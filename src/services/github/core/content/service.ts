import axios from "axios";

import { isStaticDataMode } from "@/config";
import type { GitHubContent } from "@/types";
import { hashStringSync } from "@/utils/crypto/hashUtils";
import { logger } from "@/utils/logging/logger";
import { createAbortError, isAbortError } from "@/utils/network/abort";
import {
  assertGitHubContentsPayload,
  createOfflineContentError,
  isOfflineEnvironment,
} from "@/utils/network/apiResponseGuards";

import { getStaticSnapshotId, staticDataProvider } from "../../providers";
import {
  filterAndNormalizeGitHubContents,
  safeValidateGitHubContentsResponse,
  transformGitHubContentsResponse,
} from "../../schemas/apiSchemas";
import { handleApiError } from "../apiError";
import { GITHUB_REPO_BRANCH } from "../Config";
import { getCurrentProxyService } from "../../proxy/ProxyHealthManager";
import { ProxyUrlTransformer } from "../../proxy/ProxyUrlTransformer";
import {
  ensureCacheInitialized,
  getCachedDirectoryContents,
  getCachedFileContent,
  storeDirectoryContents,
  storeFileContent,
} from "./cacheState";
import {
  consumeHydratedDirectory,
  consumeHydratedFile,
  INITIAL_CONTENT_EXCLUDE_FILES,
} from "./hydrationStore";
import { fetchTextWithStaticHybridFallback } from "./remoteFetch";
import { buildRepoFileContentApiUrl, buildServerApiUrlForGitHubResource } from "./serverApiUrls";

type ContentSource = "cache" | "hydration" | "network";

interface GetContentsOptions {
  branch?: string;
  archive?: boolean;
  forceRefresh?: boolean;
  onSource?: (source: ContentSource) => void;
}

function rethrowContentError(
  error: unknown,
  offlineAction: string,
  errorPrefix: string,
  target: string,
  preserveAxiosName = false,
): never {
  if (isAbortError(error)) {
    throw error instanceof DOMException && error.name === "AbortError"
      ? error
      : createAbortError("Request aborted");
  }
  if (isOfflineEnvironment()) {
    throw createOfflineContentError(offlineAction);
  }
  const cause = error instanceof Error ? error : new Error(String(error));
  logger.error(`${errorPrefix}: ${target}`, cause);
  const wrapped = new Error(`${errorPrefix}: ${cause.message}`, { cause });
  if (preserveAxiosName && cause.name === "AxiosError") {
    wrapped.name = "AxiosError";
  }
  throw wrapped;
}

export async function getContents(
  path: string,
  signal?: AbortSignal,
  options?: GetContentsOptions,
): Promise<GitHubContent[]> {
  const branch = options?.branch ?? GITHUB_REPO_BRANCH;
  const cacheKey = `content:v2:${hashStringSync(`${branch}:${path === "" ? "/" : path}`)}`;
  const archive = options?.archive === true;
  const forceRefresh = options?.forceRefresh === true || archive;
  const staticMode = isStaticDataMode();

  if (!staticMode) {
    await ensureCacheInitialized();
    if (!forceRefresh) {
      const cached = await getCachedDirectoryContents(cacheKey);
      if (cached !== null) {
        options?.onSource?.("cache");
        return cached;
      }
      const hydrated = await consumeHydratedDirectory(path, branch, cacheKey);
      if (hydrated !== null) {
        options?.onSource?.("hydration");
        return hydrated;
      }
    }
    if (isOfflineEnvironment()) {
      throw createOfflineContentError("获取目录内容失败");
    }
  }

  try {
    if (staticMode) {
      const contents = await staticDataProvider.getContents(path, options?.branch, signal);
      options?.onSource?.("network");
      return contents;
    }

    const query = new URLSearchParams({ action: "getContents", path, branch });
    const { data: rawData } = await axios.get<unknown>(
      `/api/github?${query.toString()}`,
      signal !== undefined ? { signal } : undefined,
    );

    assertGitHubContentsPayload(rawData);
    // GitHub's Contents API can return at most 1,000 entries for a directory.
    if (archive && Array.isArray(rawData) && rawData.length >= 1000) {
      throw new Error("GitHub directory listing reached its entry limit");
    }

    const validation = safeValidateGitHubContentsResponse(rawData);
    if (!validation.success) {
      logger.error(`API响应验证失败: ${path}`, validation.error);
      throw new Error(`API响应格式错误: ${validation.error}`);
    }

    const contents = filterAndNormalizeGitHubContents(
      transformGitHubContentsResponse(validation.data),
      { excludeHidden: true, excludeFiles: INITIAL_CONTENT_EXCLUDE_FILES },
    );

    if (!archive) {
      await storeDirectoryContents(cacheKey, contents);
    }
    options?.onSource?.("network");
    return contents;
  } catch (error) {
    rethrowContentError(error, "获取目录内容失败", "获取内容失败", path, true);
  }
}

export async function getFileContent(
  fileUrl: string,
  signal?: AbortSignal,
  target?: { branch: string; path: string },
): Promise<string> {
  await ensureCacheInitialized();
  const branch = target?.branch ?? GITHUB_REPO_BRANCH;
  const staticMode = isStaticDataMode();

  if (!staticMode) {
    const cacheKey = `file:${fileUrl}`;
    const cached = await getCachedFileContent(cacheKey);
    if (cached !== null) {
      return cached;
    }
    const hydrated = await consumeHydratedFile(fileUrl, branch, cacheKey);
    if (hydrated !== null) {
      return hydrated;
    }
    if (isOfflineEnvironment()) {
      throw createOfflineContentError("获取文件内容失败");
    }
  }

  try {
    if (staticMode) {
      const cacheKey = `file:static:${await getStaticSnapshotId(signal)}:${fileUrl}`;
      const cached = await getCachedFileContent(cacheKey);
      if (cached !== null) {
        return cached;
      }
      const content = await fetchTextWithStaticHybridFallback(fileUrl, signal);
      await storeFileContent(cacheKey, content);
      return content;
    }

    const fetchText = async (targetUrl: string): Promise<string> => {
      const response = await fetch(targetUrl, signal !== undefined ? { signal } : undefined);
      if (!response.ok) {
        throw handleApiError(response, targetUrl);
      }
      return response.text();
    };

    const proxy = getCurrentProxyService().trim();
    const directUrl = proxy === "" ? fileUrl : ProxyUrlTransformer.applyProxyToUrl(fileUrl, proxy);

    let content: string;
    try {
      content = await fetchText(directUrl);
    } catch (directError) {
      if (isAbortError(directError)) {
        throw directError;
      }
      const serverApiUrl =
        target === undefined
          ? buildServerApiUrlForGitHubResource(fileUrl, branch)
          : buildRepoFileContentApiUrl(target.path, branch);
      logger.warn(`直连代理获取文件失败，回退服务端API: ${directUrl}`);
      content = await fetchText(serverApiUrl);
    }

    await storeFileContent(`file:${fileUrl}`, content);
    return content;
  } catch (error) {
    rethrowContentError(error, "获取文件内容失败", "获取文件内容失败", fileUrl);
  }
}
