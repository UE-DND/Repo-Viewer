import { GitHub } from "@/services/github";
import type { GitHubContent } from "@/types";
import { logger } from "@/utils/logging/logger";

const RAW_GITHUB_HOST = "raw.githubusercontent.com";
const EMBEDDED_RAW_PATH = /^\/(?:https?:\/\/)?raw\.githubusercontent\.com(\/.+)$/u;

const PROXY_FAILURE_HOSTS = ["gh-proxy.com", "ghproxy.com", "staticdn.net", "ghfast.top"];

const getOriginFromUrl = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch (error) {
    logger.debug("解析URL来源失败", { url, error });
    return null;
  }
};

/**
 * 将相对URL解析为绝对URL，与浏览器对<img src>的解析保持一致
 */
const resolveAgainstPageUrl = (url: string): string => {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
};

/**
 * 图片加载状态接口
 */
export interface ImageLoadingState {
  failedImages: Set<string>;
  imageTimers: Map<string, number>;
}

/**
 * 创建图片加载状态对象
 *
 * @returns 初始化的图片加载状态
 */
export const createImageLoadingState = (): ImageLoadingState => ({
  failedImages: new Set<string>(),
  imageTimers: new Map<string, number>(),
});

/**
 * 尝试直接加载图片
 *
 * 从代理 URL 恢复原始 GitHub URL，保留分支或提交引用。
 *
 * @param imgSrc - 图片源URL
 * @returns 原始 GitHub URL
 */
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

/**
 * 转换图片源URL
 *
 * 将相对路径或原始URL转换为可访问的代理URL。
 *
 * @param src - 原始图片URL
 * @param previewingItem - 当前预览的Markdown文件项
 * @param repoBranch - 部署分支名称
 * @returns 转换后的图片URL
 */
export const transformImageSrc = (
  src: string,
  previewingItem: GitHubContent | null,
  repoBranch: string,
): string => {
  if (previewingItem === null) {
    return src;
  }

  return GitHub.Proxy.transformImageUrl(src, previewingItem.path, repoBranch) ?? src;
};

/**
 * 处理图片加载错误
 *
 * 当图片加载失败时，自动尝试切换代理服务或使用备用加载方式。
 *
 * @param imgSrc - 当前图片URL
 * @param originalSrc - 原始图片URL
 * @param imageState - 图片加载状态对象
 * @param setIsImageFailed - 设置失败状态的函数
 * @returns 备用的图片URL，如果无可用备用则返回null
 */
export const handleImageError = (
  imgSrc: string,
  originalSrc: string,
  imageState: ImageLoadingState,
  setIsImageFailed: (failed: boolean) => void,
): string | null => {
  logger.error("图片加载失败:", imgSrc);

  // 清除超时计时器
  const timerId = imageState.imageTimers.get(imgSrc);
  if (timerId !== undefined) {
    window.clearTimeout(timerId);
    imageState.imageTimers.delete(imgSrc);
  }

  // 如果是代理URL，尝试标记该代理服务失败
  const proxyUrl = PROXY_FAILURE_HOSTS.some((host) => imgSrc.includes(host))
    ? getOriginFromUrl(imgSrc)
    : null;
  if (proxyUrl !== null) {
    GitHub.Proxy.markProxyServiceFailed(proxyUrl);
    const currentProxy = GitHub.Proxy.getCurrentProxyService();
    if (currentProxy !== "" && currentProxy !== proxyUrl) {
      logger.info("切换到新的代理服务:", currentProxy);
      imageState.failedImages.delete(imgSrc);
      setIsImageFailed(false);
      return null;
    }
  }

  // 尝试使用备选的直接加载方式
  const directSrc = tryDirectImageLoad(imgSrc);
  if (directSrc !== null) {
    logger.info("尝试使用直接URL加载:", directSrc);
    // 设置新的超时定时器
    const newTimerId = window.setTimeout(() => {
      imageState.failedImages.add(imgSrc);
      setIsImageFailed(true);
    }, 15000); // 15秒超时

    imageState.imageTimers.set(directSrc, newTimerId);
    return directSrc;
  }

  // 如果转换后的URL加载失败，可以尝试使用原始URL
  if (
    imgSrc !== originalSrc &&
    originalSrc.length > 0 &&
    !imageState.failedImages.has(originalSrc)
  ) {
    // 相对路径会被浏览器解析为绝对URL，计时器键必须与之匹配才能在加载成功后清除
    const resolvedOriginalSrc = resolveAgainstPageUrl(originalSrc);
    logger.debug("尝试使用原始URL:", resolvedOriginalSrc);
    // 为原始URL设置超时计时器
    const newTimerId = window.setTimeout(() => {
      imageState.failedImages.add(originalSrc);
      setIsImageFailed(true);
    }, 15000); // 15秒超时

    imageState.imageTimers.set(resolvedOriginalSrc, newTimerId);
    return resolvedOriginalSrc;
  } else {
    // 记录失败的图片
    if (imgSrc.length > 0) {
      imageState.failedImages.add(imgSrc);
      setIsImageFailed(true);
    }
  }

  return null;
};

/**
 * 处理图片加载成功
 *
 * 清除超时计时器，避免已成功加载的回退图片被计时器误标失败。
 *
 * @param imgSrc - 实际加载成功的图片URL（与计时器注册的键一致）
 * @param imageState - 图片加载状态对象
 * @param setIsImageLoaded - 设置加载成功状态的函数
 * @returns void
 */
export const handleImageLoad = (
  imgSrc: string,
  imageState: ImageLoadingState,
  setIsImageLoaded: (loaded: boolean) => void,
): void => {
  // 设置本地状态
  setIsImageLoaded(true);

  logger.debug("图片加载成功:", imgSrc);

  // 记录已加载的图片
  if (imgSrc.length > 0) {
    imageState.failedImages.delete(imgSrc);

    // 清除超时计时器
    const timerId = imageState.imageTimers.get(imgSrc);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      imageState.imageTimers.delete(imgSrc);
    }

    // 代理URL加载成功，标记代理恢复健康
    if (PROXY_FAILURE_HOSTS.some((host) => imgSrc.includes(host))) {
      const proxyUrl = getOriginFromUrl(imgSrc);
      if (proxyUrl !== null) {
        GitHub.Proxy.markProxyServiceSucceeded(proxyUrl);
      }
    }
  }
};
