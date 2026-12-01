export const SPA_REDIRECT_QUERY_KEY = "__rv_redirect";

/**
 * Normalizes a Vite base URL to always start and end with `/`.
 */
export function normalizeSpaBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (trimmed === "" || trimmed === "/") {
    return "/";
  }

  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const collapsed = withLeading.replace(/\/{2,}/gu, "/");
  return collapsed.endsWith("/") ? collapsed : `${collapsed}/`;
}

function getBasePathWithoutTrailingSlash(baseUrl: string): string {
  const normalized = normalizeSpaBaseUrl(baseUrl);
  return normalized === "/" ? "" : normalized.slice(0, -1);
}

/**
 * Encodes a deep-link pathname/search/hash into a static-host-safe 404 redirect URL.
 */
export function buildSpaRedirectTarget(
  pathname: string,
  search: string,
  hash: string,
  baseUrl: string,
): string {
  const normalizedBase = normalizeSpaBaseUrl(baseUrl);
  const baseNoSlash = getBasePathWithoutTrailingSlash(normalizedBase);

  let relativePath = pathname;
  if (baseNoSlash !== "") {
    if (pathname === baseNoSlash) {
      relativePath = "/";
    } else if (pathname.startsWith(`${baseNoSlash}/`)) {
      relativePath = pathname.slice(baseNoSlash.length);
    } else {
      return `${normalizedBase}${hash}`;
    }
  }

  if (!relativePath.startsWith("/")) {
    relativePath = `/${relativePath}`;
  }
  relativePath = relativePath.replace(/\/{2,}/gu, "/");

  if (relativePath.startsWith("//") || relativePath.includes("\\")) {
    return `${normalizedBase}${hash}`;
  }

  const payload = `${relativePath}${search}`;
  return `${normalizedBase}?${SPA_REDIRECT_QUERY_KEY}=${encodeURIComponent(payload)}${hash}`;
}

/**
 * Validates and restores a `?__rv_redirect=` parameter into an app-relative URL.
 */
export function resolveRestoredSpaUrl(
  search: string,
  hash: string,
  baseUrl: string,
): string | null {
  if (search === "") {
    return null;
  }

  const params = new URLSearchParams(search);
  const rawTarget = params.get(SPA_REDIRECT_QUERY_KEY);
  if (rawTarget === null || rawTarget.length === 0) {
    return null;
  }

  if (!rawTarget.startsWith("/") || rawTarget.startsWith("//") || rawTarget.includes("\\")) {
    return null;
  }

  const baseNoSlash = getBasePathWithoutTrailingSlash(baseUrl);
  return `${baseNoSlash}${rawTarget}${hash}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

/**
 * Generates a static `404.html` fallback page that preserves deep-link paths and hashes.
 */
export function generate404Html(baseUrl: string, siteTitle: string): string {
  const normalizedBase = normalizeSpaBaseUrl(baseUrl);
  const safeTitle = escapeHtml(siteTitle.trim() !== "" ? siteTitle.trim() : "Repo-Viewer");
  const safeBaseHref = escapeHtml(normalizedBase);

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <script>
      (function () {
        var base = ${JSON.stringify(normalizedBase)};
        var baseNoSlash = base === "/" ? "" : base.slice(0, -1);
        var loc = window.location;
        var pathname = loc.pathname || "/";
        var rel = pathname;
        if (baseNoSlash !== "") {
          if (pathname === baseNoSlash) {
            rel = "/";
          } else if (pathname.indexOf(baseNoSlash + "/") === 0) {
            rel = pathname.slice(baseNoSlash.length);
          } else {
            loc.replace(base + (loc.hash || ""));
            return;
          }
        }
        if (rel.charAt(0) !== "/") {
          rel = "/" + rel;
        }
        rel = rel.replace(/\\/{2,}/g, "/");
        if (rel.indexOf("//") === 0 || rel.indexOf("\\\\") !== -1) {
          loc.replace(base + (loc.hash || ""));
          return;
        }
        var target = base + "?${SPA_REDIRECT_QUERY_KEY}=" + encodeURIComponent(rel + (loc.search || "")) + (loc.hash || "");
        loc.replace(target);
      })();
    </script>
  </head>
  <body>
    <noscript>
      <p>Redirecting to <a href="${safeBaseHref}">${safeTitle}</a>…</p>
    </noscript>
  </body>
</html>
`;
}
