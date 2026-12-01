import { getDataConfig } from "@/config";
import type {
  GitHubContent,
  StaticBranchManifestEntry,
  StaticBranchTreePayload,
  StaticFileStorage,
  StaticRepoManifest,
  StaticTreeEntry,
} from "@/types";
import { createAbortError, isAbortError } from "@/utils/network/abort";
import { buildAbsoluteAppUrl, buildAppPath } from "@/utils/routing/basePath";

import { INITIAL_CONTENT_EXCLUDE_FILES } from "../core/content/hydrationStore";
import { normalizeDirectoryPath, normalizeFilePath } from "../core/content/pathUtils";
import type { GitTreeItem } from "../core/search/trees";
import { filterAndNormalizeGitHubContents } from "../schemas/dataTransformers";
import { encodeStaticPathSegments } from "./staticAssetUrl";
import type { RepoDataProvider, RepoMetadata, ResolvedAssetLocation } from "./types";

interface StaticIndexedFile {
  item: GitHubContent;
  storage: StaticFileStorage;
}

interface BranchIndex {
  branch: string;
  commitSha?: string;
  directoryMap: Map<string, GitHubContent[]>;
  knownDirs: Set<string>;
  fileMap: Map<string, StaticIndexedFile>;
  gitTreeItems: GitTreeItem[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isStorageType = (value: unknown): value is StaticFileStorage =>
  value === "bundled" || value === "remote" || value === "lfs";

function isStaticRepoManifest(value: unknown): value is StaticRepoManifest {
  if (!isRecord(value)) {
    return false;
  }

  const repo = value["repo"];
  const branches = value["branches"];
  if (!isRecord(repo) || !isRecord(branches)) {
    return false;
  }

  if (
    typeof value["version"] !== "number" ||
    typeof value["generatedAt"] !== "string" ||
    typeof value["maxFileSize"] !== "number" ||
    typeof repo["owner"] !== "string" ||
    typeof repo["name"] !== "string" ||
    typeof repo["defaultBranch"] !== "string" ||
    repo["defaultBranch"].trim() === "" ||
    !Object.hasOwn(branches, repo["defaultBranch"])
  ) {
    return false;
  }

  return Object.values(branches).every(
    (entry) =>
      isRecord(entry) &&
      typeof entry["branchKey"] === "string" &&
      typeof entry["treePath"] === "string" &&
      (entry["commitSha"] === undefined || typeof entry["commitSha"] === "string"),
  );
}

function getBranchEntry(
  manifest: StaticRepoManifest,
  branch: string,
): StaticBranchManifestEntry | undefined {
  return Object.hasOwn(manifest.branches, branch) ? manifest.branches[branch] : undefined;
}

function isStaticTreeEntry(value: unknown): value is StaticTreeEntry {
  if (!isRecord(value)) {
    return false;
  }

  const entryType = value["type"];
  if (
    typeof value["name"] !== "string" ||
    typeof value["path"] !== "string" ||
    (entryType !== "file" && entryType !== "dir") ||
    typeof value["sha"] !== "string"
  ) {
    return false;
  }

  if (value["storage"] !== undefined && !isStorageType(value["storage"])) {
    return false;
  }

  return true;
}

function isStaticBranchTreePayload(value: unknown): value is StaticBranchTreePayload {
  if (!isRecord(value)) {
    return false;
  }

  if (
    typeof value["version"] !== "number" ||
    typeof value["generatedAt"] !== "string" ||
    typeof value["branch"] !== "string" ||
    typeof value["branchKey"] !== "string" ||
    (value["commitSha"] !== undefined && typeof value["commitSha"] !== "string") ||
    !Array.isArray(value["entries"])
  ) {
    return false;
  }

  return value["entries"].every(isStaticTreeEntry);
}

function normalizeStaticLookupDir(path: string): string {
  const normalized = normalizeDirectoryPath(path);
  return normalized === "/" ? "" : normalized.replace(/\/+$/u, "");
}

function resolveParentDir(entryPath: string): string {
  const lastSlash = entryPath.lastIndexOf("/");
  return lastSlash === -1 ? "" : entryPath.slice(0, lastSlash);
}

function cloneGitHubContents(contents: GitHubContent[]): GitHubContent[] {
  return contents.map((item) => ({
    ...item,
    ...(item._links !== undefined ? { _links: { ...item._links } } : {}),
  }));
}

function buildRemoteRawUrl(owner: string, name: string, ref: string, entryPath: string): string {
  const encodedRef = encodeStaticPathSegments(ref);
  const encodedPath = encodeStaticPathSegments(entryPath);
  return `https://raw.githubusercontent.com/${owner}/${name}/${encodedRef}/${encodedPath}`;
}

function buildGitHubHtmlUrl(
  owner: string,
  name: string,
  branch: string,
  entryPath: string,
  entryType: "file" | "dir",
): string {
  const encodedBranch = encodeStaticPathSegments(branch);
  const encodedPath = encodeStaticPathSegments(entryPath);
  const kind = entryType === "dir" ? "tree" : "blob";
  return `https://github.com/${owner}/${name}/${kind}/${encodedBranch}/${encodedPath}`;
}

function resolveEntryDownloadUrl(
  entry: StaticTreeEntry,
  manifest: StaticRepoManifest,
  branch: string,
  commitSha?: string,
): { downloadUrl: string | null; storage: StaticFileStorage } {
  if (entry.type === "dir") {
    return { downloadUrl: null, storage: "bundled" };
  }

  const storage: StaticFileStorage = entry.storage ?? "bundled";
  if (
    storage === "bundled" &&
    typeof entry.downloadPath === "string" &&
    entry.downloadPath !== ""
  ) {
    return {
      downloadUrl: buildAppPath(encodeStaticPathSegments(entry.downloadPath)),
      storage: "bundled",
    };
  }

  if (typeof entry.remoteUrl === "string" && entry.remoteUrl.trim() !== "") {
    return {
      downloadUrl: entry.remoteUrl.trim(),
      storage,
    };
  }

  const ref = commitSha !== undefined && commitSha.trim() !== "" ? commitSha.trim() : branch;
  return {
    downloadUrl: buildRemoteRawUrl(manifest.repo.owner, manifest.repo.name, ref, entry.path),
    storage,
  };
}

function buildBranchIndex(
  payload: StaticBranchTreePayload,
  manifest: StaticRepoManifest,
): BranchIndex {
  const directoryMap = new Map<string, GitHubContent[]>();
  const knownDirs = new Set<string>([""]);
  const fileMap = new Map<string, StaticIndexedFile>();
  const gitTreeItems: GitTreeItem[] = [];
  const { owner, name } = manifest.repo;
  const effectiveCommitSha =
    payload.commitSha ?? getBranchEntry(manifest, payload.branch)?.commitSha;

  const ensureDirBucket = (dirPath: string): GitHubContent[] => {
    knownDirs.add(dirPath);
    const existing = directoryMap.get(dirPath);
    if (existing !== undefined) {
      return existing;
    }
    const created: GitHubContent[] = [];
    directoryMap.set(dirPath, created);
    return created;
  };

  for (const entry of payload.entries) {
    const cleanPath = normalizeFilePath(entry.path).replace(/\/+$/u, "");
    if (cleanPath === "") {
      continue;
    }

    const parentDir = resolveParentDir(cleanPath);
    const htmlUrl =
      entry.htmlUrl ?? buildGitHubHtmlUrl(owner, name, payload.branch, cleanPath, entry.type);

    if (entry.type === "dir") {
      knownDirs.add(cleanPath);
      ensureDirBucket(cleanPath);

      const dirItem: GitHubContent = {
        name: entry.name,
        path: cleanPath,
        type: "dir",
        sha: entry.sha,
        download_url: null,
        html_url: htmlUrl,
      };
      ensureDirBucket(parentDir).push(dirItem);

      gitTreeItems.push({
        path: cleanPath,
        type: "tree",
        sha: entry.sha,
        htmlUrl,
      });
      continue;
    }

    const { downloadUrl, storage } = resolveEntryDownloadUrl(
      { ...entry, path: cleanPath },
      manifest,
      payload.branch,
      effectiveCommitSha,
    );

    const fileItem: GitHubContent = {
      name: entry.name,
      path: cleanPath,
      type: "file",
      sha: entry.sha,
      download_url: downloadUrl,
      staticStorage: storage,
      html_url: htmlUrl,
      ...(entry.size !== undefined ? { size: entry.size } : {}),
    };

    ensureDirBucket(parentDir).push(fileItem);
    fileMap.set(cleanPath, { item: fileItem, storage });

    gitTreeItems.push({
      path: cleanPath,
      type: "blob",
      sha: entry.sha,
      downloadUrl,
      htmlUrl,
      staticStorage: storage,
      ...(entry.size !== undefined ? { size: entry.size } : {}),
    });
  }

  return {
    branch: payload.branch,
    ...(effectiveCommitSha !== undefined ? { commitSha: effectiveCommitSha } : {}),
    directoryMap,
    knownDirs,
    fileMap,
    gitTreeItems,
  };
}

function createSnapshotCache() {
  return {
    manifest: null as StaticRepoManifest | null,
    inFlightManifest: null as Promise<StaticRepoManifest> | null,
    branchIndex: null as BranchIndex | null,
    inFlightBranchIndex: null as Promise<BranchIndex> | null,
  };
}

type SnapshotCache = ReturnType<typeof createSnapshotCache>;
let snapshotCache = createSnapshotCache();

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted === true) {
    throw createAbortError("Request aborted");
  }
}

async function fetchJsonWithSignal(
  url: string,
  signal?: AbortSignal,
  cache?: RequestCache,
): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    ...(signal !== undefined ? { signal } : {}),
    ...(cache !== undefined ? { cache } : {}),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status.toString()} ${response.statusText}`);
  }

  const data: unknown = await response.json();
  throwIfAborted(signal);
  return data;
}

async function getManifest(
  cache: SnapshotCache,
  signal?: AbortSignal,
): Promise<StaticRepoManifest> {
  throwIfAborted(signal);
  if (cache.manifest !== null) {
    return cache.manifest;
  }

  if (signal === undefined && cache.inFlightManifest !== null) {
    return cache.inFlightManifest;
  }

  const manifestPath = `${getDataConfig().staticBasePath}/manifest.json`;
  const manifestUrl = buildAbsoluteAppUrl(manifestPath);

  const task = fetchJsonWithSignal(manifestUrl, signal, "no-cache")
    .then((data) => {
      if (!isStaticRepoManifest(data)) {
        throw new Error("静态仓库清单 manifest.json 格式无效");
      }
      cache.manifest ??= data;
      return cache.manifest;
    })
    .catch((error: unknown) => {
      if (isAbortError(error)) {
        throw createAbortError("Request aborted");
      }
      throw error;
    });

  if (signal === undefined) {
    cache.inFlightManifest = task.finally(() => {
      cache.inFlightManifest = null;
    });
    return cache.inFlightManifest;
  }

  return task;
}

export async function getStaticSnapshotId(signal?: AbortSignal): Promise<string> {
  const manifest = await getManifest(snapshotCache, signal);
  return JSON.stringify([
    manifest.version,
    manifest.generatedAt,
    manifest.repo.owner,
    manifest.repo.name,
  ]);
}

async function loadBranchIndex(
  cache: SnapshotCache,
  manifest: StaticRepoManifest,
  signal?: AbortSignal,
): Promise<BranchIndex> {
  throwIfAborted(signal);
  if (cache.branchIndex !== null) {
    return cache.branchIndex;
  }

  if (signal === undefined && cache.inFlightBranchIndex !== null) {
    return cache.inFlightBranchIndex;
  }

  const branch = manifest.repo.defaultBranch;
  const task = (async (): Promise<BranchIndex> => {
    const branchEntry = getBranchEntry(manifest, branch);
    if (branchEntry === undefined) {
      throw new Error(`静态快照未包含分支: ${branch}`);
    }

    const treeUrl = buildAbsoluteAppUrl(branchEntry.treePath);
    const rawTree = await fetchJsonWithSignal(treeUrl, signal);
    if (!isStaticBranchTreePayload(rawTree)) {
      throw new Error(`静态分支索引格式无效: ${branch}`);
    }
    if (
      rawTree.version !== manifest.version ||
      rawTree.generatedAt !== manifest.generatedAt ||
      rawTree.branch !== branch ||
      rawTree.branchKey !== branchEntry.branchKey ||
      rawTree.commitSha !== branchEntry.commitSha
    ) {
      throw new Error(`静态分支索引与快照清单不匹配: ${branch}`);
    }

    cache.branchIndex = buildBranchIndex(rawTree, manifest);
    return cache.branchIndex;
  })().catch((error: unknown) => {
    if (isAbortError(error)) {
      throw createAbortError("Request aborted");
    }
    throw error;
  });

  if (signal === undefined) {
    cache.inFlightBranchIndex = task.finally(() => {
      cache.inFlightBranchIndex = null;
    });
    return cache.inFlightBranchIndex;
  }

  return task;
}

export function clearStaticDataProviderCache(): void {
  // New requests use a new cache even if an earlier manifest or tree fetch is still running.
  snapshotCache = createSnapshotCache();
}

export const staticDataProvider: RepoDataProvider = {
  async getRepoInfo(signal?: AbortSignal): Promise<RepoMetadata> {
    const { repo } = await getManifest(snapshotCache, signal);
    return {
      repoOwner: repo.owner,
      repoName: repo.name,
      repoBranch: repo.defaultBranch,
    };
  },

  async getContents(path: string, branch?: string, signal?: AbortSignal): Promise<GitHubContent[]> {
    const cache = snapshotCache;
    const manifest = await getManifest(cache, signal);
    const requestedBranch = branch?.trim() ?? "";
    if (requestedBranch !== "" && requestedBranch !== manifest.repo.defaultBranch) {
      throw new Error(`静态快照只提供默认分支: ${manifest.repo.defaultBranch}`);
    }
    const index = await loadBranchIndex(cache, manifest, signal);
    const lookupDir = normalizeStaticLookupDir(path);

    if (!index.knownDirs.has(lookupDir)) {
      throw new Error(`目录不存在: ${lookupDir === "" ? "/" : lookupDir}`);
    }

    const items = index.directoryMap.get(lookupDir) ?? [];
    const cloned = cloneGitHubContents(items);
    return filterAndNormalizeGitHubContents(cloned, {
      excludeHidden: false,
      excludeFiles: [...INITIAL_CONTENT_EXCLUDE_FILES],
    });
  },

  async getBranchTree(branch: string, signal?: AbortSignal): Promise<GitTreeItem[] | null> {
    const trimmed = branch.trim();
    if (trimmed === "") {
      return null;
    }

    const cache = snapshotCache;
    const manifest = await getManifest(cache, signal);
    if (trimmed !== manifest.repo.defaultBranch) {
      return null;
    }

    const index = await loadBranchIndex(cache, manifest, signal);
    return index.gitTreeItems;
  },

  resolveAssetUrl(repoRelativePath: string, branch: string): ResolvedAssetLocation | null {
    const index = snapshotCache.branchIndex;
    const requestedBranch = branch.trim();
    if (index === null || (requestedBranch !== "" && requestedBranch !== index.branch)) {
      return null;
    }

    const normalizedPath = normalizeFilePath(repoRelativePath).replace(/\/+$/u, "");
    const entry = index.fileMap.get(normalizedPath);
    const downloadUrl = entry?.item.download_url ?? null;
    if (entry === undefined || downloadUrl === null) {
      return null;
    }

    return {
      url: downloadUrl,
      storage: entry.storage,
    };
  },

  clearCache: clearStaticDataProviderCache,
};
