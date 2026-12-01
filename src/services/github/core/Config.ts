import { getGithubConfig } from "@/config";

// 基础配置
const githubConfig = getGithubConfig();
export const GITHUB_REPO_OWNER = githubConfig.repoOwner;
export const GITHUB_REPO_NAME = githubConfig.repoName;
let defaultBranch = githubConfig.repoBranch;
let currentBranch = defaultBranch.trim();
let staticBranches: Set<string> | null = null;

// 工具函数
export const isDevEnvironment = import.meta.env.DEV;

// GitHub API 基础配置
export const GITHUB_API_BASE = "https://api.github.com";

/**
 * 获取默认分支名称
 */
export function getDefaultBranch(): string {
  return defaultBranch;
}

export function initializeStaticBranches(
  branches: string[],
  manifestDefault: string | undefined,
  requestedBranch: string,
): void {
  staticBranches = new Set(branches);
  defaultBranch =
    manifestDefault !== undefined && staticBranches.has(manifestDefault)
      ? manifestDefault
      : (branches[0] ?? defaultBranch);
  setCurrentBranch(requestedBranch);
}

/**
 * 获取当前活动分支名称
 */
export function getCurrentBranch(): string {
  return currentBranch;
}

/**
 * 设置当前活动分支
 */
export function setCurrentBranch(branch: string): string {
  const normalized = branch.trim();
  currentBranch =
    normalized !== "" && (staticBranches === null || staticBranches.has(normalized))
      ? normalized
      : defaultBranch;
  return currentBranch;
}

/**
 * 获取GitHub API的完整URL
 */
export function getApiUrl(path: string, branch?: string): string {
  const safePath = path.replace(/^\/+/, "");
  const branchValue = branch ?? currentBranch;
  const activeBranch = branchValue.trim() !== "" ? branchValue.trim() : defaultBranch;
  const encodedBranch = encodeURIComponent(activeBranch);
  const encodedPath =
    safePath.length > 0
      ? safePath
          .split("/")
          .map((segment) => encodeURIComponent(segment))
          .join("/")
      : "";
  const apiUrl = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${encodedPath}?ref=${encodedBranch}`;

  // 开发环境使用本地代理
  if (isDevEnvironment) {
    return `/github-api/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${encodedPath}?ref=${encodedBranch}`;
  }

  return apiUrl;
}
