import { logger } from "@/utils/logging/logger";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { GITHUB_REPO_BRANCH } from "../core/Config";
import { isBundledStaticAssetUrl, staticDataProvider } from "../providers";

function shouldEncodePart(part: string): boolean {
  return /[\u4e00-\u9fa5]|[^\w.-]/g.test(part);
}

function isGithubHost(hostname: string): boolean {
  return /(^|\.)githubusercontent\.com$|(^|\.)github\.com$|^raw\.githubusercontent\.com$|(^|\.)user-images\.githubusercontent\.com$/u.test(
    hostname,
  );
}

function applyProxyToUrl(url: string, proxyUrl: string): string {
  const trimmedProxyUrl = proxyUrl.trim();
  if (trimmedProxyUrl === "") {
    return url;
  }

  try {
    let processedUrl = url;

    try {
      const decodedUrl = decodeURIComponent(url);
      if (decodedUrl === url) {
        const needsEncoding = /[\u4e00-\u9fa5]|[^\w./:-]/g.test(url);
        if (needsEncoding) {
          // 先分离 query/hash，只对路径段编码，避免 ? 与 # 被编入路径
          const queryHashIndex = url.search(/[?#]/u);
          const pathUrl = queryHashIndex === -1 ? url : url.slice(0, queryHashIndex);
          const suffix = queryHashIndex === -1 ? "" : url.slice(queryHashIndex);

          const urlParts = pathUrl.split("/");
          if (urlParts.length >= 3) {
            const protocol = urlParts[0] ?? "";
            const domain = urlParts[2] ?? "";
            if (protocol !== "" && domain !== "") {
              const pathParts = urlParts
                .slice(3)
                .map((part) => (shouldEncodePart(part) ? encodeURIComponent(part) : part));
              processedUrl = `${protocol}//${domain}/${pathParts.join("/")}${suffix}`;
              logger.debug("编码后的URL:", processedUrl);
            }
          }
        }
      }
    } catch (error) {
      logger.debug("URL 解码失败，保持原始URL:", url, error);
    }

    if (trimmedProxyUrl.includes("?url=")) {
      return `${trimmedProxyUrl}${encodeURIComponent(processedUrl)}`;
    }

    if (trimmedProxyUrl.includes("staticdn")) {
      if (processedUrl.includes("raw.githubusercontent.com")) {
        const [, rawPath] = processedUrl.split("raw.githubusercontent.com/");
        if (rawPath !== undefined && rawPath !== "") {
          return `${trimmedProxyUrl}/${rawPath}`;
        }
      }
      return processedUrl;
    }

    return `${trimmedProxyUrl}/${processedUrl.replace(/^https?:\/\//u, "")}`;
  } catch (error) {
    logger.error("应用代理到URL失败:", error);
    return url;
  }
}

function transformImageUrl(
  src: string | undefined,
  markdownFilePath: string,
  getProxiedUrlSync: (url: string) => string,
  branch?: string,
): string | undefined {
  if (src === undefined || src === "") {
    return undefined;
  }

  try {
    const normalizedSrc = src.replace(/\\/g, "/");

    if (isBundledStaticAssetUrl(normalizedSrc)) {
      return normalizedSrc;
    }

    const githubConfig = getGithubConfig();
    const staticMode = isStaticDataMode();

    if (normalizedSrc.startsWith("http")) {
      try {
        const host = new URL(normalizedSrc).hostname;
        if (!isGithubHost(host)) {
          return normalizedSrc;
        }
      } catch {
        logger.warn("解析图片URL主机失败，按原逻辑处理");
      }

      return getProxiedUrlSync(normalizedSrc);
    }

    const dirPath = getDirectoryPath(markdownFilePath);
    logger.debug("Markdown目录路径:", dirPath);

    let fullPath: string;

    if (normalizedSrc.startsWith("./")) {
      fullPath = `${dirPath}/${normalizedSrc.substring(2)}`;
      logger.debug("当前目录相对路径 (./):", fullPath);
    } else if (normalizedSrc.startsWith("../")) {
      const pathSegments = dirPath === "" ? [] : dirPath.split("/");
      let parentDirCount = 0;
      let remainingSrc = normalizedSrc;

      while (remainingSrc.startsWith("../")) {
        parentDirCount += 1;
        remainingSrc = remainingSrc.substring(3);
      }

      const newPathLength = Math.max(0, pathSegments.length - parentDirCount);
      const newBasePath = pathSegments.slice(0, newPathLength).join("/");
      fullPath = newBasePath === "" ? remainingSrc : `${newBasePath}/${remainingSrc}`;
      logger.debug("上级目录相对路径 (../):", fullPath);
    } else if (normalizedSrc.startsWith("/")) {
      fullPath = normalizedSrc.substring(1);
      logger.debug("根目录绝对路径 (/):", fullPath);
    } else {
      fullPath = dirPath === "" ? normalizedSrc : `${dirPath}/${normalizedSrc}`;
      logger.debug("当前目录相对路径(无前缀):", fullPath);
    }

    fullPath = fullPath.replace(/\/+/gu, "/").replace(/^\/+/u, "");

    let repoOwner = githubConfig.repoOwner;
    let repoName = githubConfig.repoName;

    if (markdownFilePath.includes("github.com")) {
      const urlMatch = /github\.com\/([^/]+)\/([^/]+)/u.exec(markdownFilePath);
      if (urlMatch !== null) {
        const ownerMatch = urlMatch[1];
        const repoMatch = urlMatch[2];
        if (
          ownerMatch !== undefined &&
          ownerMatch !== "" &&
          repoMatch !== undefined &&
          repoMatch !== ""
        ) {
          repoOwner = ownerMatch;
          repoName = repoMatch;
          logger.debug("从URL提取的仓库信息:", `${repoOwner}/${repoName}`);
        } else {
          logger.warn("从URL提取仓库信息失败，缺少仓库信息，使用默认值");
        }
      } else {
        logger.warn("从URL提取仓库信息失败，使用默认值");
      }
    }

    const activeBranch = branch ?? GITHUB_REPO_BRANCH;

    if (staticMode) {
      const resolvedAsset = staticDataProvider.resolveAssetUrl(fullPath, activeBranch);
      if (resolvedAsset !== null) {
        if (resolvedAsset.storage === "bundled" || resolvedAsset.storage === "lfs") {
          return resolvedAsset.url;
        }
        return getProxiedUrlSync(resolvedAsset.url);
      }
    }

    const rawUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/${activeBranch}/${fullPath}`;
    logger.debug("使用的分支:", activeBranch);
    logger.debug("构建的原始URL:", rawUrl);

    return getProxiedUrlSync(rawUrl);
  } catch (error) {
    logger.error("转换图片URL失败:", error);
    return src.replace(/\\/g, "/");
  }
}

function getDirectoryPath(filePath: string): string {
  const lastSlashIndex = filePath.lastIndexOf("/");
  if (lastSlashIndex === -1) {
    return "";
  }
  return filePath.substring(0, lastSlashIndex);
}

export const ProxyUrlTransformer = {
  applyProxyToUrl,
  transformImageUrl,
};
