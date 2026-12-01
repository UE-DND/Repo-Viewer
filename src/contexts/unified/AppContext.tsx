import { useEffect, useState, type ReactNode } from "react";
import { useSnackbar } from "notistack";
import { useDownload } from "@/hooks/useDownload";
import DownloadProgress from "@/components/ui/DownloadProgress";
import { useFilePreview } from "@/hooks/useFilePreview";
import { useGitHubContent } from "@/hooks/useGitHubContent";
import { useI18n } from "@/contexts/I18nContext";
import { buildRepoHref, getFileName, getParentDirectory } from "@/utils/routing/urlManager";
import { ContentContext, PreviewContext, DownloadContext } from "./context";

export function AppContextProvider({ children }: { children: ReactNode }) {
  const content = useGitHubContent();
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useI18n();
  const { route, navigate, loading, error, allContents, repoBranch } = content;
  const download = useDownload(repoBranch, (message) => {
    enqueueSnackbar(message, { variant: "error" });
  });
  const { path, entry, preview, anchor } = route;
  const [previewRetry, setPreviewRetry] = useState(0);

  const previewPath =
    preview === undefined ? undefined : path === "" ? preview : `${path}/${preview}`;
  const item = allContents.find((file) => file.type === "file" && file.path === previewPath);
  const targetEntry = allContents.find((file) => file.path === entry);
  const previewState = useFilePreview(
    (message) => {
      enqueueSnackbar(message, { variant: "error" });
    },
    entry !== undefined ? undefined : item,
    repoBranch,
    previewRetry,
  );

  useEffect(() => {
    if (loading || error !== null || entry === undefined) {
      return;
    }
    if (targetEntry === undefined) {
      enqueueSnackbar(t("error.api.notFound"), { variant: "error" });
      navigate({ path }, true);
      return;
    }

    navigate(
      {
        path: targetEntry.type === "dir" ? targetEntry.path : path,
        ...(targetEntry.type === "file" ? { preview: targetEntry.name } : {}),
        ...(anchor !== undefined ? { anchor } : {}),
      },
      true,
    );
  }, [anchor, enqueueSnackbar, entry, error, loading, navigate, path, t, targetEntry]);

  return (
    <ContentContext.Provider
      value={{
        route,
        routeHref: buildRepoHref,
        navigateRoute: navigate,
        currentPath: path,
        repoBranch,
        contents: content.contents,
        readmeContent: content.readmeContent,
        loading,
        loadingReadme: content.loadingReadme,
        readmeLoaded: content.readmeLoaded,
        error,
        repositoryReady: content.repositoryReady,
        repoOwner: content.repoOwner,
        repoName: content.repoName,
        navigateTo: (target) => {
          navigate({ path: target });
        },
        refresh: content.refresh,
        handleRetry: content.refresh,
      }}
    >
      <PreviewContext.Provider
        value={{
          previewState,
          selectedFile: item,
          selectFile: (file) => {
            navigate({
              path: getParentDirectory(file.path),
              preview: getFileName(file.path),
            });
          },
          closePreview: content.closePreview,
          retryPreview: () => {
            setPreviewRetry((prev) => prev + 1);
          },
        }}
      >
        <DownloadContext.Provider value={download}>
          {children}
          <DownloadProgress />
        </DownloadContext.Provider>
      </PreviewContext.Provider>
    </ContentContext.Provider>
  );
}
