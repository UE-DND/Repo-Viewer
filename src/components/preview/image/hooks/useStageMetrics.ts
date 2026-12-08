import { useMemo } from "react";

interface ContainerSize {
  width: number;
  height: number;
}

interface UseStageMetricsOptions {
  containerSize: ContainerSize;
  dominantAspectRatio: number;
  isSmallScreen: boolean;
}

interface StageMetrics {
  width: number;
  height: number;
  availableWidth: number;
  availableHeight: number;
}

/**
 * 舞台尺寸计算 Hook
 *
 * 根据容器尺寸和宽高比计算图片显示区域的最佳尺寸
 */
export function useStageMetrics({
  containerSize,
  dominantAspectRatio,
  isSmallScreen,
}: UseStageMetricsOptions): StageMetrics | null {
  return useMemo(() => {
    if (containerSize.width <= 0 || containerSize.height <= 0) {
      return null;
    }

    const insetScale = isSmallScreen ? 0.94 : 0.9;
    const availableWidth = containerSize.width * insetScale;
    const availableHeight = containerSize.height * insetScale;
    const width = Math.min(availableWidth, availableHeight * dominantAspectRatio);
    const height = width / dominantAspectRatio;

    return {
      width,
      height,
      availableWidth,
      availableHeight,
    };
  }, [containerSize.height, containerSize.width, dominantAspectRatio, isSmallScreen]);
}
