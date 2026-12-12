import { useRef, type RefObject } from "react";
import { Box, Typography, IconButton, alpha, useTheme } from "@mui/material";
import {
  Replay as ReplayIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
} from "@mui/icons-material";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { ImagePreviewSkeleton } from "@/components/ui/skeletons";
import PreviewCloseButton from "@/components/ui/PreviewCloseButton";
import { useContainerSize } from "@/hooks/useContainerSize";
import { useI18n } from "@/contexts/I18nContext";
import ImageToolbar from "./ImageToolbar";
import { useAspectRatioTracker } from "./hooks/useAspectRatioTracker";
import { useImageNavigation } from "./hooks/useImageNavigation";

interface ImagePreviewContentProps {
  imageUrl: string;
  fileName: string;
  rotation: number;
  scale: number;
  loading: boolean;
  error: boolean;
  isSmallScreen: boolean;
  imgRef: RefObject<HTMLImageElement | null>;
  handleRotateLeft: () => void;
  handleRotateRight: () => void;
  onClose: () => void;
  onRetry: () => void;
  onLoad: () => void;
  onError: () => void;
  onTransformed: (scale: number) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  initialAspectRatio: number | null;
  onAspectRatioChange: (aspectRatio: number) => void;
}

export default function ImagePreviewContent({
  imageUrl,
  fileName: displayFileName,
  rotation,
  scale: currentScale,
  loading,
  error: hasError,
  isSmallScreen,
  imgRef,
  handleRotateLeft,
  handleRotateRight,
  onClose,
  onRetry,
  onLoad,
  onError,
  onTransformed,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  initialAspectRatio,
  onAspectRatioChange,
}: ImagePreviewContentProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { containerRef, containerSize } = useContainerSize();
  const { dominantAspectRatio, processAspectRatioFromImage, handleImageRef } =
    useAspectRatioTracker({ imageUrl, imgRef, onLoad, initialAspectRatio, onAspectRatioChange });

  const inset = isSmallScreen ? 0.94 : 0.9;
  const stageMaxWidth = containerSize.width > 0 ? containerSize.width * inset : null;
  const stageMaxHeight = containerSize.height > 0 ? containerSize.height * inset : null;
  const stageWidth =
    stageMaxWidth !== null && stageMaxHeight !== null
      ? Math.min(stageMaxWidth, stageMaxHeight * dominantAspectRatio)
      : null;
  const stageHeight = stageWidth !== null ? stageWidth / dominantAspectRatio : null;

  const {
    dragOffset,
    isDragging,
    activeNavSide,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleContainerMouseMove,
    handleContainerMouseLeave,
  } = useImageNavigation({
    isSmallScreen,
    currentScale,
    hasError,
    loading,
    hasPrevious,
    hasNext,
    imageUrl,
    onPrevious,
    onNext,
  });

  const transformControlsRef = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    resetTransform: () => void;
  } | null>(null);

  const navSides = [
    {
      side: "left" as const,
      enabled: hasPrevious && onPrevious !== undefined,
      active: activeNavSide === "left" || (isSmallScreen && isDragging && dragOffset > 30),
      onClick: onPrevious,
      label: t("ui.image.previous"),
      icon: <ChevronLeftIcon sx={{ fontSize: "2rem", color: theme.palette.text.primary }} />,
    },
    {
      side: "right" as const,
      enabled: hasNext && onNext !== undefined,
      active: activeNavSide === "right" || (isSmallScreen && isDragging && dragOffset < -30),
      onClick: onNext,
      label: t("ui.image.next"),
      icon: <ChevronRightIcon sx={{ fontSize: "2rem", color: theme.palette.text.primary }} />,
    },
  ];

  return (
    <Box
      className="image-preview-container"
      sx={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
        bgcolor: theme.palette.mode === "dark" ? "#1a1a1a" : "#f5f5f5",
      }}
    >
      <Box
        aria-live="polite"
        aria-atomic="true"
        sx={{
          position: "absolute",
          left: "-10000px",
          width: "1px",
          height: "1px",
          overflow: "hidden",
        }}
      >
        {loading ? "正在加载图片" : hasError ? "图片加载失败" : `图片已加载：${displayFileName}`}
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "36px 1fr 36px", sm: "40px 1fr 40px" },
          alignItems: "center",
          py: 1.5,
          px: 2,
          flexShrink: 0,
          bgcolor: theme.palette.mode === "dark" ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.8)",
          backdropFilter: "blur(8px)",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box aria-hidden />
        <Typography
          variant="h6"
          sx={{
            textAlign: "center",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            px: 1,
          }}
        >
          {displayFileName}
        </Typography>
        <PreviewCloseButton
          onClick={onClose}
          isSmallScreen={isSmallScreen}
          ariaLabel={t("ui.image.close")}
          tooltip={t("ui.breadcrumb.back.tooltip.closePreview")}
          sx={{ justifySelf: "end" }}
        />
      </Box>

      <Box
        ref={containerRef}
        onMouseMove={handleContainerMouseMove}
        onMouseLeave={handleContainerMouseLeave}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          position: "relative",
          "& .react-transform-wrapper, & .react-transform-component": {
            width: "100%",
            height: "100%",
          },
        }}
      >
        {loading && (
          <ImagePreviewSkeleton
            isSmallScreen={isSmallScreen}
            aspectRatio={dominantAspectRatio}
            {...(stageWidth !== null ? { targetWidth: stageWidth } : {})}
            {...(stageHeight !== null ? { targetHeight: stageHeight } : {})}
          />
        )}

        {hasError && (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              p: 4,
              position: "absolute",
              inset: 0,
              zIndex: 10,
            }}
          >
            <Typography color="error" sx={{ mb: 2 }}>
              图像加载失败
            </Typography>
            <IconButton
              onClick={onRetry}
              color="primary"
              sx={{
                bgcolor: alpha(theme.palette.primary.main, 0.1),
                "&:hover": { bgcolor: alpha(theme.palette.primary.main, 0.2) },
              }}
            >
              <ReplayIcon />
            </IconButton>
          </Box>
        )}

        <TransformWrapper
          initialScale={1}
          minScale={0.1}
          maxScale={5}
          centerOnInit={true}
          wheel={{ disabled: hasError }}
          pinch={{ disabled: hasError }}
          panning={{ disabled: hasError || (isSmallScreen && currentScale === 1) }}
          onTransform={(_ref, state) => onTransformed(state.scale)}
        >
          {({ zoomIn, zoomOut, resetTransform }) => {
            transformControlsRef.current = {
              zoomIn: () => void zoomIn(),
              zoomOut: () => void zoomOut(),
              resetTransform: () => void resetTransform(),
            };

            return (
              <>
                <TransformComponent
                  wrapperStyle={{ width: "100%", height: "100%", boxSizing: "border-box" }}
                  contentStyle={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    transform:
                      isSmallScreen && isDragging ? `translateX(${dragOffset}px)` : undefined,
                    transition: isDragging ? "none" : "transform 0.3s ease",
                  }}
                  wrapperProps={{
                    onTouchStart: handleTouchStart,
                    onTouchMove: handleTouchMove,
                    onTouchEnd: handleTouchEnd,
                    onTouchCancel: handleTouchEnd,
                  }}
                >
                  {!hasError && (
                    <div
                      style={
                        loading
                          ? { display: "none" }
                          : {
                              display: "flex",
                              justifyContent: "center",
                              alignItems: "center",
                              transform: `rotate(${rotation}deg)`,
                              transition:
                                "transform 0.3s ease, width 0.35s ease, height 0.35s ease",
                              transformOrigin: "center center",
                              width: stageWidth !== null ? `${stageWidth}px` : "auto",
                              height: stageHeight !== null ? `${stageHeight}px` : "auto",
                              maxWidth: stageMaxWidth !== null ? `${stageMaxWidth}px` : "100%",
                              maxHeight: stageMaxHeight !== null ? `${stageMaxHeight}px` : "100%",
                              position: "relative",
                            }
                      }
                    >
                      <img
                        ref={handleImageRef}
                        src={imageUrl !== "" ? imageUrl : undefined}
                        alt={displayFileName}
                        className={loading ? undefined : "loaded"}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          opacity: 1,
                          transition: "opacity 0.3s ease",
                        }}
                        onLoad={(e) => {
                          processAspectRatioFromImage(e.currentTarget);
                          onLoad();
                        }}
                        onError={onError}
                      />
                    </div>
                  )}
                </TransformComponent>

                {navSides.map(
                  ({ side, enabled, active, onClick, label, icon }) =>
                    enabled && (
                      <Box
                        key={side}
                        sx={{
                          position: "absolute",
                          [side]: 0,
                          top: 0,
                          bottom: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: side === "left" ? "flex-start" : "flex-end",
                          px: 2,
                          zIndex: 50,
                          cursor: active ? "pointer" : "default",
                          pointerEvents: isSmallScreen || !active ? "none" : "auto",
                        }}
                      >
                        <IconButton
                          onClick={onClick}
                          aria-label={label}
                          sx={{
                            bgcolor: alpha(theme.palette.background.paper, active ? 0.95 : 0),
                            backdropFilter: active ? "blur(10px)" : "none",
                            "&:hover": { bgcolor: alpha(theme.palette.background.paper, 0.98) },
                            width: isSmallScreen ? "44px" : "56px",
                            height: isSmallScreen ? "44px" : "56px",
                            opacity: active ? 1 : 0,
                            transform: active
                              ? "translateX(0)"
                              : `translateX(${side === "left" ? -20 : 20}px)`,
                            transition: "all 0.3s ease",
                            touchAction: "manipulation",
                            boxShadow: active
                              ? `0 4px 12px ${alpha(theme.palette.common.black, 0.15)}`
                              : "none",
                            pointerEvents: isSmallScreen || !active ? "none" : "auto",
                          }}
                        >
                          {icon}
                        </IconButton>
                      </Box>
                    ),
                )}
              </>
            );
          }}
        </TransformWrapper>
      </Box>

      <ImageToolbar
        error={hasError}
        scale={currentScale}
        isSmallScreen={isSmallScreen}
        handleRotateLeft={handleRotateLeft}
        handleRotateRight={handleRotateRight}
        zoomIn={() => transformControlsRef.current?.zoomIn()}
        zoomOut={() => transformControlsRef.current?.zoomOut()}
        resetTransform={() => transformControlsRef.current?.resetTransform()}
      />
    </Box>
  );
}
