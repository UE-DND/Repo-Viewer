import { useEffect, useRef, useState } from "react";
import { saveAs } from "file-saver";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { GitHub } from "@/services/github";
import { getForceServerProxy } from "@/services/github/config/ProxyForceManager";
import { fetchResponseWithStaticHybridFallback } from "@/services/github/core/content/remoteFetch";
import { buildRepoFileContentApiUrl } from "@/services/github/core/content/serverApiUrls";
import { encodeStaticPathSegments, getStaticSnapshotId } from "@/services/github/providers";
import { ProxyUrlTransformer } from "@/services/github/proxy";
import type { DownloadState, GitHubContent } from "@/types";
import {
  downloadFolderAsZip,
  FolderZipFileError,
  FolderZipLfsPointerError,
  FolderZipSizeLimitError,
  prepareZipOutputSink,
  type FolderDownloadEntry,
  type ZipOutputSink,
} from "@/utils/download/folderZipPipeline";
import { logger } from "@/utils/logging/logger";
import { isAbortError } from "@/utils/network/abort";

const isCommitSha = (value: string): boolean => /^[a-f0-9]{40}$/iu.test(value);

function buildRawUrl(path: string, revision: string): string {
  const { repoOwner, repoName } = getGithubConfig();
  return `https://raw.githubusercontent.com/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/${encodeStaticPathSegments(revision)}/${encodeStaticPathSegments(path)}`;
}

function isCommitPinnedRawUrl(url: string): boolean {
  try {
    const raw = new URL(url);
    return (
      raw.protocol === "https:" &&
      raw.hostname === "raw.githubusercontent.com" &&
      isCommitSha(raw.pathname.split("/")[3] ?? "")
    );
  } catch {
    return false;
  }
}

async function fetchDynamicFile(
  path: string,
  revision: string,
  rawUrl: string,
  signal: AbortSignal,
): Promise<Response> {
  if (getForceServerProxy()) {
    try {
      const response = await fetch(buildRepoFileContentApiUrl(path, revision), { signal });
      if (response.ok) {
        return response;
      }
      await response.body?.cancel();
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
      logger.debug("下载代理不可用，尝试从 GitHub 读取文件", error);
    }
    // An upstream response can exceed the deployment's serverless response limit.
    return fetch(buildRawUrl(path, revision), { signal });
  }
  const proxy = GitHub.Proxy.getCurrentProxyService();
  const destination = rawUrl.includes("?")
    ? rawUrl
    : ProxyUrlTransformer.applyProxyToUrl(rawUrl, proxy);
  return fetch(destination, { signal });
}

export const useDownload = (onError: (message: string) => void) => {
  const [downloadState, setDownloadState] = useState<DownloadState>(null);
  const activeTask = useRef<AbortController | null>(null);
  const { t } = useI18n();
  const staticMode = isStaticDataMode();

  useEffect(() => () => activeTask.current?.abort(), []);

  const startTask = (state: NonNullable<DownloadState>): AbortSignal | null => {
    if (activeTask.current !== null) {
      onError(t("error.file.downloadInProgress"));
      return null;
    }
    const controller = new AbortController();
    activeTask.current = controller;
    setDownloadState(state);
    return controller.signal;
  };

  const finishTask = (signal: AbortSignal): void => {
    if (activeTask.current?.signal === signal) {
      activeTask.current = null;
      setDownloadState(null);
    }
  };

  const cancelDownload = (): void => {
    if (
      activeTask.current !== null &&
      !activeTask.current.signal.aborted &&
      downloadState !== null &&
      downloadState.phase !== "saving"
    ) {
      activeTask.current.abort();
      setDownloadState({ name: downloadState.name, phase: "cancelling" });
    }
  };

  const downloadFile = async (item: GitHubContent): Promise<void> => {
    const downloadUrl = item.download_url;
    if (downloadUrl === null || downloadUrl === "") {
      onError(t("error.file.downloadLinkUnavailable"));
      return;
    }
    if (item.staticStorage === "lfs") {
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }

    const signal = startTask({ name: item.name, phase: "downloading" });
    if (signal === null) {
      return;
    }
    try {
      const branch = GitHub.Branch.getCurrentBranch();
      const response = staticMode
        ? await fetchResponseWithStaticHybridFallback(downloadUrl, signal)
        : await fetchDynamicFile(item.path, branch, downloadUrl, signal);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status.toString()} ${response.statusText}`);
      }
      const blob = await response.blob();
      signal.throwIfAborted();
      saveAs(blob, item.name);
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) {
        logger.error("下载文件失败:", error);
        const message = error instanceof Error ? error.message : t("error.unknown");
        onError(t("error.file.downloadFailed", { message }));
      }
    } finally {
      finishTask(signal);
    }
  };

  const downloadFolder = async (path: string, folderName: string): Promise<void> => {
    const signal = startTask({ name: folderName, phase: "preparing" });
    if (signal === null) {
      return;
    }

    const branch = GitHub.Branch.getCurrentBranch();
    const archiveName = `${folderName}.zip`;
    let outputSink: ZipOutputSink | null = null;

    try {
      // The picker must start during the click, before enumerating the folder.
      outputSink = await prepareZipOutputSink({ archiveName });
      signal.throwIfAborted();

      const snapshotId = staticMode ? await getStaticSnapshotId(signal) : null;
      const revision = staticMode ? branch : await GitHub.Branch.resolveHeadSha(branch, signal);
      if (revision === null || (staticMode ? revision === "" : !isCommitSha(revision))) {
        throw new Error(t("error.file.folderRevisionUnavailable", { branch }));
      }

      const verifySnapshot = async (): Promise<void> => {
        signal.throwIfAborted();
        if (snapshotId !== null && (await getStaticSnapshotId(signal)) !== snapshotId) {
          throw new Error(t("error.file.folderSnapshotChanged"));
        }
      };

      const files: FolderDownloadEntry[] = [];
      const directories = [path];
      const visitedPaths = new Set(directories);
      for (const directory of directories) {
        await verifySnapshot();
        let contents: GitHubContent[];
        try {
          contents = await GitHub.Content.getContents(directory, signal, {
            branch: revision,
            archive: true,
          });
        } catch (error) {
          if (isAbortError(error) || signal.aborted) {
            throw error;
          }
          throw new Error(t("error.file.folderDirectoryUnavailable", { path: directory || "/" }), {
            cause: error,
          });
        }
        await verifySnapshot();

        const prefix = directory === "" ? "" : `${directory}/`;
        for (const item of contents) {
          const basename = item.path.slice(prefix.length);
          if (
            !item.path.startsWith(prefix) ||
            basename === "" ||
            basename === "." ||
            basename === ".." ||
            basename.includes("/") ||
            basename.includes("\\") ||
            basename.includes("\0") ||
            visitedPaths.has(item.path)
          ) {
            throw new FolderZipFileError(item.path, new Error("Invalid directory entry"));
          }
          visitedPaths.add(item.path);
          if (item.type === "dir") {
            directories.push(item.path);
            continue;
          }
          if (item.staticStorage === "lfs") {
            throw new FolderZipFileError(item.path, new FolderZipLfsPointerError());
          }

          const url = staticMode ? item.download_url : buildRawUrl(item.path, revision);
          if (url === null || url === "") {
            throw new FolderZipFileError(item.path, new Error("Missing download URL"));
          }

          files.push({
            path: path === "" ? item.path : item.path.slice(path.length + 1),
            url,
            ...(item.size !== undefined ? { size: item.size } : {}),
            ...(item.staticStorage === "remote" && !isCommitPinnedRawUrl(url)
              ? { gitBlobSha: item.sha }
              : {}),
          });
        }
      }

      const sink = outputSink;
      outputSink = null; // The pipeline owns the sink from this point through commit or abort.
      if (files.length > 0) {
        setDownloadState({
          name: folderName,
          phase: "archiving",
          completed: 0,
          total: files.length,
        });
      }
      await downloadFolderAsZip({
        files,
        signal,
        archiveName,
        outputSink: sink,
        fetchImpl: (url, { signal: fileSignal }, file) =>
          staticMode
            ? fetchResponseWithStaticHybridFallback(url, fileSignal)
            : fetchDynamicFile(
                path === "" ? file.path : `${path}/${file.path}`,
                revision,
                url,
                fileSignal,
              ),
        onFileComplete: (completed, total) => {
          if (!signal.aborted) {
            setDownloadState({ name: folderName, phase: "archiving", completed, total });
          }
        },
        beforeSave: async () => {
          await verifySnapshot();
          signal.throwIfAborted();
          setDownloadState({ name: folderName, phase: "saving" });
        },
      });
    } catch (error) {
      if (outputSink !== null) {
        try {
          await outputSink.abort(error);
        } catch (cleanupError) {
          logger.warn("清理未完成的归档失败:", cleanupError);
        }
      }
      if (!signal.aborted && !isAbortError(error)) {
        logger.error("下载文件夹失败:", error);
        const cause = error instanceof FolderZipFileError ? error.cause : error;
        let message = error instanceof Error ? error.message : t("error.unknown");
        if (cause instanceof FolderZipSizeLimitError) {
          message = t("error.file.folderZipLimit");
        } else if (error instanceof FolderZipFileError) {
          message = t(
            cause instanceof FolderZipLfsPointerError
              ? "error.file.folderLfsUnavailable"
              : "error.file.folderEntryUnavailable",
            { path: error.path },
          );
        }
        onError(t("error.file.folderDownloadFailed", { message }));
      }
    } finally {
      finishTask(signal);
    }
  };

  return { downloadState, downloadFile, downloadFolder, cancelDownload };
};
