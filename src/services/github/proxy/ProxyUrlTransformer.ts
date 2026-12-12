import { logger } from "@/utils/logging/logger";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { GITHUB_REPO_BRANCH } from "../core/Config";
import { isBundledStaticAssetUrl, staticDataProvider } from "../providers";

function applyProxyToUrl(url: string, proxyUrl: string): string {
  const trimmedProxyUrl = proxyUrl.trim();
  if (trimmedProxyUrl === "") {
    return url;
  }

  let processedUrl = url;
  try {
    if (decodeURIComponent(url) === url && /[^\w./:-]/u.test(url)) {
      const idx = url.search(/[?#]/u);
      const pathUrl = idx === -1 ? url : url.slice(0, idx);
      const suffix = idx === -1 ? "" : url.slice(idx);
      const [protocol, , domain, ...pathParts] = pathUrl.split("/");
      if (protocol && domain) {
        const encoded = pathParts
          .map((part) => (/[^\w.-]/u.test(part) ? encodeURIComponent(part) : part))
          .join("/");
        processedUrl = `${protocol}//${domain}/${encoded}${suffix}`;
      }
    }
  } catch (error) {
    logger.debug("URL 解码失败，保持原始URL:", url, error);
  }

  if (trimmedProxyUrl.includes("?url=")) {
    return `${trimmedProxyUrl}${encodeURIComponent(processedUrl)}`;
  }

  if (trimmedProxyUrl.includes("staticdn")) {
    const [, rawPath] = processedUrl.split("raw.githubusercontent.com/");
    return rawPath !== undefined && rawPath !== "" ? `${trimmedProxyUrl}/${rawPath}` : processedUrl;
  }

  return `${trimmedProxyUrl}/${processedUrl.replace(/^https?:\/\//u, "")}`;
}

function resolveRelativeRepoPath(markdownFilePath: string, normalizedSrc: string): string {
  const slash = markdownFilePath.lastIndexOf("/");
  const baseSegments = slash === -1 ? [] : markdownFilePath.slice(0, slash).split("/");
  const combined = normalizedSrc.startsWith("/")
    ? normalizedSrc.split("/")
    : [...baseSegments, ...normalizedSrc.split("/")];
  const resolved: string[] = [];
  for (const segment of combined) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      resolved.pop();
    } else {
      resolved.push(segment);
    }
  }
  return resolved.join("/");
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
  const normalizedSrc = src.replace(/\\/g, "/");
  if (isBundledStaticAssetUrl(normalizedSrc)) {
    return normalizedSrc;
  }

  if (/^https?:\/\//u.test(normalizedSrc)) {
    try {
      if (!/(^|\.)github(?:usercontent)?\.com$/u.test(new URL(normalizedSrc).hostname)) {
        return normalizedSrc;
      }
    } catch {
      logger.warn("解析图片URL主机失败，按原逻辑处理");
    }
    return getProxiedUrlSync(normalizedSrc);
  }

  const fullPath = resolveRelativeRepoPath(markdownFilePath, normalizedSrc);
  const activeBranch = branch ?? GITHUB_REPO_BRANCH;

  if (isStaticDataMode()) {
    const resolved = staticDataProvider.resolveAssetUrl(fullPath, activeBranch);
    if (resolved !== null) {
      return resolved.storage === "bundled" || resolved.storage === "lfs"
        ? resolved.url
        : getProxiedUrlSync(resolved.url);
    }
  }

  const { repoOwner, repoName } = getGithubConfig();
  return getProxiedUrlSync(
    `https://raw.githubusercontent.com/${repoOwner}/${repoName}/${activeBranch}/${fullPath}`,
  );
}

export const ProxyUrlTransformer = {
  applyProxyToUrl,
  transformImageUrl,
};
