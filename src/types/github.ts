export type StaticFileStorage = "bundled" | "remote" | "lfs";

export interface GitHubContent {
  name: string;
  path: string;
  type: "file" | "dir";
  sha: string;
  size?: number;
  download_url: string | null;
  staticStorage?: StaticFileStorage;
  url?: string;
  html_url?: string;
  git_url?: string;
  _links?: { self: string; git: string; html: string };
}

export interface StaticBranchManifestEntry {
  branchKey: string;
  commitSha?: string;
  treePath: string;
  fileCount: number;
  bundledCount: number;
  remoteCount: number;
  lfsCount: number;
  bundledBytes: number;
}

export interface StaticRepoManifest {
  version: number;
  generatedAt: string;
  source: "local-git" | "local-dir" | "remote-tarball";
  maxFileSize: number;
  repo: { owner: string; name: string; defaultBranch: string };
  branches: Record<string, StaticBranchManifestEntry>;
}

export interface StaticTreeEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  sha: string;
  size?: number;
  storage?: StaticFileStorage;
  downloadPath?: string;
  remoteUrl?: string;
  htmlUrl?: string;
}

export interface StaticBranchTreePayload {
  version: number;
  generatedAt: string;
  branch: string;
  branchKey: string;
  commitSha?: string;
  entries: StaticTreeEntry[];
}

export interface BreadcrumbSegment {
  name: string;
  path: string;
}

export interface InitialContentDirectoryEntry {
  path: string;
  contents: GitHubContent[];
}

export interface InitialContentFileEntry {
  path: string;
  downloadUrl?: string | null;
  sha?: string;
  content: string;
  encoding?: "utf-8" | "base64";
}

export interface InitialContentHydrationPayload {
  version: number;
  generatedAt: string;
  branch: string;
  repo: { owner: string; name: string };
  directories: InitialContentDirectoryEntry[];
  files: InitialContentFileEntry[];
  metadata?: Record<string, unknown>;
}
