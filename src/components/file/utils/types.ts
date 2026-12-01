import type { GitHubContent } from "@/types";

export interface VirtualListItemData {
  contents: GitHubContent[];
  handleItemClick: (item: GitHubContent) => void;
  handleDownloadClick: (item: GitHubContent) => void;
  handleFolderDownloadClick: (item: GitHubContent) => void;
  currentPath: string;
  isScrolling: boolean;
  scrollSpeed: number;
  rowPaddingBottom: number;
}

export interface FileListLayoutMetrics {
  height: number;
  needsScrolling: boolean;
}
