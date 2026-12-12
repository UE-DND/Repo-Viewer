import type { GitHubContent } from "@/types";

export interface MarkdownPreviewProps {
  readmeContent: string | null;
  loadingReadme: boolean;
  isSmallScreen: boolean;
  previewingItem?: GitHubContent | null;
}
