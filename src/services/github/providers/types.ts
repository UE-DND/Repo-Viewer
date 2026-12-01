import type { GitHubContent, StaticFileStorage } from "@/types";
import type { GitTreeItem } from "../core/search/trees";

export interface RepoMetadata {
  repoOwner: string;
  repoName: string;
  defaultBranch?: string;
}

export interface ResolvedAssetLocation {
  url: string;
  storage: StaticFileStorage;
}

export interface RepoDataProvider {
  getRepoInfo: (signal?: AbortSignal) => Promise<RepoMetadata>;
  getBranches: (signal?: AbortSignal) => Promise<string[]>;
  getContents: (path: string, branch: string, signal?: AbortSignal) => Promise<GitHubContent[]>;
  getBranchTree: (branch: string, signal?: AbortSignal) => Promise<GitTreeItem[] | null>;
  resolveAssetUrl: (repoRelativePath: string, branch: string) => ResolvedAssetLocation | null;
  clearCache: () => void;
}
