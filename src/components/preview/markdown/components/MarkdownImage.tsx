import React, { useState } from "react";
import { useStaticSvgImageUrl } from "@/hooks/useStaticSvgImageUrl";
import type { GitHubContent } from "@/types";
import { transformImageSrc, handleImageError, handleImageLoad } from "../utils/imageUtils";
import type { ImageLoadingState } from "../utils/imageUtils";
import { ImageErrorDisplay } from "./ImageErrorDisplay";

/**
 * Markdown图片组件属性接口
 */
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

/**
 * Markdown图片组件
 *
 * 处理Markdown中的图片显示，支持代理加载和错误处理。
 */
export const MarkdownImage: React.FC<MarkdownImageProps> = ({
  src,
  alt,
  style,
  previewingItem,
  imageState,
  repoBranch,
  ...rest
}) => {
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
    return <ImageErrorDisplay imgSrc={stateKey} onRetry={handleRetry} />;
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
      onLoad={(event) => {
        handleImageLoad(
          image.isStaticSvg ? stateKey : event.currentTarget.src,
          imageState,
          setIsImageLoaded,
        );
      }}
      onError={(event) => {
        if (image.isStaticSvg) {
          setIsImageFailed(true);
          return;
        }
        const newSrc = handleImageError(stateKey, src, imageState, setIsImageFailed);
        if (newSrc !== null && newSrc !== stateKey) {
          event.currentTarget.src = newSrc;
        } else if (newSrc === null) {
          // 代理已切换，用新代理重新转换 URL 并重试
          const retrySrc =
            transformImageSrc(src, previewingItem, repoBranch).trim() || normalizedSrc;
          if (retrySrc !== stateKey) {
            event.currentTarget.src = retrySrc;
          }
        }
      }}
    />
  );
};
