import type { GitHubContent } from "./github";

export type * from "./github";

export interface PreviewState {
  previewContent: string | null;
  previewingItem: GitHubContent | null;
  loadingPreview: boolean;
  previewType: "markdown" | "text" | "pdf" | "external" | null;
  imagePreviewUrl: string | null;
  previewingImageItem: GitHubContent | null;
}

export type DownloadState =
  | { name: string; phase: "preparing" | "downloading" | "saving" | "cancelling" }
  | { name: string; phase: "archiving"; completed: number; total: number }
  | null;

export interface DirectoryReadme {
  item: GitHubContent;
  content: string | null;
  loading: boolean;
}
