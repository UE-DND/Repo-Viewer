import React, { useState } from "react";
import { Box, Button, Typography, alpha, useTheme } from "@mui/material";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import RefreshIcon from "@mui/icons-material/Refresh";
import { useStaticSvgImageUrl } from "@/hooks/useStaticSvgImageUrl";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import type { GitHubContent } from "@/types";
import {
  transformImageSrc,
  handleImageError,
  handleImageLoad,
  type ImageLoadingState,
} from "../utils/imageUtils";

interface MarkdownImageProps extends Omit<
  React.ImgHTMLAttributes<HTMLImageElement>,
  "src" | "alt" | "style" | "onLoad" | "onError"
> {
  src: string;
  alt?: string;
  style?: React.CSSProperties | undefined;
  previewingItem: GitHubContent | null;
  imageState: ImageLoadingState;
  repoBranch: string;
}

export function MarkdownImage({
  src,
  alt,
  style,
  previewingItem,
  imageState,
  repoBranch,
  ...rest
}: MarkdownImageProps) {
  const theme = useTheme();
  const normalizedSrc = src.trim();
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isImageFailed, setIsImageFailed] = useState(imageState.failedImages.has(normalizedSrc));

  const imgSrc = transformImageSrc(src, previewingItem, repoBranch);
  const stateKey = imgSrc.trim() || normalizedSrc;
  const image = useStaticSvgImageUrl(stateKey);

  const handleRetry = (): void => {
    imageState.failedImages.delete(normalizedSrc);
    imageState.failedImages.delete(stateKey);
    setIsImageLoaded(false);
    setIsImageFailed(false);
    if (image.isStaticSvg) {
      image.retry();
    }
  };

  if (isImageFailed || image.failed) {
    return (
      <Box
        sx={{
          position: "relative",
          my: "1em",
          border: `1px dashed ${theme.palette.error.main}`,
          borderRadius: g3BorderRadius(G3_PRESETS.card),
          p: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100px",
          bgcolor: alpha(theme.palette.error.main, 0.05),
        }}
      >
        <ErrorOutlineIcon color="error" sx={{ fontSize: 40, mb: 1 }} />
        <Typography variant="body2" color="error" gutterBottom>
          图片加载失败
        </Typography>
        <Typography
          variant="caption"
          color="textSecondary"
          sx={{ maxWidth: "90%", wordBreak: "break-all", textAlign: "center", mb: 1 }}
        >
          {stateKey}
        </Typography>
        <Button
          startIcon={<RefreshIcon />}
          size="small"
          variant="outlined"
          color="primary"
          onClick={handleRetry}
        >
          重试加载
        </Button>
      </Box>
    );
  }

  return (
    <img
      src={image.src}
      style={{
        maxWidth: "100%",
        height: "auto",
        opacity: isImageLoaded ? 1 : 0.7,
        transition: "opacity 0.3s ease",
        display: "block",
        margin: "1em auto",
        ...style,
      }}
      alt={alt ?? "图片"}
      {...rest}
      loading="lazy"
      className={isImageLoaded ? "loaded" : undefined}
      onLoad={(e) =>
        handleImageLoad(
          image.isStaticSvg ? stateKey : e.currentTarget.src,
          imageState,
          setIsImageLoaded,
        )
      }
      onError={(e) => {
        if (image.isStaticSvg) {
          setIsImageFailed(true);
          return;
        }
        const nextSrc = handleImageError(stateKey, src, imageState, setIsImageFailed);
        if (nextSrc !== null && nextSrc !== stateKey) {
          e.currentTarget.src = nextSrc;
        } else if (nextSrc === null) {
          const retrySrc =
            transformImageSrc(src, previewingItem, repoBranch).trim() || normalizedSrc;
          if (retrySrc !== stateKey) {
            e.currentTarget.src = retrySrc;
          }
        }
      }}
    />
  );
}
