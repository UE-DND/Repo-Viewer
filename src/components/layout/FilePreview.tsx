import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { m, useReducedMotion } from "framer-motion";
import BreadcrumbNavigation from "@/components/layout/BreadcrumbNavigation";
import { LazyMarkdownPreview, LazyImagePreview, LazyTextPreview } from "@/utils/lazy-loading";
import type { PreviewState, BreadcrumbSegment } from "@/types";
import { useContentContext, useDownloadContext, usePreviewContext } from "@/contexts/unified";
import { useI18n } from "@/contexts/I18nContext";
import { isStaticDataMode } from "@/config";
import { isBundledStaticAssetUrl } from "@/services/github/providers";
import { buildRepoFileContentApiUrl } from "@/services/github/core/content/serverApiUrls";

interface FilePreviewBaseProps {
  previewState: PreviewState;
  onClose: () => void;
  isSmallScreen: boolean;
}

type FilePreviewProps =
  | (FilePreviewBaseProps & {
      mode: "page";
      breadcrumbSegments: BreadcrumbSegment[];
      breadcrumbsMaxItems: number;
      handleBreadcrumbClick: (path: string) => void;
      shouldShowInToolbar: boolean;
    })
  | (FilePreviewBaseProps & {
      mode: "overlay";
      hasPreviousImage: boolean;
      hasNextImage: boolean;
      onPreviousImage: () => void;
      onNextImage: () => void;
    });

const MotionBox = m.create(Box);

export default function FilePreview(props: FilePreviewProps) {
  const { mode, previewState, onClose, isSmallScreen } = props;
  const shouldReduceMotion = useReducedMotion();
  const { t } = useI18n();
  const { repoBranch } = useContentContext();
  const { downloadFile, downloadState } = useDownloadContext();
  const { retryPreview } = usePreviewContext();

  if (mode === "overlay") {
    const { previewingImageItem, imagePreviewUrl } = previewState;
    if (previewingImageItem === null || imagePreviewUrl === null) {
      return null;
    }
    return (
      <LazyImagePreview
        imageUrl={imagePreviewUrl}
        fileName={previewingImageItem.name}
        onClose={onClose}
        hasPrevious={props.hasPreviousImage}
        hasNext={props.hasNextImage}
        onPrevious={props.onPreviousImage}
        onNext={props.onNextImage}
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
      : buildRepoFileContentApiUrl(item.path, repoBranch, { inlinePdf: true })
    : null;

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "1200px",
        mx: "auto",
        display: "flex",
        flexDirection: "column",
        pb: { xs: 4, md: 6 },
      }}
    >
      <Box
        sx={{
          opacity: props.shouldShowInToolbar ? 0 : 1,
          transform: props.shouldShowInToolbar ? "translateY(-20px)" : "translateY(0)",
          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
          pointerEvents: props.shouldShowInToolbar ? "none" : "auto",
        }}
      >
        <BreadcrumbNavigation
          breadcrumbSegments={props.breadcrumbSegments}
          handleBreadcrumbClick={props.handleBreadcrumbClick}
          breadcrumbsMaxItems={props.breadcrumbsMaxItems}
          isSmallScreen={isSmallScreen}
          showBackButton={true}
          onBack={onClose}
        />
      </Box>

      <MotionBox
        initial={{ opacity: shouldReduceMotion ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={
          shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: [0.4, 0, 0.2, 1] }
        }
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: { xs: 2.5, md: 3 },
          minHeight: "320px",
        }}
      >
        {hasMarkdown && !textFailed && (
          <LazyMarkdownPreview
            readmeContent={previewState.previewContent}
            loadingReadme={previewState.loadingPreview}
            isSmallScreen={isSmallScreen}
            previewingItem={item}
          />
        )}

        {hasText && !textFailed && (
          <LazyTextPreview
            content={previewState.previewContent}
            loading={previewState.loadingPreview}
            isSmallScreen={isSmallScreen}
            previewingItem={item}
          />
        )}

        {textFailed && <Alert severity="error">{t("ui.preview.loadFailed")}</Alert>}

        {(showFileActions || textFailed) && (
          <Stack spacing={2} sx={{ py: 2 }}>
            {showFileActions && (
              <Typography component="h1" variant="h5">
                {item.name}
              </Typography>
            )}
            <Stack direction="row" gap={1} flexWrap="wrap">
              {textFailed && (
                <Button variant="contained" onClick={retryPreview}>
                  {t("ui.preview.retry")}
                </Button>
              )}
              {pdfUrl !== null && (
                <Button variant="contained" href={pdfUrl} target="_blank" rel="noopener noreferrer">
                  {t("ui.pdf.open")}
                </Button>
              )}
              {downloadUrl !== null && item.staticStorage !== "lfs" && (
                <Button
                  variant="outlined"
                  disabled={downloadState !== null}
                  onClick={() => void downloadFile(item)}
                >
                  {t("ui.download.file", { name: item.name })}
                </Button>
              )}
              {githubUrl !== null && githubUrl !== pdfUrl && (
                <Button href={githubUrl} target="_blank" rel="noopener noreferrer">
                  {t("ui.toolbar.viewOnGitHub")}
                </Button>
              )}
            </Stack>
          </Stack>
        )}
      </MotionBox>
    </Box>
  );
}
