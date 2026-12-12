import { useEffect, useRef, useState } from "react";
import { isStaticDataMode } from "@/config";
import {
  searchBranchWithTreesApi,
  searchCodeWithApi,
  type CodeSearchResultItem,
} from "@/services/github/core/search";
import type { GitHubContent } from "@/types";
import { logger } from "@/utils/logging/logger";

export interface RepoSearchCodeItem extends CodeSearchResultItem {
  source: "code-search";
}

export interface RepoSearchApiItem extends GitHubContent {
  source: "github-api" | "static-tree";
  branch: string;
}

export type RepoSearchItem = RepoSearchCodeItem | RepoSearchApiItem;

export const sanitizeExtensions = (extensions: string[]): string[] => [
  ...new Set(extensions.map((v) => v.trim().toLowerCase().replace(/^\./, "")).filter(Boolean)),
];

export function mergeSearchResults(
  codeItems: RepoSearchCodeItem[],
  treesItems: RepoSearchApiItem[],
): RepoSearchItem[] {
  const seen = new Set(codeItems.map((i) => JSON.stringify([i.branch, i.path])));
  return [...codeItems, ...treesItems.filter((i) => !seen.has(JSON.stringify([i.branch, i.path])))];
}

export function useRepoSearch(branch: string) {
  const [searchBranch, setSearchBranch] = useState<string>();
  const [result, setResult] = useState<{
    keyword: string;
    items: RepoSearchItem[];
    incomplete: boolean;
  }>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef<AbortController | undefined>(undefined);
  const staticMode = isStaticDataMode();
  const searchesContent = !staticMode && branch === searchBranch;

  useEffect(() => {
    if (staticMode) {
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/github?action=getConfig&includeSearchBranch=1", {
          signal: controller.signal,
        });
        if (!res.ok) {
          return;
        }
        const payload = (await res.json()) as { status?: string; data?: { searchBranch?: string } };
        if (
          !controller.signal.aborted &&
          payload.status === "success" &&
          typeof payload.data?.searchBranch === "string"
        ) {
          setSearchBranch(payload.data.searchBranch);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          logger.debug("获取搜索默认分支配置失败:", error);
        }
      }
    })();
    return () => controller.abort();
  }, [staticMode]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const search = async (input: string, pathPrefix: string, extensionInput: string) => {
    const keyword = input.trim();
    if (keyword === "") {
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const { signal } = controller;
    setFailed(false);
    setResult(undefined);
    setLoading(true);
    const extensions = sanitizeExtensions(extensionInput.split(/[,，\s]+/u));

    try {
      const [paths, code] = await Promise.allSettled([
        searchBranchWithTreesApi(keyword, branch, pathPrefix, extensions, signal),
        searchesContent
          ? searchCodeWithApi({ keyword, branch, pathPrefix, extensions, limit: 100, signal })
          : Promise.resolve({ items: [], incomplete: false }),
      ]);
      if (signal.aborted) {
        return;
      }
      if (paths.status === "rejected" && (!searchesContent || code.status === "rejected")) {
        setFailed(true);
        return;
      }
      const treesItems =
        paths.status === "fulfilled"
          ? paths.value.items.map((item) => ({
              ...item,
              branch,
              source: staticMode ? ("static-tree" as const) : ("github-api" as const),
            }))
          : [];
      const codeItems =
        code.status === "fulfilled"
          ? code.value.items
              .filter((item) => pathPrefix === "" || item.path.startsWith(`${pathPrefix}/`))
              .map((item) => ({ ...item, source: "code-search" as const }))
          : [];
      setResult({
        keyword,
        items: mergeSearchResults(codeItems, treesItems),
        incomplete:
          paths.status === "rejected" ||
          paths.value.truncated ||
          code.status === "rejected" ||
          code.value.incomplete,
      });
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  };

  return { searchesContent, result, loading, failed, search };
}
