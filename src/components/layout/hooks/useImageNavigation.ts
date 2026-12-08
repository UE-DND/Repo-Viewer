import { useMemo } from "react";
import type { GitHubContent } from "@/types";

interface UseImageNavigationOptions {
  imageFiles: GitHubContent[];
  currentPreviewingImage: GitHubContent | null;
  onSelectFile: (file: GitHubContent) => Promise<void> | void;
}

interface UseImageNavigationReturn {
  hasPrevious: boolean;
  hasNext: boolean;
  handlePreviousImage: () => void;
  handleNextImage: () => void;
}

/**
 * 图片导航 Hook
 *
 * 处理图片预览的上一张/下一张导航逻辑
 */
export function useImageNavigation({
  imageFiles,
  currentPreviewingImage,
  onSelectFile,
}: UseImageNavigationOptions): UseImageNavigationReturn {
  // 获取当前预览图片的索引
  const currentImageIndex = useMemo(() => {
    if (currentPreviewingImage === null) {
      return -1;
    }
    return imageFiles.findIndex((item) => item.path === currentPreviewingImage.path);
  }, [imageFiles, currentPreviewingImage]);

  const previousImage = imageFiles[currentImageIndex - 1];
  const nextImage = currentImageIndex >= 0 ? imageFiles[currentImageIndex + 1] : undefined;

  const handlePreviousImage = () => {
    if (previousImage !== undefined) {
      void onSelectFile(previousImage);
    }
  };

  const handleNextImage = () => {
    if (nextImage !== undefined) {
      void onSelectFile(nextImage);
    }
  };

  return {
    hasPrevious: previousImage !== undefined,
    hasNext: nextImage !== undefined,
    handlePreviousImage,
    handleNextImage,
  };
}
