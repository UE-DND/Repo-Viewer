// noinspection HttpUrlsUsage

import type {
  GitHubContent,
  InitialContentFileEntry,
  InitialContentHydrationPayload,
} from "@/types";
import { logger } from "@/utils/logging/logger";
import { filterAndNormalizeGitHubContents } from "../../schemas/apiSchemas";
import { storeDirectoryContents, storeFileContent } from "./cacheState";
import { loadInitialContentPayload } from "./initialContentLoader";
import { normalizeDirectoryPath, normalizeFilePath } from "./pathUtils";

export const INITIAL_CONTENT_EXCLUDE_FILES = [".gitkeep", "Thumbs.db", ".DS_Store"] as const;
const PRELOAD_TIMEOUT_MS = 800;

let pendingPreload: { branch: string; task: Promise<void> } | null = null;
const initialDirectoryStore = new Map<string, GitHubContent[]>();
const initialFileStore = new Map<string, string>();
let initialHydrationMeta: { branch: string; repoOwner: string; repoName: string } | null = null;
let allowReadmeHydration = false;

export function prepareInitialContent(branch: string): void {
  if (pendingPreload !== null) {
    return;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PRELOAD_TIMEOUT_MS);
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

function extractPathFromFileUrl(fileUrl: string): string | null {
  if (initialHydrationMeta === null) {
    return null;
  }
  const { repoOwner, repoName, branch } = initialHydrationMeta;
  if (repoOwner === "" || repoName === "" || branch === "") {
    return null;
  }

  const queryHashIdx = fileUrl.search(/[?#]/u);
  const sanitized = queryHashIdx === -1 ? fileUrl : fileUrl.slice(0, queryHashIdx);
  const targetPrefix = `${repoOwner}/${repoName}/${branch}/`.toLowerCase();
  const lower = sanitized.toLowerCase();

  for (const hostPrefix of [
    "https://raw.githubusercontent.com/",
    "http://raw.githubusercontent.com/",
    "/github-raw/",
  ]) {
    const marker = `${hostPrefix}${targetPrefix}`;
    const idx = hostPrefix.startsWith("/")
      ? lower.startsWith(marker)
        ? 0
        : -1
      : lower.indexOf(marker);
    if (idx !== -1) {
      const rest = sanitized.slice(idx + marker.length);
      return rest !== "" ? normalizeFilePath(decodeURIComponent(rest)) : null;
    }
  }
  return null;
}

function decodeInitialFileContent(entry: InitialContentFileEntry): string | null {
  if (entry.encoding !== "base64") {
    return entry.content;
  }
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(entry.content), (c) => c.charCodeAt(0)));
  } catch (error) {
    logger.warn("ContentHydration: Base64 解码失败，已跳过条目", entry.path, error);
    return null;
  }
}

function clearMetaIfDrained(): void {
  if (
    initialHydrationMeta !== null &&
    initialDirectoryStore.size === 0 &&
    initialFileStore.size === 0
  ) {
    initialHydrationMeta = null;
    allowReadmeHydration = false;
  }
}

export async function consumeHydratedDirectory(
  path: string,
  branch: string,
  cacheKey: string,
): Promise<GitHubContent[] | null> {
  if (path === "" && pendingPreload?.branch === branch) {
    await pendingPreload.task;
  }
  if (initialHydrationMeta?.branch !== branch) {
    return null;
  }

  const key = `${branch}::dir::${normalizeDirectoryPath(path)}`;
  const contents = initialDirectoryStore.get(key);
  if (contents === undefined) {
    return null;
  }

  initialDirectoryStore.delete(key);
  await storeDirectoryContents(cacheKey, contents);
  clearMetaIfDrained();
  return contents;
}

export async function consumeHydratedFile(
  fileUrl: string,
  branch: string,
  cacheKey: string,
): Promise<string | null> {
  if (initialHydrationMeta?.branch !== branch) {
    return null;
  }
  const path = extractPathFromFileUrl(fileUrl);
  if (path === null || path === "") {
    return null;
  }

  const key = `${branch}::file::${path}`;
  const content = initialFileStore.get(key);
  if (content === undefined) {
    return null;
  }

  initialFileStore.delete(key);
  await storeFileContent(cacheKey, content);
  clearMetaIfDrained();
  return content;
}

export function hydrateInitialContent(
  payload: InitialContentHydrationPayload | null | undefined,
): void {
  if (payload === undefined || payload === null) {
    allowReadmeHydration = false;
    return;
  }

  initialDirectoryStore.clear();
  initialFileStore.clear();

  const { branch, repo } = payload;
  allowReadmeHydration = payload.metadata?.["allowReadmeHydration"] === true;
  initialHydrationMeta = { branch, repoOwner: repo.owner, repoName: repo.name };

  for (const directory of payload.directories) {
    initialDirectoryStore.set(
      `${branch}::dir::${normalizeDirectoryPath(directory.path)}`,
      filterAndNormalizeGitHubContents(directory.contents, {
        excludeHidden: true,
        excludeFiles: INITIAL_CONTENT_EXCLUDE_FILES,
      }),
    );
  }

  for (const file of payload.files) {
    const normalizedPath = normalizeFilePath(file.path);
    const isReadme = normalizedPath
      .slice(normalizedPath.lastIndexOf("/") + 1)
      .toLowerCase()
      .includes("readme");
    if (normalizedPath === "" || (!allowReadmeHydration && isReadme)) {
      continue;
    }
    const decoded = decodeInitialFileContent(file);
    if (decoded !== null) {
      initialFileStore.set(`${branch}::file::${normalizedPath}`, decoded);
    }
  }

  clearMetaIfDrained();
}
