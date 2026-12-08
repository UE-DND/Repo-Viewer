// noinspection HttpUrlsUsage

import type {
  GitHubContent,
  InitialContentDirectoryEntry,
  InitialContentFileEntry,
  InitialContentHydrationPayload,
} from "@/types";
import { logger } from "@/utils/logging/logger";

import { filterAndNormalizeGitHubContents } from "../../schemas/dataTransformers";
import { storeDirectoryContents, storeFileContent } from "./cacheState";
import { loadInitialContentPayload } from "./initialContentLoader";
import { normalizeDirectoryPath, normalizeFilePath } from "./pathUtils";
import { escapeRegExp } from "@/utils/string/escapeRegExp";

/**
 * 首屏注水状态管理
 *
 * 负责在构建阶段注入的目录/文件数据的落盘、消费与生命周期维护。
 * 当真实接口请求到来时，优先返回这些预置数据，同时与缓存层协作，确保体验流畅。
 */

type DirectoryStoreKey = string;
type FileStoreKey = string;

export const INITIAL_CONTENT_EXCLUDE_FILES = [".gitkeep", "Thumbs.db", ".DS_Store"] as const;
const PRELOAD_TIMEOUT_MS = 800;
let pendingPreload: { branch: string; task: Promise<void> } | null = null;

export function prepareInitialContent(branch: string): void {
  if (pendingPreload !== null) {
    return;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, PRELOAD_TIMEOUT_MS);
  pendingPreload = {
    branch,
    task: loadInitialContentPayload(controller.signal)
      .then(hydrateInitialContent)
      .finally(() => {
        clearTimeout(timeout);
        pendingPreload = null;
      }),
  };
}

const initialDirectoryStore = new Map<DirectoryStoreKey, GitHubContent[]>();
const initialFileStore = new Map<FileStoreKey, string>();

let initialHydrationMeta: {
  branch: string;
  repoOwner: string;
  repoName: string;
} | null = null;

let allowReadmeHydration = false;

const makeDirectoryStoreKey = (branch: string, path: string): DirectoryStoreKey =>
  `${branch}::dir::${normalizeDirectoryPath(path)}`;

const makeFileStoreKey = (branch: string, normalizedPath: string): FileStoreKey =>
  `${branch}::file::${normalizedPath}`;

const isHydrationActiveForBranch = (branch: string): boolean =>
  initialHydrationMeta?.branch === branch;

const isReadmePath = (filePath: string): boolean => {
  const filename = filePath.slice(filePath.lastIndexOf("/") + 1).toLowerCase();
  return filename.includes("readme");
};

const stripSearchAndHash = (value: string): string => {
  const index = value.search(/[?#]/u);
  return index === -1 ? value : value.slice(0, index);
};

/**
 * 从文件下载 URL 中提取仓库内路径。
 *
 * 支持 raw.githubusercontent.com、代理路径等多种格式，方便首屏注水与缓存联动。
 */
/**
 * 从文件下载 URL 中提取仓库内路径。
 *
 * @param fileUrl - 文件下载地址
 * @returns 仓库内文件路径，无法解析时返回 null
 */
const extractPathFromFileUrl = (fileUrl: string): string | null => {
  if (initialHydrationMeta === null) {
    return null;
  }

  const sanitized = stripSearchAndHash(fileUrl);
  const { repoOwner, repoName, branch } = initialHydrationMeta;

  if (repoOwner === "" || repoName === "" || branch === "") {
    return null;
  }

  const ownerPattern = escapeRegExp(repoOwner);
  const repoPattern = escapeRegExp(repoName);
  const branchPattern = escapeRegExp(branch);

  const rawPattern = new RegExp(
    `https?://raw\\.githubusercontent\\.com/${ownerPattern}/${repoPattern}/${branchPattern}/(.+)`,
    "iu",
  );
  const rawMatch = sanitized.match(rawPattern);
  if (rawMatch?.[1] !== undefined && rawMatch[1] !== "") {
    return normalizeFilePath(decodeURIComponent(rawMatch[1]));
  }

  const relativePattern = new RegExp(
    `^/github-raw/${ownerPattern}/${repoPattern}/${branchPattern}/(.+)`,
    "iu",
  );
  const relativeMatch = sanitized.match(relativePattern);
  if (relativeMatch?.[1] !== undefined && relativeMatch[1] !== "") {
    return normalizeFilePath(decodeURIComponent(relativeMatch[1]));
  }

  const proxyIndex = sanitized.indexOf("https://raw.githubusercontent.com/");
  if (proxyIndex > 0) {
    const nested = sanitized.slice(proxyIndex);
    return extractPathFromFileUrl(nested);
  }

  return null;
};

/**
 * 解码首屏注水的文件内容，主要处理 Base64 编码场景。
 */
const decodeInitialFileContent = (entry: InitialContentFileEntry): string | null => {
  if (entry.encoding === "base64") {
    try {
      const binaryString = atob(entry.content);
      const bytes = Uint8Array.from(binaryString, (char) => char.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    } catch (unknownError) {
      logger.warn("ContentHydration: Base64 解码失败，已跳过条目", entry.path, unknownError);
      return null;
    }
  }

  return entry.content;
};

/**
 * 在所有注水数据被消费后，清理元数据状态。
 *
 * @returns void
 */
const cleanupInitialHydrationStateIfEmpty = (): void => {
  if (
    initialHydrationMeta !== null &&
    initialDirectoryStore.size === 0 &&
    initialFileStore.size === 0
  ) {
    logger.debug("ContentHydration: 首屏注水数据已全部消费");
    initialHydrationMeta = null;
    allowReadmeHydration = false;
  }
};

/**
 * 将目录类注水数据注册到内存存储中。
 *
 * @param branch - Git 分支名
 * @param entry - 首屏注水目录条目
 * @returns void
 */
const registerHydrationDirectory = (branch: string, entry: InitialContentDirectoryEntry): void => {
  const key = makeDirectoryStoreKey(branch, entry.path);
  const sanitized = filterAndNormalizeGitHubContents(entry.contents, {
    excludeHidden: true,
    excludeFiles: INITIAL_CONTENT_EXCLUDE_FILES,
  });
  initialDirectoryStore.set(key, sanitized);
};

/**
 * 将文件类注水数据注册到内存存储中。
 *
 * @param branch - Git 分支名
 * @param entry - 首屏注水文件条目
 * @returns void
 */
const registerHydrationFile = (branch: string, entry: InitialContentFileEntry): void => {
  const normalizedPath = normalizeFilePath(entry.path);
  if (normalizedPath === "" || (!allowReadmeHydration && isReadmePath(normalizedPath))) {
    return;
  }

  const decodedContent = decodeInitialFileContent(entry);
  if (decodedContent === null) {
    return;
  }

  const key = makeFileStoreKey(branch, normalizedPath);
  initialFileStore.set(key, decodedContent);
};

/**
 * 消费目录注水数据，若命中则写入缓存并返回。
 *
 * @param path - 目录路径
 * @param branch - Git 分支名
 * @param cacheKey - 目录缓存键
 * @returns 目录内容，未命中时返回 null
 */
export async function consumeHydratedDirectory(
  path: string,
  branch: string,
  cacheKey: string,
): Promise<GitHubContent[] | null> {
  if (path === "" && pendingPreload?.branch === branch) {
    await pendingPreload.task;
  }
  if (!isHydrationActiveForBranch(branch)) {
    return null;
  }

  const key = makeDirectoryStoreKey(branch, path);
  const contents = initialDirectoryStore.get(key);
  if (contents === undefined) {
    return null;
  }

  initialDirectoryStore.delete(key);
  await storeDirectoryContents(cacheKey, contents);
  cleanupInitialHydrationStateIfEmpty();
  logger.debug(`ContentHydration: 使用首屏注水目录数据 -> ${path === "" ? "/" : path}`);
  return contents;
}

/**
 * 消费文件注水数据，若命中则写入缓存并返回。
 *
 * @param fileUrl - 文件 URL
 * @param branch - Git 分支名
 * @param cacheKey - 文件缓存键
 * @returns 文件内容，未命中时返回 null
 */
export async function consumeHydratedFile(
  fileUrl: string,
  branch: string,
  cacheKey: string,
): Promise<string | null> {
  if (!isHydrationActiveForBranch(branch)) {
    return null;
  }

  const path = extractPathFromFileUrl(fileUrl);
  if (path === null || path === "") {
    return null;
  }

  const key = makeFileStoreKey(branch, path);
  const content = initialFileStore.get(key);
  if (content === undefined) {
    return null;
  }

  initialFileStore.delete(key);
  await storeFileContent(cacheKey, content);
  cleanupInitialHydrationStateIfEmpty();
  logger.debug(`ContentHydration: 使用首屏注水文件数据 -> ${path}`);
  return content;
}

/**
 * 注册首屏注水数据入口，在应用初始化时由构建产物调用。
 *
 * @param payload - 首屏注水载荷，可能为 null 或 undefined
 * @returns void
 */
export function hydrateInitialContent(
  payload: InitialContentHydrationPayload | null | undefined,
): void {
  if (payload === undefined || payload === null) {
    allowReadmeHydration = false;
    return;
  }

  initialDirectoryStore.clear();
  initialFileStore.clear();

  const branch = payload.branch;
  const repoOwner = payload.repo.owner;
  const repoName = payload.repo.name;
  allowReadmeHydration = payload.metadata?.["allowReadmeHydration"] === true;

  initialHydrationMeta = {
    branch,
    repoOwner,
    repoName,
  };

  payload.directories.forEach((directory) => {
    registerHydrationDirectory(branch, directory);
  });

  payload.files.forEach((file) => {
    registerHydrationFile(branch, file);
  });

  if (initialDirectoryStore.size === 0 && initialFileStore.size === 0) {
    initialHydrationMeta = null;
    allowReadmeHydration = false;
    return;
  }

  logger.debug("ContentHydration: 首屏注水数据已载入", {
    branch,
    directories: initialDirectoryStore.size,
    files: initialFileStore.size,
  });
}
