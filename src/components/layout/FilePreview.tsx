import React from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { m, useReducedMotion, type Variants } from "framer-motion";
import BreadcrumbNavigation from "@/components/layout/BreadcrumbNavigation";
import { LazyMarkdownPreview, LazyImagePreview, LazyTextPreview } from "@/utils/lazy-loading";
import type { PreviewState, BreadcrumbSegment } from "@/types";
import type { NavigationDirection } from "@/contexts/unified";
import { useDownloadContext, usePreviewContext } from "@/contexts/unified";
import { useI18n } from "@/contexts/I18nContext";
import { isStaticDataMode } from "@/config";
import { isBundledStaticAssetUrl } from "@/services/github/providers";
import { buildRepoFileContentApiUrl } from "@/services/github/core/content/serverApiUrls";

export type FilePreviewMode = "page" | "overlay";

interface FilePreviewBaseProps {
  mode: FilePreviewMode;
  previewState: PreviewState;
  onClose: () => void;
  isSmallScreen: boolean;
  currentBranch: string;
}

interface FilePreviewPageProps extends FilePreviewBaseProps {
  mode: "page";
  breadcrumbSegments: BreadcrumbSegment[];
  breadcrumbsMaxItems: number;
  handleBreadcrumbClick: (path: string, direction?: NavigationDirection) => void;
  breadcrumbsContainerRef: React.RefObject<HTMLDivElement | null>;
  shouldShowInToolbar: boolean;
}

interface FilePreviewOverlayProps extends FilePreviewBaseProps {
  mode: "overlay";
  hasPreviousImage: boolean;
  hasNextImage: boolean;
  onPreviousImage: () => void;
  onNextImage: () => void;
}

type FilePreviewProps = FilePreviewPageProps | FilePreviewOverlayProps;

const previewAnimation: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      duration: 0.18,
      ease: [0.4, 0, 0.2, 1] as const,
    },
  },
};

const reducedMotionPreviewAnimation: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: { duration: 0 },
  },
};

const MotionBox = m.create(Box);

const FilePreview: React.FC<FilePreviewProps> = (props) => {
  const { mode, previewState, onClose, isSmallScreen, currentBranch } = props;
  const shouldReduceMotion = useReducedMotion();
  const { t } = useI18n();
  const { downloadFile, downloadState } = useDownloadContext();
  const { retryPreview } = usePreviewContext();

  if (mode === "overlay") {
    const { hasPreviousImage, hasNextImage, onPreviousImage, onNextImage } = props;
    const imageUrl =
      previewState.previewingImageItem !== null && typeof previewState.imagePreviewUrl === "string"
        ? previewState.imagePreviewUrl
        : null;

    if (previewState.previewingImageItem === null || imageUrl === null) {
      return null;
    }

    return (
      <LazyImagePreview
        imageUrl={imageUrl}
        fileName={previewState.previewingImageItem.name}
        isFullScreen={true}
        onClose={onClose}
        lazyLoad={false}
        hasPrevious={hasPreviousImage}
        hasNext={hasNextImage}
        onPrevious={onPreviousImage}
        onNext={onNextImage}
      />
    );
  }

  const item = previewState.previewingItem;
  if (item === null) {
    return null;
  }

  const hasMarkdown = previewState.previewType === "markdown";
  const hasText = previewState.previewType === "text";
  const hasPdf = previewState.previewType === "pdf";
  const showFileActions = hasPdf || previewState.previewType === "external";
  const textFailed =
    (hasMarkdown || hasText) &&
    !previewState.loadingPreview &&
    previewState.previewContent === null;
  const downloadUrl = item.download_url;
  const githubUrl = item.html_url ?? null;
  const pdfUrl = hasPdf
    ? isStaticDataMode()
      ? downloadUrl !== null && isBundledStaticAssetUrl(downloadUrl)
        ? downloadUrl
        : (githubUrl ?? downloadUrl)
      : buildRepoFileContentApiUrl(item.path, currentBranch, { inlinePdf: true })
    : null;

  const {
    breadcrumbSegments,
    breadcrumbsMaxItems,
    handleBreadcrumbClick,
    breadcrumbsContainerRef,
    shouldShowInToolbar,
  } = props;

  return (
    <Box
      sx={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pb: { xs: 4, md: 6 },
        gap: { xs: 2, md: 2.5 },
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: "1200px",
          display: "flex",
          flexDirection: "column",
          gap: 0,
        }}
      >
        <Box
          sx={{
            opacity: shouldShowInToolbar ? 0 : 1,
            transform: shouldShowInToolbar ? "translateY(-20px)" : "translateY(0)",
            transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
            pointerEvents: shouldShowInToolbar ? "none" : "auto",
          }}
        >
          <BreadcrumbNavigation
            breadcrumbSegments={breadcrumbSegments}
            handleBreadcrumbClick={handleBreadcrumbClick}
            breadcrumbsMaxItems={breadcrumbsMaxItems}
            isSmallScreen={isSmallScreen}
            breadcrumbsContainerRef={breadcrumbsContainerRef}
            showBackButton={true}
            onBack={onClose}
          />
        </Box>

        <MotionBox
          initial="hidden"
          animate="visible"
          variants={shouldReduceMotion ? reducedMotionPreviewAnimation : previewAnimation}
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: { xs: 2.5, md: 3 },
            minHeight: "320px",
          }}
        >
          {hasMarkdown && !textFailed ? (
            <LazyMarkdownPreview
              readmeContent={previewState.previewContent}
              loadingReadme={previewState.loadingPreview}
              isSmallScreen={isSmallScreen}
              previewingItem={previewState.previewingItem}
              lazyLoad={false}
              currentBranch={currentBranch}
              withTopMargin={false}
            />
          ) : null}

          {hasText && !textFailed ? (
            <LazyTextPreview
              content={previewState.previewContent}
              loading={previewState.loadingPreview}
              isSmallScreen={isSmallScreen}
              previewingItem={previewState.previewingItem}
            />
          ) : null}

          {textFailed ? <Alert severity="error">{t("ui.preview.loadFailed")}</Alert> : null}

          {showFileActions || textFailed ? (
            <Stack spacing={2} sx={{ py: 2 }}>
              {showFileActions ? (
                <Typography component="h1" variant="h5">
                  {item.name}
                </Typography>
              ) : null}
              <Stack direction="row" gap={1} flexWrap="wrap">
                {textFailed ? (
                  <Button variant="contained" onClick={retryPreview}>
                    {t("ui.preview.retry")}
                  </Button>
                ) : null}
                {pdfUrl !== null ? (
                  <Button
                    variant="contained"
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("ui.pdf.open")}
                  </Button>
                ) : null}
                {downloadUrl !== null && item.staticStorage !== "lfs" ? (
                  <Button
                    variant="outlined"
                    disabled={downloadState !== null}
                    onClick={() => void downloadFile(item)}
                  >
                    {t("ui.download.file", { name: item.name })}
                  </Button>
                ) : null}
                {githubUrl !== null && githubUrl !== pdfUrl ? (
                  <Button href={githubUrl} target="_blank" rel="noopener noreferrer">
                    {t("ui.toolbar.viewOnGitHub")}
                  </Button>
                ) : null}
              </Stack>
            </Stack>
          ) : null}
        </MotionBox>
      </Box>
    </Box>
  );
};

export default FilePreview;
