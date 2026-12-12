import { useEffect, useState, type ReactElement } from "react";
import { Box } from "@mui/material";
import { List, useListCallbackRef, type RowComponentProps } from "react-window";
import { AutoSizer } from "react-virtualized-auto-sizer";
import FileListItem from "./FileListItem";
import {
  calculateLayoutMetrics,
  getListPadding,
  getRowMetrics,
  LIST_HEIGHT_CONFIG,
} from "./utils/fileListLayout";
import type { GitHubContent } from "@/types";
import { responsiveG3Styles } from "@/theme/g3Curves";
import { useOptimizedScroll } from "@/hooks/useOptimizedScroll";
import { contentSectionSpacing } from "@/components/layout/BreadcrumbNavigation";
import { useI18n } from "@/contexts/I18nContext";

interface FileListRowData {
  contents: GitHubContent[];
  handleItemClick: (item: GitHubContent) => void;
  handleDownloadClick: (item: GitHubContent) => void;
  handleFolderDownloadClick: (item: GitHubContent) => void;
  currentPath: string;
  rowPaddingBottom: number;
}

function FileListRow({
  ariaAttributes,
  index,
  style,
  contents,
  handleItemClick,
  handleDownloadClick,
  handleFolderDownloadClick,
  currentPath,
  rowPaddingBottom,
}: RowComponentProps<FileListRowData>): ReactElement {
  const item = contents[index];
  if (item === undefined) {
    return <div style={style} {...ariaAttributes} aria-hidden="true" />;
  }
  return (
    <div
      style={{ ...style, boxSizing: "border-box", alignItems: "flex-start" }}
      className="file-list-item-container"
      {...ariaAttributes}
    >
      <div
        style={{
          height: "100%",
          width: "100%",
          paddingBottom: rowPaddingBottom,
          paddingRight: "12px",
          boxSizing: "border-box",
        }}
      >
        <FileListItem
          item={item}
          handleItemClick={handleItemClick}
          handleDownloadClick={handleDownloadClick}
          handleFolderDownloadClick={handleFolderDownloadClick}
          currentPath={currentPath}
          contents={contents}
        />
      </div>
    </div>
  );
}

export default function FileList({
  contents,
  isSmallScreen,
  handleItemClick,
  handleDownloadClick,
  handleFolderDownloadClick,
  currentPath,
  hasReadmePreview = false,
}: {
  contents: GitHubContent[];
  isSmallScreen: boolean;
  handleItemClick: (item: GitHubContent) => void;
  handleDownloadClick: (item: GitHubContent) => void;
  handleFolderDownloadClick: (item: GitHubContent) => void;
  currentPath: string;
  hasReadmePreview?: boolean;
}) {
  const { t } = useI18n();
  const { isScrolling, handleScroll: handleScrollEvent } = useOptimizedScroll({
    maxSamples: 5,
    scrollEndDelay: 1000,
  });
  const [listApi, setListApi] = useListCallbackRef(null);
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);

  const { rowHeight, rowPaddingBottom } = getRowMetrics(isSmallScreen);
  const hasFewItems = contents.length <= LIST_HEIGHT_CONFIG.veryFewItemsThreshold;
  const containerPadding = hasFewItems
    ? LIST_HEIGHT_CONFIG.containerPadding.few
    : LIST_HEIGHT_CONFIG.containerPadding.normal;
  const { height: availableHeight, needsScrolling } = calculateLayoutMetrics({
    fileCount: contents.length,
    rowHeight,
    isSmallScreen,
    hasReadmePreview,
    viewportHeight,
  });
  const listPadding = getListPadding(needsScrolling, isSmallScreen);

  useEffect(() => {
    let rafId: number | null = null;
    const onResize = (): void => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => setViewportHeight(window.innerHeight));
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const element = listApi?.element ?? null;
    if (element === null) {
      return;
    }
    const onScroll = () => handleScrollEvent(element.scrollTop);
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [handleScrollEvent, listApi]);

  const itemData: FileListRowData = {
    contents,
    handleItemClick,
    handleDownloadClick,
    handleFolderDownloadClick,
    currentPath,
    rowPaddingBottom,
  };

  const containerStyle = {
    width: "100%",
    bgcolor: "background.paper",
    borderRadius: responsiveG3Styles.fileListContainer(isSmallScreen),
    mb: contentSectionSpacing,
    overflow: "hidden",
    boxShadow: "0px 2px 4px rgba(0, 0, 0, 0.05)",
    border: "1px solid",
    borderColor: "divider",
    position: "relative" as const,
    zIndex: 1,
  };

  if (!needsScrolling) {
    return (
      <Box
        sx={{
          ...containerStyle,
          height: contents.length * rowHeight + listPadding.paddingTop + listPadding.paddingBottom,
          p: containerPadding,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        className={`file-list-container ${hasFewItems ? "few-items" : ""} no-scroll`}
        role="list"
        aria-label={t("ui.fileList.label", { count: contents.length })}
      >
        <Box
          style={{ width: "100%", ...listPadding }}
          key={currentPath}
          className="file-list-fade-in"
        >
          {contents.map((item, index) => (
            <div key={`${item.name}-${index}`} style={{ height: rowHeight }}>
              <FileListRow
                index={index}
                style={{ height: rowHeight }}
                ariaAttributes={{
                  role: "listitem",
                  "aria-posinset": index + 1,
                  "aria-setsize": contents.length,
                }}
                {...itemData}
              />
            </div>
          ))}
        </Box>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        ...containerStyle,
        height: availableHeight,
        pl: { xs: 0.5, sm: 1.0 },
        py: containerPadding,
      }}
      className={`file-list-container ${hasFewItems ? "few-items" : ""}`}
      role="list"
      aria-label={t("ui.fileList.label", { count: contents.length })}
    >
      <Box
        style={{ height: "100%", width: "100%" }}
        key={currentPath}
        className="file-list-fade-in"
      >
        <AutoSizer
          renderProp={({ width, height }) =>
            width === undefined || height === undefined ? null : (
              <List
                listRef={setListApi}
                rowCount={contents.length}
                rowHeight={rowHeight}
                rowProps={itemData}
                rowComponent={FileListRow}
                style={{ overflowX: "hidden", overflowY: "auto", ...listPadding, height, width }}
                overscanCount={10}
                className={`virtual-file-list ${isScrolling ? "is-scrolling" : ""}`}
              />
            )
          }
        />
      </Box>
    </Box>
  );
}
