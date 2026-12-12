import { useEffect, useRef, useState } from "react";
import { useTheme, useMediaQuery } from "@mui/material";
import FullScreenPreview from "@/components/file/FullScreenPreview";
import { useStaticSvgImageUrl } from "@/hooks/useStaticSvgImageUrl";
import ImagePreviewContent from "./ImagePreviewContent";
import type { ImagePreviewProps } from "./types";

export default function ImagePreview({
  imageUrl: sourceUrl,
  fileName,
  onClose,
  hasPrevious = false,
  hasNext = false,
  onPrevious,
  onNext,
}: ImagePreviewProps) {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const image = useStaticSvgImageUrl(sourceUrl);
  const imageUrl = image.src ?? "";
  const prevImageUrlRef = useRef(imageUrl);
  const imgRef = useRef<HTMLImageElement>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);
  const [lastKnownAspectRatio, setLastKnownAspectRatio] = useState<number | null>(null);

  useEffect(() => {
    if (prevImageUrlRef.current !== imageUrl) {
      const probe = new Image();
      if (imageUrl !== "") {
        probe.src = imageUrl;
      }
      setLoading(!probe.complete || probe.naturalHeight === 0);
      setError(false);
      setRotation(0);
      setScale(1);
      prevImageUrlRef.current = imageUrl;
    }
  }, [imageUrl]);

  const handleClose = () => onClose?.();

  return (
    <FullScreenPreview
      onClose={handleClose}
      backgroundColor={theme.palette.mode === "dark" ? "#1a1a1a" : "#f5f5f5"}
      disablePadding={true}
    >
      <ImagePreviewContent
        imageUrl={imageUrl}
        fileName={fileName}
        rotation={rotation}
        scale={scale}
        loading={loading && !image.failed}
        error={error || image.failed}
        isSmallScreen={isSmallScreen}
        imgRef={imgRef}
        handleRotateLeft={() => setRotation((r) => r - 90)}
        handleRotateRight={() => setRotation((r) => r + 90)}
        onClose={handleClose}
        onRetry={() => {
          if (image.isStaticSvg) {
            image.retry();
            setLoading(true);
            setError(false);
            setRotation(0);
            setScale(1);
          } else {
            setError(false);
          }
        }}
        onLoad={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setError(true);
        }}
        onTransformed={setScale}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        onPrevious={onPrevious}
        onNext={onNext}
        initialAspectRatio={lastKnownAspectRatio}
        onAspectRatioChange={setLastKnownAspectRatio}
      />
    </FullScreenPreview>
  );
}
