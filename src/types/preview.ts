/**
 * 预览相关类型定义
 */

import type { GitHubContent } from "./github";

export interface PreviewState {
  previewContent: string | null;
  previewingItem: GitHubContent | null;
  loadingPreview: boolean;
  previewType: "markdown" | "text" | "pdf" | "external" | null;
  imagePreviewUrl: string | null;
  previewingImageItem: GitHubContent | null;
}
