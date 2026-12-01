import { getDataConfig } from "@/config";
import { buildAppPath } from "@/utils/routing/basePath";

/**
 * Encodes each path segment using `encodeURIComponent` while preserving `/` separators.
 */
export function encodeStaticPathSegments(filePath: string): string {
  const normalized = filePath.replace(/^\/+/u, "");
  if (normalized === "") {
    return "";
  }
  return normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * Returns the app-relative base path prefix for static snapshot files (e.g. `/static-repo` or `/Repo-Viewer/static-repo`).
 */
export function getStaticBaseAppPath(): string {
  const appPath = buildAppPath(getDataConfig().staticBasePath);
  return appPath.replace(/\/+$/u, "");
}

/**
 * Checks whether a URL refers to a same-origin bundled static snapshot asset.
 */
export function isBundledStaticAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed === "") {
    return false;
  }

  const staticBase = getStaticBaseAppPath();
  if (staticBase === "") {
    return false;
  }

  const prefixWithSlash = `${staticBase}/`;

  if (trimmed.startsWith("/")) {
    return trimmed.startsWith(prefixWithSlash);
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    if (typeof window === "undefined" || window.location?.origin === undefined) {
      return false;
    }

    try {
      const parsed = new URL(trimmed);
      return (
        parsed.origin === window.location.origin && parsed.pathname.startsWith(prefixWithSlash)
      );
    } catch {
      return false;
    }
  }

  return false;
}
