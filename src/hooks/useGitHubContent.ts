import { useEffect, useState } from "react";
import { GitHub } from "@/services/github";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { staticDataProvider } from "@/services/github/providers";
import { logger } from "@/utils/logging/logger";
import { getBranchFromUrl } from "@/utils/routing/urlManager";
import { usePathManagement } from "./github/usePathManagement";
import { useBranchManagement } from "./github/useBranchManagement";
import { useContentLoading } from "./github/useContentLoading";
import { useReadmeContent } from "./github/useReadmeContent";

type SnapshotState =
  | { status: "loading" | "failed" }
  | {
      status: "ready";
      branches: string[];
      defaultBranch: string;
      repoOwner: string;
      repoName: string;
    };

export function useGitHubContent() {
  const staticMode = isStaticDataMode();
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<SnapshotState>({ status: "loading" });
  const snapshotMetadata = snapshot.status === "ready" ? snapshot : undefined;
  const repositoryReady = !staticMode || snapshotMetadata !== undefined;
  const githubConfig = getGithubConfig();
  const defaultBranch = snapshotMetadata?.defaultBranch ?? githubConfig.repoBranch;
  const { route, navigate, closePreview, restoreRoute } = usePathManagement(
    defaultBranch,
    repositoryReady,
  );
  const { path, branch } = route;
  const branchState = useBranchManagement(branch, defaultBranch, !staticMode);
  const content = useContentLoading(path, branch, repositoryReady);
  const readme = useReadmeContent(content.loading ? [] : content.contents, path, branch);
  const snapshotFailed = staticMode && snapshot.status === "failed";

  useEffect(() => {
    if (!staticMode || snapshot.status !== "loading") {
      return;
    }
    let cancelled = false;

    const loadSnapshot = async (): Promise<void> => {
      try {
        const branches = await staticDataProvider.getBranches();
        const metadata = await staticDataProvider.getRepoInfo();
        const requestedDefault = metadata.defaultBranch;
        const resolvedDefault =
          requestedDefault !== undefined && branches.includes(requestedDefault)
            ? requestedDefault
            : branches[0];

        if (resolvedDefault === undefined) {
          throw new Error("Snapshot has no branch");
        }
        if (cancelled) {
          return;
        }

        GitHub.Branch.initializeStaticBranches(branches, resolvedDefault, getBranchFromUrl());
        restoreRoute(resolvedDefault);
        setSnapshot({ ...metadata, status: "ready", defaultBranch: resolvedDefault, branches });
      } catch (error) {
        if (!cancelled) {
          logger.error("静态仓库清单加载失败:", error);
          setSnapshot({ status: "failed" });
        }
      }
    };

    void loadSnapshot();
    return () => {
      cancelled = true;
    };
  }, [restoreRoute, snapshot.status, staticMode]);

  const refresh = (): void => {
    if (!repositoryReady) {
      if (snapshotFailed) {
        staticDataProvider.clearCache();
        setSnapshot({ status: "loading" });
      }
      return;
    }
    content.refresh();
  };

  return {
    ...content,
    ...readme,
    route,
    navigate,
    closePreview,
    loading: content.loading && !snapshotFailed,
    error: snapshotFailed ? t("error.api.snapshotLoadFailed") : content.error,
    refresh,
    branches: staticMode ? (snapshotMetadata?.branches ?? []) : branchState.branches,
    branchLoading: staticMode ? snapshot.status === "loading" : branchState.branchLoading,
    repoOwner: snapshotMetadata?.repoOwner ?? (staticMode ? "" : githubConfig.repoOwner),
    repoName: snapshotMetadata?.repoName ?? (staticMode ? "" : githubConfig.repoName),
    repositoryReady,
    defaultBranch,
  };
}
