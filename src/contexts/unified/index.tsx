import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Context,
  type ReactNode,
} from "react";
import { useSnackbar } from "notistack";
import DownloadProgress from "@/components/ui/DownloadProgress";
import { useI18n } from "@/contexts/I18nContext";
import { useDownload } from "@/hooks/useDownload";
import { useFilePreview } from "@/hooks/useFilePreview";
import { useGitHubContent } from "@/hooks/useGitHubContent";
import type { DirectoryReadme, DownloadState, GitHubContent, PreviewState } from "@/types";
import {
  buildRepoHref,
  getFileName,
  getParentDirectory,
  type RepoRoute,
} from "@/utils/routing/urlManager";

export interface ContentContextValue {
  route: RepoRoute;
  routeHref: (target: RepoRoute) => string;
  navigateRoute: (target: RepoRoute) => void;
  currentPath: string;
  contents: GitHubContent[];
  readme: DirectoryReadme | null;
  loading: boolean;
  error: string | null;
  repositoryReady: boolean;
  repoOwner: string;
  repoName: string;
  repoBranch: string;
  navigateTo: (path: string) => void;
  handleRetry: () => void;
}

export interface PreviewContextValue {
  previewState: PreviewState;
  selectFile: (item: GitHubContent) => void;
  closePreview: () => void;
  retryPreview: () => void;
  selectedFile: GitHubContent | undefined;
}

export interface DownloadContextValue {
  downloadState: DownloadState;
  downloadFile: (item: GitHubContent) => Promise<void>;
  downloadFolder: (path: string, folderName: string) => Promise<void>;
  cancelDownload: () => void;
}

const ContentContext = createContext<ContentContextValue | null>(null);
const PreviewContext = createContext<PreviewContextValue | null>(null);
const DownloadContext = createContext<DownloadContextValue | null>(null);

function useRequiredContext<T>(context: Context<T | null>, name: string): T {
  const value = useContext(context);
  if (value === null) {
    throw new Error(`${name} 必须在 AppContextProvider 内部使用`);
  }
  return value;
}

export const useContentContext = (): ContentContextValue =>
  useRequiredContext(ContentContext, "useContentContext");
export const usePreviewContext = (): PreviewContextValue =>
  useRequiredContext(PreviewContext, "usePreviewContext");
export const useDownloadContext = (): DownloadContextValue =>
  useRequiredContext(DownloadContext, "useDownloadContext");

export function AppContextProvider({ children }: { children: ReactNode }) {
  const content = useGitHubContent();
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useI18n();
  const { route, navigate, loading, error, allContents, repoBranch } = content;
  const onError = (message: string) => {
    enqueueSnackbar(message, { variant: "error" });
  };
  const download = useDownload(repoBranch, onError);
  const { path, entry, preview, anchor } = route;
  const [previewRetry, setPreviewRetry] = useState(0);

  const previewPath =
    preview === undefined ? undefined : path === "" ? preview : `${path}/${preview}`;
  const item = allContents.find((file) => file.type === "file" && file.path === previewPath);
  const targetEntry = allContents.find((file) => file.path === entry);
  const previewState = useFilePreview(
    onError,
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
        readme: content.readme,
        loading,
        error,
        repositoryReady: content.repositoryReady,
        repoOwner: content.repoOwner,
        repoName: content.repoName,
        navigateTo: (target) => navigate({ path: target }),
        handleRetry: content.refresh,
      }}
    >
      <PreviewContext.Provider
        value={{
          previewState,
          selectedFile: item,
          selectFile: (file) =>
            navigate({ path: getParentDirectory(file.path), preview: getFileName(file.path) }),
          closePreview: content.closePreview,
          retryPreview: () => setPreviewRetry((prev) => prev + 1),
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
