import { GitHub } from "@/services/github";
import type { GitHubContent } from "@/types";
import { logger } from "@/utils/logging/logger";

const RAW_GITHUB_HOST = "raw.githubusercontent.com";
const EMBEDDED_RAW_PATH = /^\/(?:https?:\/\/)?raw\.githubusercontent\.com(\/.+)$/u;
const PROXY_FAILURE_HOSTS = ["gh-proxy.com", "ghproxy.com", "staticdn.net", "ghfast.top"];

export interface ImageLoadingState {
  failedImages: Set<string>;
  imageTimers: Map<string, number>;
}

export const createImageLoadingState = (): ImageLoadingState => ({
  failedImages: new Set<string>(),
  imageTimers: new Map<string, number>(),
});

function getProxyOrigin(url: string): string | null {
  if (!PROXY_FAILURE_HOSTS.some((host) => url.includes(host))) {
    return null;
  }
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch (error) {
    logger.debug("解析URL来源失败", { url, error });
    return null;
  }
}

function clearImageTimer(imageState: ImageLoadingState, key: string): void {
  const timerId = imageState.imageTimers.get(key);
  if (timerId !== undefined) {
    window.clearTimeout(timerId);
    imageState.imageTimers.delete(key);
  }
}

function scheduleFallbackTimeout(
  imageState: ImageLoadingState,
  timerKey: string,
  failedKey: string,
  setIsImageFailed: (failed: boolean) => void,
): void {
  const timerId = window.setTimeout(() => {
    imageState.failedImages.add(failedKey);
    setIsImageFailed(true);
  }, 15_000);
  imageState.imageTimers.set(timerKey, timerId);
}

export const tryDirectImageLoad = (imgSrc: string): string | null => {
  try {
    const request = new URL(imgSrc, window.location.href);
    if (request.hostname === RAW_GITHUB_HOST) {
      return null;
    }
    const embeddedPath = EMBEDDED_RAW_PATH.exec(request.pathname)?.[1];
    const original =
      embeddedPath === undefined
        ? request.searchParams.get("url")
        : `https://${RAW_GITHUB_HOST}${embeddedPath}${request.search}${request.hash}`;
    if (original === null) {
      return null;
    }
    const direct = new URL(original);
    return direct.protocol === "https:" && direct.host === RAW_GITHUB_HOST ? direct.href : null;
  } catch {
    return null;
  }
};

export const transformImageSrc = (
  src: string,
  previewingItem: GitHubContent | null,
  repoBranch: string,
): string =>
  previewingItem === null
    ? src
    : (GitHub.Proxy.transformImageUrl(src, previewingItem.path, repoBranch) ?? src);

export const handleImageError = (
  imgSrc: string,
  originalSrc: string,
  imageState: ImageLoadingState,
  setIsImageFailed: (failed: boolean) => void,
): string | null => {
  logger.error("图片加载失败:", imgSrc);
  clearImageTimer(imageState, imgSrc);

  const proxyUrl = getProxyOrigin(imgSrc);
  if (proxyUrl !== null) {
    GitHub.Proxy.markProxyServiceFailed(proxyUrl);
    const currentProxy = GitHub.Proxy.getCurrentProxyService();
    if (currentProxy !== "" && currentProxy !== proxyUrl) {
      imageState.failedImages.delete(imgSrc);
      setIsImageFailed(false);
      return null;
    }
  }

  const directSrc = tryDirectImageLoad(imgSrc);
  if (directSrc !== null) {
    scheduleFallbackTimeout(imageState, directSrc, imgSrc, setIsImageFailed);
    return directSrc;
  }

  if (
    imgSrc !== originalSrc &&
    originalSrc.length > 0 &&
    !imageState.failedImages.has(originalSrc)
  ) {
    let resolved = originalSrc;
    try {
      resolved = new URL(originalSrc, window.location.href).href;
    } catch {
      // Keep originalSrc when URL resolution fails.
    }
    scheduleFallbackTimeout(imageState, resolved, originalSrc, setIsImageFailed);
    return resolved;
  }

  if (imgSrc.length > 0) {
    imageState.failedImages.add(imgSrc);
  }
  setIsImageFailed(true);
  return null;
};

export const handleImageLoad = (
  imgSrc: string,
  imageState: ImageLoadingState,
  setIsImageLoaded: (loaded: boolean) => void,
): void => {
  setIsImageLoaded(true);
  if (imgSrc.length === 0) {
    return;
  }
  imageState.failedImages.delete(imgSrc);
  clearImageTimer(imageState, imgSrc);
  const proxyUrl = getProxyOrigin(imgSrc);
  if (proxyUrl !== null) {
    GitHub.Proxy.markProxyServiceSucceeded(proxyUrl);
  }
};
