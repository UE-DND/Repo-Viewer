export const LIST_HEIGHT_CONFIG = {
  minVisibleItems: 1,
  maxVisibleItems: 15,
  veryFewItemsThreshold: 2,
  containerPadding: { few: { xs: 0.5, sm: 1 }, normal: { xs: 1, sm: 2 } },
} as const;

export const getRowMetrics = (isSmallScreen: boolean) => ({
  rowHeight: (isSmallScreen ? 40 : 48) + 8,
  rowPaddingBottom: 8,
});

export const getListPadding = (needsScrolling: boolean, isSmallScreen: boolean) =>
  needsScrolling
    ? { paddingTop: 0, paddingBottom: 8 }
    : { paddingTop: (isSmallScreen ? 16 : 20) - 4, paddingBottom: isSmallScreen ? 16 : 20 };

export function calculateLayoutMetrics({
  fileCount,
  rowHeight,
  isSmallScreen,
  hasReadmePreview,
  viewportHeight,
}: {
  fileCount: number;
  rowHeight: number;
  isSmallScreen: boolean;
  hasReadmePreview: boolean;
  viewportHeight: number;
}): { height: number; needsScrolling: boolean } {
  const maxAvailableHeight = Math.max(
    LIST_HEIGHT_CONFIG.minVisibleItems * rowHeight,
    viewportHeight - 230,
  );
  const contentHeight = fileCount * rowHeight;
  const needsScrolling = contentHeight > maxAvailableHeight || (!isSmallScreen && fileCount >= 10);

  if (!needsScrolling) {
    return { height: contentHeight, needsScrolling: false };
  }

  const hoverExtra = (isSmallScreen ? 4 : 6) + 2;
  let height = Math.min(
    Math.min(fileCount, LIST_HEIGHT_CONFIG.maxVisibleItems) * rowHeight + hoverExtra,
    maxAvailableHeight,
  );

  if (hasReadmePreview) {
    const reduction =
      fileCount <= LIST_HEIGHT_CONFIG.veryFewItemsThreshold
        ? 15
        : fileCount <= LIST_HEIGHT_CONFIG.maxVisibleItems
          ? 25
          : 30;
    height = Math.max(height - reduction, LIST_HEIGHT_CONFIG.minVisibleItems * rowHeight);
  }

  return { height, needsScrolling: true };
}
