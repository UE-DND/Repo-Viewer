import { getDataConfig } from "@/config";
import { buildAppPath } from "@/utils/routing/basePath";

export const encodeStaticPathSegments = (filePath: string): string =>
  filePath.replace(/^\/+/u, "").split("/").map(encodeURIComponent).join("/");

export const buildGitHubRawUrl = (owner: string, name: string, ref: string, path: string): string =>
  `https://raw.githubusercontent.com/${owner}/${name}/${encodeStaticPathSegments(ref)}/${encodeStaticPathSegments(path)}`;

export const buildGitHubWebUrl = (
  owner: string,
  name: string,
  branch: string,
  path: string,
  kind: "blob" | "tree" = "blob",
): string =>
  `https://github.com/${owner}/${name}/${kind}/${encodeStaticPathSegments(branch)}/${encodeStaticPathSegments(path)}`;

export const getStaticBaseAppPath = (): string =>
  buildAppPath(getDataConfig().staticBasePath).replace(/\/+$/u, "");

export function isBundledStaticAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  const staticBase = getStaticBaseAppPath();
  if (trimmed === "" || staticBase === "") {
    return false;
  }
  const prefix = `${staticBase}/`;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith(prefix);
  }
  if (/^https?:\/\//u.test(trimmed)) {
    if (typeof window === "undefined" || window.location?.origin === undefined) {
      return false;
    }
    try {
      const parsed = new URL(trimmed);
      return parsed.origin === window.location.origin && parsed.pathname.startsWith(prefix);
    } catch {
      return false;
    }
  }
  return false;
}
