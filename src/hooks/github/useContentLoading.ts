import { useState, useEffect, useMemo, useRef } from "react";
import type { GitHubContent } from "@/types";
import { GitHub } from "@/services/github";
import { logger } from "@/utils/logging/logger";
import { handleError } from "@/utils/error/errorHandler";
import {
  getNetworkAwareErrorMessage,
  isOfflineEnvironment,
} from "@/utils/network/apiResponseGuards";
import { processContents } from "@/utils/content";
import { getFeaturesConfig, isStaticDataMode } from "@/config";
import { isAbortError } from "@/utils/network/abort";
import type { ContentLoadingState } from "./types";

type ContentSource = "cache" | "hydration" | "network";

interface LoadedDirectory {
  path: string;
  branch: string;
  contents: GitHubContent[];
  error: string | null;
  refreshRequest: object | null;
}

const EMPTY_CONTENTS: GitHubContent[] = [];

export function useContentLoading(
  path: string,
  branch: string,
  enabled: boolean,
): ContentLoadingState {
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
    const source: { current: ContentSource } = { current: "network" };

    const load = async () => {
      try {
        const data = await GitHub.Content.getContents(path, signal, {
          branch,
          forceRefresh,
          onSource: (nextSource) => {
            source.current = nextSource;
          },
        });
        if (signal.aborted) {
          return;
        }
        setDirectory({ path, branch, contents: data, error: null, refreshRequest });

        if (
          !forceRefresh &&
          path === "" &&
          source.current !== "network" &&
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
          handleError(error, "useContentLoading.loadContents");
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
    };
    void load();
    return () => {
      controller.abort();
    };
  }, [path, branch, refreshRequest, enabled]);

  const active = directory?.path === path && directory.branch === branch ? directory : null;
  const allContents = active?.contents ?? EMPTY_CONTENTS;
  const contents = useMemo(() => {
    const { homepageFilter } = getFeaturesConfig();
    return processContents(allContents, path === "", homepageFilter);
  }, [allContents, path]);

  return {
    contents,
    allContents,
    loading: active === null || active.refreshRequest !== refreshRequest,
    error: active?.error ?? null,
    refresh: () => {
      setRefreshRequest({});
    },
  };
}
