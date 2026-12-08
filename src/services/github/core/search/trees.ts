/**
 * Git Trees API 模块
 *
 * 提供获取 Git 分支完整文件树的功能，支持递归获取所有文件和目录。
 * API 模式统一走 `/api/github` 服务端代理，静态模式走构建期快照。
 *
 * @module search/trees
 */

import axios from "axios";
import { isStaticDataMode } from "@/config";
import type { StaticFileStorage } from "@/types";
import { SmartCache } from "@/utils/cache/SmartCache";
import { createAbortError, isAbortError } from "@/utils/network/abort";

import { staticDataProvider } from "../../providers";

export interface GitTreeItem {
  path?: string;
  type?: string;
  size?: number;
  url?: string;
  sha?: string;
  downloadUrl?: string | null;
  htmlUrl?: string;
  staticStorage?: StaticFileStorage;
}

interface GitRefResponse {
  object?: {
    sha?: string;
  };
}

export interface BranchTreeListing {
  tree: GitTreeItem[];
  truncated: boolean;
}

const TREE_CACHE_TTL = 5 * 60 * 1000;
const TREE_CACHE_MAX_SIZE = 24;

function createBranchTreeCache() {
  return {
    results: new SmartCache<string, BranchTreeListing>({
      maxSize: TREE_CACHE_MAX_SIZE,
      ttl: TREE_CACHE_TTL,
      ttlMode: "sliding",
      cleanupThreshold: 0.75,
      cleanupRatio: 0.25,
    }),
    inFlight: new Map<string, Promise<BranchTreeListing | null>>(),
  };
}

let branchTreeCache = createBranchTreeCache();

function normalizeSha(value: string | undefined): string | null {
  const normalized = value?.trim();
  return normalized !== undefined && normalized !== "" ? normalized : null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted === true) {
    throw createAbortError("Request aborted");
  }
}

export async function resolveBranchHeadSha(
  branch: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    action: "getGitRef",
    ref: `heads/${branch}`,
  });

  const response = await axios.get(
    `/api/github?${query.toString()}`,
    signal !== undefined ? { signal } : undefined,
  );
  const data = response.data as GitRefResponse;
  return normalizeSha(data.object?.sha);
}

async function fetchTreeViaServerApi(
  branch: string,
  signal?: AbortSignal,
): Promise<BranchTreeListing | null> {
  const query = new URLSearchParams({
    action: "getTree",
    branch,
    recursive: "1",
  });
  const response = await axios.get(
    `/api/github?${query.toString()}`,
    signal !== undefined ? { signal } : undefined,
  );
  return parseTreeListing(response.data as { tree?: GitTreeItem[]; truncated?: boolean });
}

function parseTreeListing(payload: { tree?: GitTreeItem[]; truncated?: boolean } | null) {
  return Array.isArray(payload?.tree)
    ? { tree: payload.tree, truncated: payload.truncated === true }
    : null;
}

function getTreeCacheKey(branch: string, branchHeadSha: string | null): string {
  if (branchHeadSha !== null) {
    return `sha:${branchHeadSha}`;
  }

  return `branch:${branch}`;
}

export function clearBranchTreeCache(): void {
  // Requests already running keep writing to the cache they started with.
  branchTreeCache = createBranchTreeCache();
}

export async function getBranchTreeListing(
  branch: string,
  signal?: AbortSignal,
): Promise<BranchTreeListing | null> {
  const normalizedBranch = branch.trim();
  if (normalizedBranch === "") {
    return null;
  }

  if (isStaticDataMode()) {
    const tree = await staticDataProvider.getBranchTree(normalizedBranch, signal);
    return tree === null ? null : { tree, truncated: false };
  }

  const { results, inFlight } = branchTreeCache;
  let branchHeadSha: string | null = null;
  try {
    branchHeadSha = await resolveBranchHeadSha(normalizedBranch, signal);
  } catch (error) {
    if (isAbortError(error)) {
      throw createAbortError("Request aborted");
    }
    // Ref 查询失败时回退到分支名级别缓存，避免影响搜索可用性。
  }

  const cacheKey = getTreeCacheKey(normalizedBranch, branchHeadSha);
  const cached = results.get(cacheKey);
  if (cached !== null) {
    throwIfAborted(signal);
    return cached;
  }

  if (signal === undefined) {
    const inFlightRequest = inFlight.get(cacheKey);
    if (inFlightRequest !== undefined) {
      return inFlightRequest;
    }
  }

  const request = fetchTreeViaServerApi(normalizedBranch, signal)
    .then((tree) => {
      throwIfAborted(signal);
      // 仅缓存有效结果；malformed 响应（无 tree 数组）不缓存，避免暂时性故障被持久化为空搜索
      if (tree !== null) {
        results.set(cacheKey, tree);
      }
      return tree;
    })
    .catch((error: unknown) => {
      if (isAbortError(error)) {
        throw createAbortError("Request aborted");
      }
      throw error;
    });

  if (signal !== undefined) {
    return request;
  }

  const sharedRequest = request.finally(() => {
    inFlight.delete(cacheKey);
  });
  inFlight.set(cacheKey, sharedRequest);
  return sharedRequest;
}

export async function getBranchTree(
  branch: string,
  signal?: AbortSignal,
): Promise<GitTreeItem[] | null> {
  return (await getBranchTreeListing(branch, signal))?.tree ?? null;
}
