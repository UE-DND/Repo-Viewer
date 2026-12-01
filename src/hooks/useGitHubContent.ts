import { useEffect, useState } from "react";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { staticDataProvider, type RepoMetadata } from "@/services/github/providers";
import { logger } from "@/utils/logging/logger";
import { usePathManagement } from "./github/usePathManagement";
import { useContentLoading } from "./github/useContentLoading";
import { useReadmeContent } from "./github/useReadmeContent";

type SnapshotState = { status: "loading" | "failed" } | ({ status: "ready" } & RepoMetadata);

export function useGitHubContent() {
  const staticMode = isStaticDataMode();
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<SnapshotState>({ status: "loading" });
  const snapshotMetadata = snapshot.status === "ready" ? snapshot : undefined;
  const repo = staticMode ? snapshotMetadata : getGithubConfig();
  const repositoryReady = repo !== undefined;
  const repoBranch = repo?.repoBranch ?? "";
  const { route, navigate, closePreview } = usePathManagement(repositoryReady);
  const content = useContentLoading(route.path, repoBranch, repositoryReady);
  const readme = useReadmeContent(content.loading ? [] : content.contents, route.path, repoBranch);
  const snapshotFailed = staticMode && snapshot.status === "failed";

  useEffect(() => {
    if (!staticMode || snapshot.status !== "loading") {
      return;
    }
    let cancelled = false;

    const loadSnapshot = async (): Promise<void> => {
      try {
        const metadata = await staticDataProvider.getRepoInfo();
        if (!cancelled) {
          setSnapshot({ ...metadata, status: "ready" });
        }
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
  }, [snapshot.status, staticMode]);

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
    repoOwner: repo?.repoOwner ?? "",
    repoName: repo?.repoName ?? "",
    repositoryReady,
    repoBranch,
  };
}
