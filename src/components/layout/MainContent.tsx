import { useEffect } from "react";
import { Alert, Container, useTheme, useMediaQuery, Box, Portal } from "@mui/material";
import BreadcrumbNavigation from "@/components/layout/BreadcrumbNavigation";
import FileList from "@/components/file/FileList";
import FilePreview from "@/components/layout/FilePreview";
import { preloadPreviewComponents } from "@/utils/lazy-loading";
import ErrorDisplay from "@/components/ui/ErrorDisplay";
import { useContentContext, usePreviewContext, useDownloadContext } from "@/contexts/unified";
import { FileListSkeleton } from "@/components/ui/skeletons";
import PageSEO from "@/components/seo/PageSEO";
import ScrollToTopFab from "@/components/interactions/ScrollToTopFab";
import EmptyState from "@/components/ui/EmptyState";
import ReadmeSection from "@/components/layout/ReadmeSection";
import { useI18n } from "@/contexts/I18nContext";
import { getPreviewType } from "@/utils/files/fileHelpers";
import type { BreadcrumbSegment } from "@/types";

export default function MainContent({
  showBreadcrumbInToolbar,
}: {
  showBreadcrumbInToolbar: boolean;
}) {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const { t } = useI18n();

  const {
    route,
    currentPath,
    contents,
    readme,
    loading,
    error,
    handleRetry,
    navigateTo,
    repoOwner,
    repoName,
  } = useContentContext();
  const { previewState, selectFile, closePreview, selectedFile } = usePreviewContext();
  const { downloadFile, downloadFolder } = useDownloadContext();

  const imageFiles = contents.filter(
    (item) => item.type === "file" && getPreviewType(item.name) === "image",
  );
  const currentImageIndex =
    previewState.previewingImageItem === null
      ? -1
      : imageFiles.findIndex((item) => item.path === previewState.previewingImageItem?.path);
  const previousImage = imageFiles[currentImageIndex - 1];
  const nextImage = currentImageIndex >= 0 ? imageFiles[currentImageIndex + 1] : undefined;

  const showPreviewPage = previewState.previewingItem !== null && previewState.previewType !== null;

  const breadcrumbSegments: BreadcrumbSegment[] = [{ name: "Home", path: "" }];
  if (currentPath !== "") {
    currentPath
      .split("/")
      .filter(Boolean)
      .reduce((acc, part) => {
        const next = acc !== "" ? `${acc}/${part}` : part;
        breadcrumbSegments.push({ name: part, path: next });
        return next;
      }, "");
  }

  const shouldShowInToolbar = showBreadcrumbInToolbar && breadcrumbSegments.length > 1;
  const collapseThreshold = isSmallScreen ? 3 : 8;
  const breadcrumbsMaxItems =
    breadcrumbSegments.length > collapseThreshold ? collapseThreshold : 100;

  useEffect(() => {
    if (!loading && error === null && contents.length > 0) {
      preloadPreviewComponents();
    }
  }, [loading, error, contents]);

  const rootLabel = t("ui.seo.rootDirectory");
  const seoInfo =
    previewState.previewingItem !== null
      ? {
          title: previewState.previewingItem.name,
          filePath: previewState.previewingItem.path,
          isDirectory: false,
          fileType: previewState.previewingItem.name.split(".").pop() ?? "",
        }
      : previewState.previewingImageItem !== null
        ? {
            title: previewState.previewingImageItem.name,
            filePath: previewState.previewingImageItem.path,
            isDirectory: false,
            fileType: "Image",
          }
        : {
            title:
              currentPath.trim().length > 0
                ? (currentPath.split("/").pop() ?? rootLabel)
                : rootLabel,
            filePath: currentPath,
            isDirectory: true,
            fileType: "",
          };

  const sharedBreadcrumbProps = {
    breadcrumbSegments,
    handleBreadcrumbClick: navigateTo,
    breadcrumbsMaxItems,
    isSmallScreen,
  };

  return (
    <Container component="main" sx={{ flexGrow: 1, py: 4, width: "100%" }}>
      <PageSEO {...seoInfo} repoOwner={repoOwner} repoName={repoName} />

      {shouldShowInToolbar && (
        <Portal container={() => document.getElementById("toolbar-breadcrumb-container")}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              animation: "slideUpFadeIn 0.3s ease-out",
              "@keyframes slideUpFadeIn": {
                from: { opacity: 0, transform: "translateY(10px)" },
                to: { opacity: 1, transform: "translateY(0)" },
              },
            }}
          >
            <BreadcrumbNavigation
              {...sharedBreadcrumbProps}
              compact={true}
              showBackButton={showPreviewPage}
              {...(showPreviewPage ? { onBack: closePreview } : {})}
            />
          </Box>
        </Portal>
      )}

      {!showPreviewPage && !shouldShowInToolbar && (
        <Box sx={{ mb: 1.5, minWidth: 0 }}>
          <BreadcrumbNavigation {...sharedBreadcrumbProps} compact={false} />
        </Box>
      )}

      {route.preview !== undefined && !loading && error === null && selectedFile === undefined && (
        <Alert severity="warning" onClose={closePreview} sx={{ mb: 2 }}>
          {t("error.api.notFound")}
        </Alert>
      )}

      {showPreviewPage ? (
        <FilePreview
          mode="page"
          previewState={previewState}
          onClose={closePreview}
          {...sharedBreadcrumbProps}
          shouldShowInToolbar={shouldShowInToolbar}
        />
      ) : loading ? (
        <FileListSkeleton isSmallScreen={isSmallScreen} itemCount={8} />
      ) : error !== null ? (
        <ErrorDisplay errorMessage={error} onRetry={handleRetry} isSmallScreen={isSmallScreen} />
      ) : contents.length === 0 ? (
        <EmptyState type="empty-directory" onAction={handleRetry} isSmallScreen={isSmallScreen} />
      ) : (
        <>
          <FileList
            contents={contents}
            isSmallScreen={isSmallScreen}
            handleItemClick={(item) =>
              item.type === "dir" ? navigateTo(item.path) : selectFile(item)
            }
            handleDownloadClick={(item) => void downloadFile(item)}
            handleFolderDownloadClick={(item) => void downloadFolder(item.path, item.name)}
            currentPath={currentPath}
            hasReadmePreview={readme !== null}
          />
          {readme !== null && <ReadmeSection readme={readme} isSmallScreen={isSmallScreen} />}
        </>
      )}

      {previewState.previewingImageItem !== null && (
        <FilePreview
          mode="overlay"
          previewState={previewState}
          onClose={closePreview}
          isSmallScreen={isSmallScreen}
          hasPreviousImage={previousImage !== undefined}
          hasNextImage={nextImage !== undefined}
          onPreviousImage={() => {
            if (previousImage !== undefined) {
              selectFile(previousImage);
            }
          }}
          onNextImage={() => {
            if (nextImage !== undefined) {
              selectFile(nextImage);
            }
          }}
        />
      )}

      <ScrollToTopFab />
    </Container>
  );
}
