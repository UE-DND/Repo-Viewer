import React, { useEffect, useRef, useState } from "react";
import { useSnackbar } from "notistack";
import { useI18n } from "@/contexts/I18nContext";
import { GitHub } from "@/services/github";
import {
  canClosePreviewWithBack,
  getRepoHistoryOptions,
  hasSameRepoRoute,
  readRepoRoute,
  writeRepoRoute,
  type RepoRoute,
} from "@/utils/routing/urlManager";

export function usePathManagement(defaultBranch: string, repositoryReady: boolean) {
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useI18n();
  const [route, setRoute] = useState(() => {
    const initial = readRepoRoute(defaultBranch);
    return repositoryReady
      ? { ...initial, branch: GitHub.Branch.setCurrentBranch(initial.branch) }
      : initial;
  });
  const routeRef = useRef(route);

  // Keep the history listener and the pending snapshot initialization on the same callback.
  const restoreRoute = React.useCallback(
    (activeDefaultBranch: string): void => {
      const target = readRepoRoute(activeDefaultBranch);
      const branch = GitHub.Branch.setCurrentBranch(target.branch);
      const restored = { ...target, branch };
      if (branch !== target.branch) {
        writeRepoRoute(restored, activeDefaultBranch, { replace: true });
        enqueueSnackbar(
          t("ui.branch.snapshotFallback", { branch: target.branch, fallback: branch }),
          { variant: "warning" },
        );
      }
      if (!hasSameRepoRoute(routeRef.current, restored)) {
        routeRef.current = restored;
        setRoute(restored);
      }
    },
    [enqueueSnackbar, t],
  );

  useEffect(() => {
    if (!repositoryReady) {
      return;
    }
    const synchronizeLocation = () => {
      restoreRoute(defaultBranch);
    };

    window.addEventListener("popstate", synchronizeLocation);
    window.addEventListener("hashchange", synchronizeLocation);
    return () => {
      window.removeEventListener("popstate", synchronizeLocation);
      window.removeEventListener("hashchange", synchronizeLocation);
    };
  }, [defaultBranch, repositoryReady, restoreRoute]);

  const navigate = React.useCallback(
    (target: RepoRoute, replace = false) => {
      if (!repositoryReady) {
        return;
      }
      const previous = routeRef.current;
      const next = { ...target, branch: GitHub.Branch.setCurrentBranch(target.branch) };
      if (hasSameRepoRoute(previous, next)) {
        return;
      }

      const options = getRepoHistoryOptions(previous, next, replace, canClosePreviewWithBack());
      writeRepoRoute(next, defaultBranch, options);
      routeRef.current = next;
      setRoute(next);
      if (
        (previous.path !== next.path || previous.branch !== next.branch) &&
        next.anchor === undefined
      ) {
        window.scrollTo({ top: 0 });
      }
    },
    [defaultBranch, repositoryReady],
  );

  const closePreview = React.useCallback(() => {
    const current = routeRef.current;
    if (current.preview === undefined) {
      return;
    }
    if (canClosePreviewWithBack()) {
      window.history.back();
    } else {
      navigate({ path: current.path, branch: current.branch }, true);
    }
  }, [navigate]);

  return { route, navigate, closePreview, restoreRoute };
}
