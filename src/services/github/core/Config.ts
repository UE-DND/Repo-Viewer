import { getGithubConfig } from "@/config";

const githubConfig = getGithubConfig();
export const GITHUB_REPO_OWNER = githubConfig.repoOwner;
export const GITHUB_REPO_NAME = githubConfig.repoName;
export const GITHUB_REPO_BRANCH = githubConfig.repoBranch;

export const GITHUB_API_BASE = "https://api.github.com";
