import { useEffect, useEffectEvent, useState } from "react";
import { getDataConfig, isTokenMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { GitHub } from "@/services/github";
import { isBundledStaticAssetUrl } from "@/services/github/providers";
import type { GitHubContent, PreviewState } from "@/types";
import { getPreviewType } from "@/utils/files/fileHelpers";
import { formatFileSize } from "@/utils/format/formatters";
import { isAbortError } from "@/utils/network/abort";

const emptyPreview: PreviewState = {
  previewContent: null,
  previewingItem: null,
  loadingPreview: false,
  previewType: null,
  imagePreviewUrl: null,
  previewingImageItem: null,
};

export function useFilePreview(
  onError: (message: string) => void,
  item: GitHubContent | undefined,
  branch: string,
  retry = 0,
): PreviewState {
  const { t } = useI18n();
  const reportError = useEffectEvent((key: string, params?: Record<string, string>) => {
    onError(t(key, params));
  });
  const [loaded, setLoaded] = useState<{ key: string; content: string | null } | null>(null);
  const detectedType = item?.type === "file" ? getPreviewType(item.name) : null;
  const type = item?.staticStorage === "lfs" && detectedType !== "pdf" ? null : detectedType;
  const path = item?.path;
  const downloadUrl = item?.download_url;
  const size = item?.size;
  const textKey =
    type === "markdown" || type === "text"
      ? JSON.stringify([branch, path, item?.sha, downloadUrl, size, retry])
      : null;

  useEffect(() => {
    if (textKey === null || path === undefined) {
      return;
    }

    const controller = new AbortController();
    const limit = getDataConfig().maxTextPreviewBytes;

    const load = async () => {
      try {
        if (!downloadUrl) {
          reportError("error.preview.downloadLinkUnavailable");
          setLoaded({ key: textKey, content: null });
          return;
        }
        if (size !== undefined && size > limit) {
          reportError("error.preview.fileTooLarge", {
            size: formatFileSize(size),
            limit: formatFileSize(limit),
          });
          setLoaded({ key: textKey, content: null });
          return;
        }
        const content = await GitHub.Content.getFileContent(downloadUrl, controller.signal, {
          branch,
          path,
        });
        if (!controller.signal.aborted) {
          setLoaded({ key: textKey, content });
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        reportError(
          type === "markdown" ? "error.preview.markdownLoadFailed" : "error.preview.textLoadFailed",
          {
            message,
          },
        );
        setLoaded({ key: textKey, content: null });
      }
    };

    void load();
    return () => controller.abort();
  }, [branch, downloadUrl, path, size, textKey, type]);

  if (item?.type !== "file") {
    return emptyPreview;
  }
  if (type === "image" && downloadUrl) {
    const imagePreviewUrl = isBundledStaticAssetUrl(downloadUrl)
      ? downloadUrl
      : (GitHub.Proxy.transformImageUrl(downloadUrl, item.path, isTokenMode(), branch) ??
        downloadUrl);
    return { ...emptyPreview, previewingImageItem: item, imagePreviewUrl };
  }
  if (type === "markdown" || type === "text") {
    const current = loaded?.key === textKey ? loaded : null;
    return {
      ...emptyPreview,
      previewingItem: item,
      previewType: type,
      previewContent: current?.content ?? null,
      loadingPreview: current === null,
    };
  }
  return { ...emptyPreview, previewingItem: item, previewType: type === "pdf" ? type : "external" };
}
