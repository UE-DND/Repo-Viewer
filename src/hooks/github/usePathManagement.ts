import React, { useEffect, useRef, useState } from "react";
import {
  canClosePreviewWithBack,
  getRepoHistoryOptions,
  hasSameRepoRoute,
  readRepoRoute,
  writeRepoRoute,
  type RepoRoute,
} from "@/utils/routing/urlManager";

export function usePathManagement(repositoryReady: boolean) {
  const [route, setRoute] = useState(readRepoRoute);
  const routeRef = useRef(route);

  useEffect(() => {
    const synchronizeLocation = () => {
      const restored = readRepoRoute();
      if (!hasSameRepoRoute(routeRef.current, restored)) {
        routeRef.current = restored;
        setRoute(restored);
      }
    };

    window.addEventListener("popstate", synchronizeLocation);
    window.addEventListener("hashchange", synchronizeLocation);
    return () => {
      window.removeEventListener("popstate", synchronizeLocation);
      window.removeEventListener("hashchange", synchronizeLocation);
    };
  }, []);

  // The Markdown entry resolution effect depends on this callback.
  const navigate = React.useCallback(
    (next: RepoRoute, replace = false) => {
      if (!repositoryReady) {
        return;
      }
      const previous = routeRef.current;
      if (hasSameRepoRoute(previous, next)) {
        return;
      }

      const options = getRepoHistoryOptions(previous, next, replace, canClosePreviewWithBack());
      writeRepoRoute(next, options);
      routeRef.current = next;
      setRoute(next);
      if (previous.path !== next.path && next.anchor === undefined) {
        window.scrollTo({ top: 0 });
      }
    },
    [repositoryReady],
  );

  const closePreview = () => {
    const current = routeRef.current;
    if (current.preview === undefined) {
      return;
    }
    if (canClosePreviewWithBack()) {
      window.history.back();
    } else {
      navigate({ path: current.path }, true);
    }
  };

  return { route, navigate, closePreview };
}
