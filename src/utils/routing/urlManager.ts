import { buildAppPath, stripBasePath } from "./basePath";

export interface RepoRoute {
  path: string;
  preview?: string;
  anchor?: string;
  entry?: string;
}

interface RepoHistoryState {
  path?: string;
  preview?: string;
  returnToDirectory?: boolean;
}

export function getParentDirectory(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

export function getFileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function encodePathSegments(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function decodeUrlPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function getPathFromUrl(): string {
  const pathname = stripBasePath(window.location.pathname);
  return decodeUrlPart(pathname.replace(/^\/+|\/+$/gu, ""));
}

export function getPreviewFromUrl(): string {
  const prefix = "#preview=";
  const hash = window.location.hash;
  if (!hash.startsWith(prefix)) {
    return "";
  }
  try {
    return decodeURIComponent(hash.slice(prefix.length));
  } catch {
    return "";
  }
}

export function readRepoRoute(): RepoRoute {
  const path = getPathFromUrl();
  const params = new URLSearchParams(window.location.search);
  const entryParam = params.get("entry") ?? "";
  const entry = entryParam
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== ".." && !part.includes("\0"))
    ? entryParam
    : "";
  const preview = getFileName(getPreviewFromUrl());
  const hash = window.location.hash;
  const anchor =
    params.get("anchor") ??
    (preview === "" && !hash.startsWith("#preview=") ? decodeUrlPart(hash.slice(1)) : "");
  return {
    path: entry !== "" ? getParentDirectory(entry) : path,
    ...(preview !== "" ? { preview } : {}),
    ...(anchor !== "" ? { anchor } : {}),
    ...(entry !== "" ? { entry } : {}),
  };
}

export function buildRepoHref(route: RepoRoute, baseUrl?: string): string {
  const path = buildAppPath(encodePathSegments(route.path), baseUrl);
  const params = new URLSearchParams();
  if (route.entry !== undefined) {
    params.set("entry", route.entry);
  }
  if (route.anchor !== undefined) {
    params.set("anchor", route.anchor);
  }
  const query = params.size > 0 ? `?${params.toString()}` : "";
  const preview =
    route.preview === undefined ? "" : `#preview=${encodeURIComponent(route.preview)}`;
  return `${path}${query}${preview}`;
}

export function writeRepoRoute(
  route: RepoRoute,
  options?: { replace?: boolean; returnToDirectory?: boolean },
): void {
  const state: RepoHistoryState = {
    path: route.path,
    ...(route.preview !== undefined
      ? { preview: route.path === "" ? route.preview : `${route.path}/${route.preview}` }
      : {}),
    ...(options?.returnToDirectory === true ? { returnToDirectory: true } : {}),
  };
  const url = buildRepoHref(route);
  if (options?.replace === true) {
    window.history.replaceState(state, "", url);
  } else {
    window.history.pushState(state, "", url);
  }
}

export function getRepoHistoryOptions(
  previous: RepoRoute,
  next: RepoRoute,
  replace: boolean,
  previousCanReturn: boolean,
): { replace: boolean; returnToDirectory: boolean } {
  const sameDirectory = previous.path === next.path;
  const replacesPreview =
    sameDirectory &&
    previous.preview !== undefined &&
    next.preview !== undefined &&
    previous.preview !== next.preview;
  return {
    replace: replace || replacesPreview,
    returnToDirectory:
      sameDirectory &&
      previous.entry === undefined &&
      next.preview !== undefined &&
      (previous.preview === undefined || (replacesPreview && previousCanReturn)),
  };
}

export function canClosePreviewWithBack(): boolean {
  const state = window.history.state as RepoHistoryState | null;
  return state?.returnToDirectory === true;
}

export function hasSameRepoRoute(a: RepoRoute, b: RepoRoute): boolean {
  return (
    a.path === b.path && a.preview === b.preview && a.anchor === b.anchor && a.entry === b.entry
  );
}

export function isPlainLinkClick(event: {
  defaultPrevented: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
