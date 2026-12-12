import { useEffect, useRef, useState } from "react";
import { getDataConfig, isStaticDataMode } from "@/config";
import type { DirectoryReadme, GitHubContent } from "@/types";
import { GitHub } from "@/services/github";
import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from "@/services/github/core/Config";
import { encodeStaticPathSegments } from "@/services/github/providers";
import { findDirectoryReadme } from "@/shared/directoryReadme";
import { logger } from "@/utils/logging/logger";
import { isAbortError } from "@/utils/network/abort";

interface ReadmeFetchState {
  key: string;
  branch: string;
  path: string;
  content: string | null;
}

const preservedContent = (state: ReadmeFetchState | null, branch: string, path: string) =>
  state?.branch === branch && state.path === path && state.content?.trim() ? state.content : null;

export function useReadmeContent(
  contents: GitHubContent[],
  currentPath: string,
  currentBranch: string,
): DirectoryReadme | null {
  const [fetchState, setFetchState] = useState<ReadmeFetchState | null>(null);
  const currentPathRef = useRef(currentPath);

  useEffect(() => {
    currentPathRef.current = currentPath;
  }, [currentPath]);

  const readmeItem = findDirectoryReadme(contents);
  const readmePath = readmeItem?.path ?? "";
  const readmeSha = readmeItem?.sha ?? "";
  const readmeSize = readmeItem?.size;
  const readmeDownloadUrl = readmeItem?.download_url ?? null;
  const readmeStorage = readmeItem?.staticStorage;
  const targetKey =
    readmeItem !== undefined
      ? `${currentBranch}:${readmePath}:${readmeSha}:${readmeDownloadUrl ?? ""}`
      : null;

  useEffect(() => {
    if (targetKey === null) {
      return;
    }
    const readmeDir = readmePath.includes("/") ? readmePath.split("/").slice(0, -1).join("/") : "";
    const controller = new AbortController();

    void (async () => {
      try {
        if (
          readmeStorage === "lfs" ||
          (readmeSize !== undefined && readmeSize > getDataConfig().maxTextPreviewBytes)
        ) {
          logger.warn(`跳过自动渲染超大或 LFS README: ${readmePath}`);
          setFetchState({ key: targetKey, branch: currentBranch, path: readmePath, content: null });
          return;
        }
        const defaultRawUrl = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/${encodeURIComponent(currentBranch)}/${encodeStaticPathSegments(readmePath)}`;
        const baseUrl =
          isStaticDataMode() && readmeDownloadUrl !== null && readmeDownloadUrl.trim() !== ""
            ? readmeDownloadUrl
            : defaultRawUrl;
        const fileUrl = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(readmeSha || targetKey)}`;
        const content = await GitHub.Content.getFileContent(fileUrl, controller.signal, {
          branch: currentBranch,
          path: readmePath,
        });
        if (!controller.signal.aborted && currentPathRef.current === readmeDir) {
          setFetchState({ key: targetKey, branch: currentBranch, path: readmePath, content });
        }
      } catch (e: unknown) {
        if (controller.signal.aborted || isAbortError(e)) {
          return;
        }
        logger.error("加载 README 内容失败:", e);
        setFetchState((prev) => ({
          key: targetKey,
          branch: currentBranch,
          path: readmePath,
          content: preservedContent(prev, currentBranch, readmePath),
        }));
      }
    })();

    return () => controller.abort();
  }, [
    currentBranch,
    readmeDownloadUrl,
    readmePath,
    readmeSha,
    readmeSize,
    readmeStorage,
    targetKey,
  ]);

  if (readmeItem === undefined) {
    return null;
  }
  return fetchState?.key === targetKey
    ? { item: readmeItem, content: fetchState.content, loading: false }
    : {
        item: readmeItem,
        content: preservedContent(fetchState, currentBranch, readmePath),
        loading: true,
      };
}
