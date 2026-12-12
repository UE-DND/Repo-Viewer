import { useEffect, useRef, useState } from "react";
import type { GitHubContent } from "@/types";
import { GitHub } from "@/services/github";
import { logger } from "@/utils/logging/logger";
import {
  getNetworkAwareErrorMessage,
  isOfflineEnvironment,
} from "@/utils/network/apiResponseGuards";
import { processContents } from "@/utils/content/contentFilters";
import { getFeaturesConfig, isStaticDataMode } from "@/config";
import { isAbortError } from "@/utils/network/abort";

interface LoadedDirectory {
  path: string;
  branch: string;
  contents: GitHubContent[];
  error: string | null;
  refreshRequest: object | null;
}

const EMPTY_CONTENTS: GitHubContent[] = [];

export function useContentLoading(path: string, branch: string, enabled: boolean) {
  const [directory, setDirectory] = useState<LoadedDirectory | null>(null);
  const [refreshRequest, setRefreshRequest] = useState<object | null>(null);
  const handledRefresh = useRef<object | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const forceRefresh = refreshRequest !== handledRefresh.current;
    let source: "cache" | "hydration" | "network" = "network";

    void (async () => {
      try {
        const data = await GitHub.Content.getContents(path, signal, {
          branch,
          forceRefresh,
          onSource: (s) => {
            source = s;
          },
        });
        if (signal.aborted) {
          return;
        }
        setDirectory({ path, branch, contents: data, error: null, refreshRequest });

        if (
          !forceRefresh &&
          path === "" &&
          source !== "network" &&
          !isStaticDataMode() &&
          !isOfflineEnvironment()
        ) {
          try {
            const fresh = await GitHub.Content.getContents(path, signal, {
              branch,
              forceRefresh: true,
            });
            if (!signal.aborted) {
              setDirectory({ path, branch, contents: fresh, error: null, refreshRequest });
            }
          } catch (error) {
            if (!signal.aborted && !isAbortError(error)) {
              logger.debug("更新缓存的目录失败:", error);
            }
          }
        }
      } catch (error) {
        if (!signal.aborted && !isAbortError(error)) {
          logger.error("获取目录内容失败:", error);
          setDirectory({
            path,
            branch,
            contents: EMPTY_CONTENTS,
            refreshRequest,
            error: getNetworkAwareErrorMessage(error, "获取目录内容失败"),
          });
        }
      } finally {
        if (!signal.aborted && forceRefresh) {
          handledRefresh.current = refreshRequest;
        }
      }
    })();

    return () => controller.abort();
  }, [path, branch, refreshRequest, enabled]);

  const active = directory?.path === path && directory.branch === branch ? directory : null;
  const allContents = active?.contents ?? EMPTY_CONTENTS;

  return {
    contents: processContents(allContents, path === "", getFeaturesConfig().homepageFilter),
    allContents,
    loading: active === null || active.refreshRequest !== refreshRequest,
    error: active?.error ?? null,
    refresh: () => setRefreshRequest({}),
  };
}
