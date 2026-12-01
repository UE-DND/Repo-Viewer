import { useState, useEffect, useRef } from "react";
import { getDataConfig, isStaticDataMode } from "@/config";
import type { GitHubContent } from "@/types";
import { GitHub } from "@/services/github";
import { GITHUB_REPO_OWNER, GITHUB_REPO_NAME } from "@/services/github/core/Config";
import { logger } from "@/utils/logging/logger";
import { handleError } from "@/utils/error/errorHandler";
import { isAbortError } from "@/utils/network/abort";
import type { ReadmeContentState } from "./types";

interface ReadmeFetchState {
  key: string;
  branch: string;
  path: string;
  content: string | null;
}

const appendCacheBuster = (url: string, value: string): string => {
  if (value.trim().length === 0) {
    return url;
  }

  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${encodeURIComponent(value)}`;
};

const getPreservedReadmeContent = (
  state: ReadmeFetchState | null,
  branch: string,
  path: string,
): string | null => {
  if (state?.branch !== branch || state.path !== path) {
    return null;
  }

  return typeof state.content === "string" && state.content.trim().length > 0
    ? state.content
    : null;
};

/**
 * README 内容管理 Hook
 *
 * 管理 README 文件的加载和状态
 *
 * @param contents - 当前目录的内容列表
 * @param currentPath - 当前路径
 * @param currentBranch - 当前分支
 * @returns README 内容状态
 */
export function useReadmeContent(
  contents: GitHubContent[],
  currentPath: string,
  currentBranch: string,
): ReadmeContentState {
  const [fetchState, setFetchState] = useState<ReadmeFetchState | null>(null);
  const currentPathRef = useRef<string>(currentPath);

  useEffect(() => {
    currentPathRef.current = currentPath;
  }, [currentPath]);

  const readmeItem = contents.find(
    (item) =>
      item.type === "file" &&
      item.name.toLowerCase().includes("readme") &&
      item.name.toLowerCase().endsWith(".md"),
  );
  const readmePath = readmeItem?.path ?? "";
  const readmeSha = readmeItem?.sha ?? "";
  const readmeSize = readmeItem?.size;
  const readmeDownloadUrl = readmeItem?.download_url ?? null;
  const readmeStorage = readmeItem?.staticStorage;
  const targetReadmeKey =
    readmeItem !== undefined && readmePath.trim() !== ""
      ? `${currentBranch}:${readmePath}:${readmeSha}:${readmeDownloadUrl ?? ""}`
      : null;

  useEffect(() => {
    if (targetReadmeKey === null) {
      return;
    }

    const readmeDir = readmePath.includes("/") ? readmePath.split("/").slice(0, -1).join("/") : "";
    const abortController = new AbortController();

    const fetchReadme = async (): Promise<void> => {
      try {
        const maxTextBytes = getDataConfig().maxTextPreviewBytes;
        if (readmeStorage === "lfs" || (readmeSize !== undefined && readmeSize > maxTextBytes)) {
          logger.warn(`跳过自动渲染超大或 LFS README: ${readmePath}`);
          setFetchState({
            key: targetReadmeKey,
            branch: currentBranch,
            path: readmePath,
            content: null,
          });
          return;
        }

        const encodedPath = readmePath
          .split("/")
          .map((segment) => encodeURIComponent(segment))
          .join("/");
        const cacheTag = readmeSha.length > 0 ? readmeSha : targetReadmeKey;
        const defaultRawUrl = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/${encodeURIComponent(currentBranch)}/${encodedPath}`;
        const baseUrl =
          isStaticDataMode() && readmeDownloadUrl !== null && readmeDownloadUrl.trim() !== ""
            ? readmeDownloadUrl
            : defaultRawUrl;
        const fileUrl = appendCacheBuster(baseUrl, cacheTag);
        const content = await GitHub.Content.getFileContent(fileUrl, abortController.signal, {
          branch: currentBranch,
          path: readmePath,
        });

        // 检查请求是否已取消或路径是否已经变更
        if (abortController.signal.aborted || currentPathRef.current !== readmeDir) {
          logger.debug(`README 路径已变更，忽略: ${readmePath}`);
          return;
        }

        setFetchState({
          key: targetReadmeKey,
          branch: currentBranch,
          path: readmePath,
          content,
        });
      } catch (e: unknown) {
        if (abortController.signal.aborted || isAbortError(e)) {
          return;
        }
        handleError(e, "useReadmeContent.loadReadmeContent", { silent: true });
        logger.error(`加载 README 失败: ${e instanceof Error ? e.message : "未知错误"}`);
        setFetchState((prev) => ({
          key: targetReadmeKey,
          branch: currentBranch,
          path: readmePath,
          content: getPreservedReadmeContent(prev, currentBranch, readmePath),
        }));
      }
    };

    void fetchReadme();

    return () => {
      abortController.abort();
    };
  }, [
    currentBranch,
    readmeDownloadUrl,
    readmePath,
    readmeSha,
    readmeSize,
    readmeStorage,
    targetReadmeKey,
  ]);

  if (targetReadmeKey === null) {
    return {
      readmeContent: null,
      loadingReadme: false,
      readmeLoaded: true,
    };
  }

  const isCurrentKeyLoaded = fetchState?.key === targetReadmeKey;
  if (isCurrentKeyLoaded) {
    return {
      readmeContent: fetchState?.content ?? null,
      loadingReadme: false,
      readmeLoaded: true,
    };
  }

  const preservedContent = getPreservedReadmeContent(fetchState, currentBranch, readmePath);

  return {
    readmeContent: preservedContent,
    loadingReadme: true,
    readmeLoaded: preservedContent !== null,
  };
}
