import { getDataConfig } from "@/config";
import type {
  GitHubContent,
  StaticBranchTreePayload,
  StaticFileStorage,
  StaticRepoManifest,
  StaticTreeEntry,
} from "@/types";
import { throwIfAborted } from "@/utils/network/abort";
import { buildAbsoluteAppUrl, buildAppPath } from "@/utils/routing/basePath";

import { INITIAL_CONTENT_EXCLUDE_FILES } from "../core/content/hydrationStore";
import { normalizeFilePath } from "../core/content/pathUtils";
import type { GitTreeItem } from "../core/search/trees";
import { filterAndNormalizeGitHubContents } from "../schemas/apiSchemas";
import { buildGitHubRawUrl, buildGitHubWebUrl, encodeStaticPathSegments } from "./staticAssetUrl";

export interface RepoMetadata {
  repoOwner: string;
  repoName: string;
  repoBranch: string;
}

export interface ResolvedAssetLocation {
  url: string;
  storage: StaticFileStorage;
}

interface BranchIndex {
  branch: string;
  directoryMap: Map<string, GitHubContent[]>;
  fileMap: Map<string, { item: GitHubContent; storage: StaticFileStorage }>;
  gitTreeItems: GitTreeItem[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isStorage = (v: unknown): v is StaticFileStorage =>
  v === "bundled" || v === "remote" || v === "lfs";

const isStaticRepoManifest = (v: unknown): v is StaticRepoManifest =>
  isRecord(v) &&
  typeof v["version"] === "number" &&
  typeof v["generatedAt"] === "string" &&
  typeof v["maxFileSize"] === "number" &&
  isRecord(v["repo"]) &&
  typeof v["repo"]["owner"] === "string" &&
  typeof v["repo"]["name"] === "string" &&
  typeof v["repo"]["defaultBranch"] === "string" &&
  v["repo"]["defaultBranch"].trim() !== "" &&
  isRecord(v["branches"]) &&
  Object.hasOwn(v["branches"], v["repo"]["defaultBranch"]) &&
  Object.values(v["branches"]).every(
    (e) =>
      isRecord(e) &&
      typeof e["branchKey"] === "string" &&
      typeof e["treePath"] === "string" &&
      (e["commitSha"] === undefined || typeof e["commitSha"] === "string"),
  );

const isStaticTreeEntry = (v: unknown): v is StaticTreeEntry =>
  isRecord(v) &&
  typeof v["name"] === "string" &&
  typeof v["path"] === "string" &&
  (v["type"] === "file" || v["type"] === "dir") &&
  typeof v["sha"] === "string" &&
  (v["storage"] === undefined || isStorage(v["storage"])) &&
  (v["downloadPath"] === undefined || typeof v["downloadPath"] === "string") &&
  (v["remoteUrl"] === undefined || typeof v["remoteUrl"] === "string");

const isStaticBranchTreePayload = (v: unknown): v is StaticBranchTreePayload =>
  isRecord(v) &&
  typeof v["version"] === "number" &&
  typeof v["generatedAt"] === "string" &&
  typeof v["branch"] === "string" &&
  typeof v["branchKey"] === "string" &&
  (v["commitSha"] === undefined || typeof v["commitSha"] === "string") &&
  Array.isArray(v["entries"]) &&
  v["entries"].every(isStaticTreeEntry);

function resolveEntryDownloadUrl(
  entry: StaticTreeEntry,
  cleanPath: string,
  manifest: StaticRepoManifest,
  branch: string,
  commitSha?: string,
): { downloadUrl: string | null; storage: StaticFileStorage } {
  if (entry.type === "dir") {
    return { downloadUrl: null, storage: "bundled" };
  }
  const storage: StaticFileStorage = entry.storage ?? "bundled";
  if (storage === "bundled" && entry.downloadPath !== undefined && entry.downloadPath !== "") {
    return {
      downloadUrl: buildAppPath(encodeStaticPathSegments(entry.downloadPath)),
      storage: "bundled",
    };
  }
  if (entry.remoteUrl !== undefined && entry.remoteUrl.trim() !== "") {
    return { downloadUrl: entry.remoteUrl.trim(), storage };
  }
  const ref = commitSha !== undefined && commitSha.trim() !== "" ? commitSha.trim() : branch;
  return {
    downloadUrl: buildGitHubRawUrl(manifest.repo.owner, manifest.repo.name, ref, cleanPath),
    storage,
  };
}

function buildBranchIndex(
  payload: StaticBranchTreePayload,
  manifest: StaticRepoManifest,
): BranchIndex {
  const directoryMap = new Map<string, GitHubContent[]>([["", []]]);
  const fileMap = new Map<string, { item: GitHubContent; storage: StaticFileStorage }>();
  const gitTreeItems: GitTreeItem[] = [];
  const { owner, name } = manifest.repo;

  const ensureDir = (dir: string): GitHubContent[] => {
    let bucket = directoryMap.get(dir);
    if (bucket === undefined) {
      bucket = [];
      directoryMap.set(dir, bucket);
    }
    return bucket;
  };

  for (const entry of payload.entries) {
    const cleanPath = normalizeFilePath(entry.path).replace(/\/+$/u, "");
    if (cleanPath === "") {
      continue;
    }
    const slash = cleanPath.lastIndexOf("/");
    const parentDir = slash === -1 ? "" : cleanPath.slice(0, slash);
    const htmlUrl =
      entry.htmlUrl ??
      buildGitHubWebUrl(
        owner,
        name,
        payload.branch,
        cleanPath,
        entry.type === "dir" ? "tree" : "blob",
      );

    if (entry.type === "dir") {
      ensureDir(cleanPath);
      ensureDir(parentDir).push({
        name: entry.name,
        path: cleanPath,
        type: "dir",
        sha: entry.sha,
        download_url: null,
        html_url: htmlUrl,
      });
      gitTreeItems.push({ path: cleanPath, type: "tree", sha: entry.sha, htmlUrl });
      continue;
    }

    const { downloadUrl, storage } = resolveEntryDownloadUrl(
      entry,
      cleanPath,
      manifest,
      payload.branch,
      payload.commitSha,
    );
    const sizeField = entry.size !== undefined ? { size: entry.size } : {};
    const fileItem: GitHubContent = {
      name: entry.name,
      path: cleanPath,
      type: "file",
      sha: entry.sha,
      download_url: downloadUrl,
      staticStorage: storage,
      html_url: htmlUrl,
      ...sizeField,
    };
    ensureDir(parentDir).push(fileItem);
    fileMap.set(cleanPath, { item: fileItem, storage });
    gitTreeItems.push({
      path: cleanPath,
      type: "blob",
      sha: entry.sha,
      downloadUrl,
      htmlUrl,
      staticStorage: storage,
      ...sizeField,
    });
  }

  return { branch: payload.branch, directoryMap, fileMap, gitTreeItems };
}

interface CacheSlot<T> {
  value: T | null;
  inFlight: Promise<T> | null;
}

function createSnapshotCache() {
  return {
    manifest: { value: null, inFlight: null } as CacheSlot<StaticRepoManifest>,
    branchIndex: { value: null, inFlight: null } as CacheSlot<BranchIndex>,
  };
}

let snapshotCache = createSnapshotCache();

async function fetchJson(
  url: string,
  signal?: AbortSignal,
  cache?: RequestCache,
): Promise<unknown> {
  const res = await fetch(url, {
    method: "GET",
    ...(signal !== undefined ? { signal } : {}),
    ...(cache !== undefined ? { cache } : {}),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  const data: unknown = await res.json();
  throwIfAborted(signal);
  return data;
}

function loadCachedOnce<T>(
  slot: CacheSlot<T>,
  loader: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  throwIfAborted(signal);
  if (slot.value !== null) {
    return Promise.resolve(slot.value);
  }
  if (signal === undefined && slot.inFlight !== null) {
    return slot.inFlight;
  }
  const task = loader().then((result) => {
    slot.value ??= result;
    return slot.value;
  });
  if (signal === undefined) {
    slot.inFlight = task.finally(() => {
      slot.inFlight = null;
    });
    return slot.inFlight;
  }
  return task;
}

function getManifest(
  cache: ReturnType<typeof createSnapshotCache>,
  signal?: AbortSignal,
): Promise<StaticRepoManifest> {
  return loadCachedOnce(
    cache.manifest,
    async () => {
      const data = await fetchJson(
        buildAbsoluteAppUrl(`${getDataConfig().staticBasePath}/manifest.json`),
        signal,
        "no-cache",
      );
      if (!isStaticRepoManifest(data)) {
        throw new Error("静态仓库清单 manifest.json 格式无效");
      }
      return data;
    },
    signal,
  );
}

function loadBranchIndex(
  cache: ReturnType<typeof createSnapshotCache>,
  manifest: StaticRepoManifest,
  signal?: AbortSignal,
): Promise<BranchIndex> {
  return loadCachedOnce(
    cache.branchIndex,
    async () => {
      const branch = manifest.repo.defaultBranch;
      const branchEntry = Object.hasOwn(manifest.branches, branch)
        ? manifest.branches[branch]
        : undefined;
      if (branchEntry === undefined) {
        throw new Error(`静态快照未包含分支: ${branch}`);
      }
      const rawTree = await fetchJson(buildAbsoluteAppUrl(branchEntry.treePath), signal);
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
      return buildBranchIndex(rawTree, manifest);
    },
    signal,
  );
}

export async function getStaticSnapshotId(signal?: AbortSignal): Promise<string> {
  const m = await getManifest(snapshotCache, signal);
  return JSON.stringify([m.version, m.generatedAt, m.repo.owner, m.repo.name]);
}

export function clearStaticDataProviderCache(): void {
  // New requests use a new cache even if an earlier manifest or tree fetch is still running.
  snapshotCache = createSnapshotCache();
}

export const staticDataProvider = {
  async getRepoInfo(signal?: AbortSignal): Promise<RepoMetadata> {
    const { repo } = await getManifest(snapshotCache, signal);
    return { repoOwner: repo.owner, repoName: repo.name, repoBranch: repo.defaultBranch };
  },

  async getContents(path: string, branch?: string, signal?: AbortSignal): Promise<GitHubContent[]> {
    const cache = snapshotCache;
    const manifest = await getManifest(cache, signal);
    const requested = branch?.trim() ?? "";
    if (requested !== "" && requested !== manifest.repo.defaultBranch) {
      throw new Error(`静态快照只提供默认分支: ${manifest.repo.defaultBranch}`);
    }
    const index = await loadBranchIndex(cache, manifest, signal);
    const lookupDir = path.replace(/^\/+|\/+$/u, "").replace(/\/+/gu, "/");
    const items = index.directoryMap.get(lookupDir);
    if (items === undefined) {
      throw new Error(`目录不存在: ${lookupDir}`);
    }
    return filterAndNormalizeGitHubContents(items, {
      excludeHidden: false,
      excludeFiles: INITIAL_CONTENT_EXCLUDE_FILES,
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
    return (await loadBranchIndex(cache, manifest, signal)).gitTreeItems;
  },

  resolveAssetUrl(repoRelativePath: string, branch: string): ResolvedAssetLocation | null {
    const index = snapshotCache.branchIndex.value;
    const requested = branch.trim();
    if (index === null || (requested !== "" && requested !== index.branch)) {
      return null;
    }
    const entry = index.fileMap.get(normalizeFilePath(repoRelativePath).replace(/\/+$/u, ""));
    const url = entry?.item.download_url ?? null;
    return entry !== undefined && url !== null ? { url, storage: entry.storage } : null;
  },

  clearCache: clearStaticDataProviderCache,
};
