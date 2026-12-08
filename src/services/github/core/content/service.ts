import axios from "axios";

import { isStaticDataMode } from "@/config";
import type { GitHubContent } from "@/types";
import { logger } from "@/utils/logging/logger";
import { createAbortError, isAbortError } from "@/utils/network/abort";

import { getStaticSnapshotId, staticDataProvider } from "../../providers";
import { safeValidateGitHubContentsResponse } from "../../schemas/apiSchemas";
import {
  filterAndNormalizeGitHubContents,
  transformGitHubContentsResponse,
} from "../../schemas/dataTransformers";
import { handleApiError } from "../apiError";
import { GITHUB_REPO_BRANCH } from "../Config";
import { getCurrentProxyService } from "../../proxy/ProxyService";
import { ProxyUrlTransformer } from "../../proxy/ProxyUrlTransformer";
import {
  ensureCacheInitialized,
  getCachedDirectoryContents,
  getCachedFileContent,
  isCacheAvailable,
  storeDirectoryContents,
  storeFileContent,
} from "./cacheState";
import { buildContentsCacheKey } from "./cacheKeys";
import {
  consumeHydratedDirectory,
  consumeHydratedFile,
  INITIAL_CONTENT_EXCLUDE_FILES,
} from "./hydrationStore";
import { fetchTextWithStaticHybridFallback } from "./remoteFetch";
import { buildRepoFileContentApiUrl, buildServerApiUrlForGitHubResource } from "./serverApiUrls";
import {
  assertGitHubContentsPayload,
  createOfflineContentError,
  isOfflineEnvironment,
} from "@/utils/network/apiResponseGuards";

type ContentSource = "cache" | "hydration" | "network";

interface GetContentsOptions {
  branch?: string;
  archive?: boolean;
  forceRefresh?: boolean;
  onSource?: (source: ContentSource) => void;
}

/**
 * 获取目录内容。
 * API 模式统一走 `/api/github` 服务端代理，静态模式走构建期快照。
 */
export async function getContents(
  path: string,
  signal?: AbortSignal,
  options?: GetContentsOptions,
): Promise<GitHubContent[]> {
  const branch = options?.branch ?? GITHUB_REPO_BRANCH;
  const cacheKey = buildContentsCacheKey(path, branch);

  const archive = options?.archive === true;
  const forceRefresh = options?.forceRefresh === true || archive;
  const staticMode = isStaticDataMode();

  if (!staticMode) {
    await ensureCacheInitialized();
    if (!forceRefresh) {
      const cachedContents = await getCachedDirectoryContents(cacheKey);
      if (cachedContents !== null) {
        logger.debug(`已从${isCacheAvailable() ? "主" : "降级"}缓存中获取内容: ${path}`);
        options?.onSource?.("cache");
        return cachedContents;
      }

      const hydratedContents = await consumeHydratedDirectory(path, branch, cacheKey);
      if (hydratedContents !== null) {
        options?.onSource?.("hydration");
        return hydratedContents;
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

    const query = new URLSearchParams();
    query.set("action", "getContents");
    query.set("path", path);
    query.set("branch", branch);
    const { data: rawData } = await axios.get<unknown>(
      `/api/github?${query.toString()}`,
      signal !== undefined ? { signal } : undefined,
    );
    logger.debug(`通过服务端API获取内容: ${path}`);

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

    const rawContents = transformGitHubContentsResponse(validation.data);

    const contents = filterAndNormalizeGitHubContents(rawContents, {
      excludeHidden: true,
      excludeFiles: INITIAL_CONTENT_EXCLUDE_FILES,
    });

    if (!archive) {
      await storeDirectoryContents(cacheKey, contents);
    }
    options?.onSource?.("network");

    return contents;
  } catch (unknownError) {
    if (isAbortError(unknownError)) {
      throw unknownError instanceof DOMException && unknownError.name === "AbortError"
        ? unknownError
        : createAbortError("Request aborted");
    }

    if (isOfflineEnvironment()) {
      throw createOfflineContentError("获取目录内容失败");
    }

    const cause = unknownError instanceof Error ? unknownError : new Error(String(unknownError));
    logger.error(`获取内容失败: ${path}`, cause);
    const wrapped = new Error(`获取内容失败: ${cause.message}`, { cause });
    if (cause.name === "AxiosError") {
      wrapped.name = "AxiosError";
    }
    throw wrapped;
  }
}

/**
 * 获取文件内容。
 */
export async function getFileContent(
  fileUrl: string,
  signal?: AbortSignal,
  target?: { branch: string; path: string },
): Promise<string> {
  await ensureCacheInitialized();

  const branch = target?.branch ?? GITHUB_REPO_BRANCH;
  const staticMode = isStaticDataMode();

  const readCachedFile = async (key: string): Promise<string | null> => {
    const cached = await getCachedFileContent(key);
    if (cached !== null) {
      logger.debug(`从${isCacheAvailable() ? "主" : "降级"}缓存获取文件内容: ${fileUrl}`);
    }
    return cached;
  };

  if (!staticMode) {
    const cacheKey = `file:${fileUrl}`;
    const cachedContent = await readCachedFile(cacheKey);
    if (cachedContent !== null) {
      return cachedContent;
    }

    const hydratedContent = await consumeHydratedFile(fileUrl, branch, cacheKey);
    if (hydratedContent !== null) {
      return hydratedContent;
    }

    if (isOfflineEnvironment()) {
      throw createOfflineContentError("获取文件内容失败");
    }
  }

  try {
    if (staticMode) {
      const cacheKey = `file:static:${await getStaticSnapshotId(signal)}:${fileUrl}`;
      const cachedContent = await readCachedFile(cacheKey);
      if (cachedContent !== null) {
        return cachedContent;
      }

      const content = await fetchTextWithStaticHybridFallback(fileUrl, signal);
      await storeFileContent(cacheKey, content);
      return content;
    }

    const fetchTextByUrl = async (targetUrl: string): Promise<string> => {
      const response = await fetch(targetUrl, signal !== undefined ? { signal } : undefined);
      if (!response.ok) {
        throw handleApiError(response, targetUrl);
      }
      return response.text();
    };

    const currentProxyService = getCurrentProxyService().trim();
    const directProxyUrl =
      currentProxyService === ""
        ? fileUrl
        : ProxyUrlTransformer.applyProxyToUrl(fileUrl, currentProxyService);

    let content: string;
    try {
      content = await fetchTextByUrl(directProxyUrl);
    } catch (directError) {
      if (isAbortError(directError)) {
        throw directError;
      }

      const serverApiUrl =
        target === undefined
          ? buildServerApiUrlForGitHubResource(fileUrl, branch)
          : buildRepoFileContentApiUrl(target.path, branch);
      logger.warn(`直连代理获取文件失败，回退服务端API: ${directProxyUrl}`);
      content = await fetchTextByUrl(serverApiUrl);
    }

    await storeFileContent(`file:${fileUrl}`, content);

    return content;
  } catch (unknownError) {
    if (isAbortError(unknownError)) {
      throw unknownError instanceof DOMException && unknownError.name === "AbortError"
        ? unknownError
        : createAbortError("Request aborted");
    }

    if (isOfflineEnvironment()) {
      throw createOfflineContentError("获取文件内容失败");
    }

    const cause = unknownError instanceof Error ? unknownError : new Error(String(unknownError));
    logger.error(`获取文件内容失败: ${fileUrl}`, cause);
    throw new Error(`获取文件内容失败: ${cause.message}`, { cause });
  }
}
