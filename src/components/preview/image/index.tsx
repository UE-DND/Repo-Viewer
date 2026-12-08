import React, { useEffect, useRef, useState } from "react";
import { useTheme, useMediaQuery } from "@mui/material";
import FullScreenPreview from "@/components/file/FullScreenPreview";
import { useStaticSvgImageUrl } from "@/hooks/useStaticSvgImageUrl";
import ImagePreviewContent from "./ImagePreviewContent";
import { useImagePreview } from "./hooks/useImagePreview";
import type { ImagePreviewContentProps, ImagePreviewProps } from "./types";

const ImagePreview: React.FC<ImagePreviewProps> = ({
  imageUrl: sourceUrl,
  fileName,
  onClose,
  isFullScreen = false,
  lazyLoad = true,
  className,
  style,
  hasPrevious = false,
  hasNext = false,
  onPrevious,
  onNext,
}) => {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const displayFileName = fileName?.trim() ? fileName : "未知文件";
  const image = useStaticSvgImageUrl(sourceUrl);
  const imageUrl = image.src ?? "";
  const prevImageUrlRef = useRef(imageUrl);
  const [lastKnownAspectRatio, setLastKnownAspectRatio] = useState<number | null>(null);

  const {
    loading,
    error,
    rotation,
    fullScreenMode,
    scale,
    shouldLoad,
    imgRef,
    handleRotateLeft,
    handleRotateRight,
    toggleFullScreen,
    handleClosePreview,
    handleImageLoad,
    handleImageError,
    handleTransformed,
    clearImageError,
    resetImage,
  } = useImagePreview({ isFullScreen, lazyLoad, onClose });

  useEffect(() => {
    if (prevImageUrlRef.current !== imageUrl) {
      const testImg = new Image();
      if (imageUrl !== "") {
        testImg.src = imageUrl;
      }
      resetImage(!testImg.complete || testImg.naturalHeight === 0);
      prevImageUrlRef.current = imageUrl;
    }
  }, [imageUrl, resetImage]);

  const previewContentProps: ImagePreviewContentProps = {
    imageUrl,
    fileName: displayFileName,
    rotation,
    loading: loading && !image.failed,
    error: error || image.failed,
    shouldLoad,
    isSmallScreen,
    imgRef,
    className,
    style,
    toolbarProps: {
      scale,
      fullScreenMode,
      handleRotateLeft,
      handleRotateRight,
      toggleFullScreen,
    },
    onClose: handleClosePreview,
    onRetry: () => {
      if (image.isStaticSvg) {
        image.retry();
        resetImage(true);
      } else {
        clearImageError();
      }
    },
    onLoad: handleImageLoad,
    onError: handleImageError,
    onTransformed: handleTransformed,
    hasPrevious,
    hasNext,
    onPrevious,
    onNext,
    initialAspectRatio: lastKnownAspectRatio,
    onAspectRatioChange: setLastKnownAspectRatio,
  };

  if (fullScreenMode) {
    return (
      <FullScreenPreview
        onClose={handleClosePreview}
        backgroundColor={theme.palette.mode === "dark" ? "#1a1a1a" : "#f5f5f5"}
        disablePadding={true}
      >
        <ImagePreviewContent {...previewContentProps} />
      </FullScreenPreview>
    );
  }

  return <ImagePreviewContent {...previewContentProps} />;
};

export default ImagePreview;
