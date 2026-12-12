export function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (trimmed === "" || trimmed === "/") {
    return "/";
  }
  const collapsed = (trimmed.startsWith("/") ? trimmed : `/${trimmed}`).replace(/\/{2,}/gu, "/");
  return collapsed.endsWith("/") ? collapsed : `${collapsed}/`;
}

export function getAppBasePath(baseUrl: string = import.meta.env.BASE_URL): string {
  const normalized = normalizeBaseUrl(baseUrl);
  return normalized === "/" ? "" : normalized.slice(0, -1);
}

export function stripBasePath(
  pathname: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  const basePath = getAppBasePath(baseUrl);
  if (basePath === "") {
    return pathname;
  }
  if (pathname === basePath) {
    return "/";
  }
  return pathname.startsWith(`${basePath}/`) ? pathname.slice(basePath.length) : pathname;
}

export function buildAppPath(path = "", baseUrl: string = import.meta.env.BASE_URL): string {
  return `${getAppBasePath(baseUrl)}/${path.replace(/^\/+/u, "")}`;
}

export function buildAbsoluteAppUrl(
  path = "",
  options?: { baseUrl?: string; origin?: string },
): string {
  const appPath = buildAppPath(path, options?.baseUrl);
  const origin = options?.origin?.trim();
  if (origin !== undefined && origin.length > 0) {
    return new URL(appPath, origin).toString();
  }
  return typeof window === "undefined"
    ? appPath
    : new URL(appPath, window.location.origin).toString();
}
