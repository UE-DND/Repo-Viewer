import type { GitHubContent } from "@/types";
import type { CodeSearchResultItem } from "@/services/github/core/search";

export interface RepoSearchCodeItem extends CodeSearchResultItem {
  source: "code-search";
}

export interface RepoSearchApiItem extends GitHubContent {
  source: "github-api" | "static-tree";
  branch: string;
}

export type RepoSearchItem = RepoSearchCodeItem | RepoSearchApiItem;
