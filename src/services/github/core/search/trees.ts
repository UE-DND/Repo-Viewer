import axios from "axios";
import { isStaticDataMode } from "@/config";
import type { StaticFileStorage } from "@/types";
import { SmartCache } from "@/utils/cache/SmartCache";
import { createAbortError, isAbortError, throwIfAborted } from "@/utils/network/abort";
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

export interface BranchTreeListing {
  tree: GitTreeItem[];
  truncated: boolean;
}

const createBranchTreeCache = () => ({
  results: new SmartCache<string, BranchTreeListing>({
    maxSize: 24,
    ttl: 5 * 60 * 1000,
    ttlMode: "sliding",
    cleanupThreshold: 0.75,
    cleanupRatio: 0.25,
  }),
  inFlight: new Map<string, Promise<BranchTreeListing | null>>(),
});

let branchTreeCache = createBranchTreeCache();

export async function resolveBranchHeadSha(
  branch: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({ action: "getGitRef", ref: `heads/${branch}` });
  const { data } = await axios.get<{ object?: { sha?: string } }>(
    `/api/github?${query.toString()}`,
    signal !== undefined ? { signal } : undefined,
  );
  const sha = data.object?.sha?.trim();
  return sha !== undefined && sha !== "" ? sha : null;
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
    // Fall back to branch-name caching when ref lookup fails.
  }

  const cacheKey = branchHeadSha !== null ? `sha:${branchHeadSha}` : `branch:${normalizedBranch}`;
  const cached = results.get(cacheKey);
  if (cached !== null) {
    throwIfAborted(signal);
    return cached;
  }

  if (signal === undefined) {
    const existing = inFlight.get(cacheKey);
    if (existing !== undefined) {
      return existing;
    }
  }

  const query = new URLSearchParams({
    action: "getTree",
    branch: normalizedBranch,
    recursive: "1",
  });
  const request = axios
    .get<{ tree?: GitTreeItem[]; truncated?: boolean } | null>(
      `/api/github?${query.toString()}`,
      signal !== undefined ? { signal } : undefined,
    )
    .then(({ data }) => {
      throwIfAborted(signal);
      const listing = Array.isArray(data?.tree)
        ? { tree: data.tree, truncated: data.truncated === true }
        : null;
      if (listing !== null) {
        results.set(cacheKey, listing);
      }
      return listing;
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
  const shared = request.finally(() => inFlight.delete(cacheKey));
  inFlight.set(cacheKey, shared);
  return shared;
}

export async function getBranchTree(
  branch: string,
  signal?: AbortSignal,
): Promise<GitTreeItem[] | null> {
  return (await getBranchTreeListing(branch, signal))?.tree ?? null;
}
