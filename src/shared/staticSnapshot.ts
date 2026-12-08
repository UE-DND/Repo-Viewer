export interface GitLfsPointerInfo {
  oid: string;
  size: number;
}

const SAFE_BRANCH_KEY_REGEX = /^[a-z0-9._-]{1,48}$/u;
const LFS_VERSION_HEADER = "version https://git-lfs.github.com/spec/v1";
export const LFS_MAX_POINTER_BYTES = 1024;

const HARD_DENIED_SEGMENTS = new Set([".git", ".svn", ".hg", "node_modules", "dist", ".vite"]);

const HARD_DENIED_PREFIXES = [
  "public/static-repo",
  "public/initial-content",
  "public/pwa",
  ".vercel",
] as const;

const HARD_DENIED_BASENAMES = new Set([
  ".ds_store",
  "thumbs.db",
  ".gitkeep",
  ".npmrc",
  ".pypirc",
  ".netrc",
  "id_rsa",
  "id_ed25519",
]);

const ALLOWED_ENV_BASENAMES = new Set([".env.example", ".env.sample", ".env.template"]);

const HARD_DENIED_EXTENSIONS = [".pem", ".key", ".p12", ".pfx"] as const;

function shortHexHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Generates a URL- and filesystem-safe branch key without percent-encoded slashes.
 */
export function toSafeBranchKey(branch: string): string {
  const trimmed = branch.trim();
  if (trimmed !== "." && trimmed !== ".." && SAFE_BRANCH_KEY_REGEX.test(trimmed)) {
    return trimmed;
  }

  const sanitized = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48);
  const prefix =
    sanitized.length > 0 && sanitized !== "." && sanitized !== ".." ? sanitized : "branch";
  return `${prefix}~${shortHexHash(trimmed)}`;
}

/**
 * Detects a Git LFS pointer file and extracts its SHA-256 OID and real byte size.
 */
export function parseGitLfsPointer(input: Uint8Array | string): GitLfsPointerInfo | null {
  let text: string;
  if (typeof input === "string") {
    if (input.length > LFS_MAX_POINTER_BYTES) {
      return null;
    }
    text = input;
  } else {
    if (input.byteLength === 0 || input.byteLength > LFS_MAX_POINTER_BYTES) {
      return null;
    }
    text = new TextDecoder("utf-8", { fatal: false }).decode(input);
  }

  const normalized = text.replace(/\r\n/gu, "\n");
  if (!normalized.startsWith(`${LFS_VERSION_HEADER}\n`)) {
    return null;
  }

  let oid: string | null = null;
  let size: number | null = null;

  for (const rawLine of normalized.split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }

    if (line.startsWith("oid sha256:")) {
      const candidate = line.slice("oid sha256:".length).trim().toLowerCase();
      if (/^[0-9a-f]{64}$/u.test(candidate)) {
        oid = candidate;
      }
      continue;
    }

    if (line.startsWith("size ")) {
      const sizeStr = line.slice("size ".length).trim();
      if (/^\d+$/u.test(sizeStr)) {
        const parsedSize = Number.parseInt(sizeStr, 10);
        if (Number.isSafeInteger(parsedSize) && parsedSize >= 0) {
          size = parsedSize;
        }
      }
    }
  }

  if (oid === null || size === null) {
    return null;
  }

  return { oid, size };
}

/**
 * Normalizes a repository-relative path using forward slashes and no leading/trailing slashes.
 */
export function normalizeStaticRelativePath(input: string): string {
  return input
    .replace(/\\/gu, "/")
    .replace(/\/+/gu, "/")
    .replace(/^\/+|\/+$/gu, "");
}

function escapeRegExpChars(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function globToRegExp(pattern: string): RegExp {
  let regexStr = "^";
  let index = 0;

  while (index < pattern.length) {
    const char = pattern.charAt(index);

    if (char === "*") {
      if (pattern[index + 1] === "*") {
        if (pattern[index + 2] === "/") {
          regexStr += "(?:.*/)?";
          index += 3;
          continue;
        }
        regexStr += ".*";
        index += 2;
        continue;
      }
      regexStr += "[^/]*";
      index += 1;
      continue;
    }

    if (char === "?") {
      regexStr += "[^/]";
      index += 1;
      continue;
    }

    regexStr += escapeRegExpChars(char);
    index += 1;
  }

  regexStr += "$";
  return new RegExp(regexStr, "iu");
}

function matchesExcludePattern(normalizedPath: string, rawPattern: string): boolean {
  const pattern = normalizeStaticRelativePath(rawPattern.trim());
  if (pattern.length === 0) {
    return false;
  }

  if (!pattern.includes("*") && !pattern.includes("?")) {
    const lowerPath = normalizedPath.toLowerCase();
    const lowerPattern = pattern.toLowerCase();
    return lowerPath === lowerPattern || lowerPath.startsWith(`${lowerPattern}/`);
  }

  return globToRegExp(pattern).test(normalizedPath);
}

/**
 * Determines whether a repository-relative path must be excluded from static build outputs.
 */
export function shouldExcludeStaticPath(
  relativePath: string,
  extraPatterns?: readonly string[],
): boolean {
  const normalized = normalizeStaticRelativePath(relativePath);
  if (normalized.length === 0) {
    return true;
  }

  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return true;
  }

  const lowerSegments = segments.map((segment) => segment.toLowerCase());
  if (lowerSegments.some((segment) => HARD_DENIED_SEGMENTS.has(segment))) {
    return true;
  }

  const lowerPath = normalized.toLowerCase();
  if (
    HARD_DENIED_PREFIXES.some(
      (prefix) => lowerPath === prefix || lowerPath.startsWith(`${prefix}/`),
    )
  ) {
    return true;
  }

  const basename = lowerPath.slice(lowerPath.lastIndexOf("/") + 1);
  if (HARD_DENIED_BASENAMES.has(basename)) {
    return true;
  }

  if (
    basename === ".env" ||
    (basename.startsWith(".env.") && !ALLOWED_ENV_BASENAMES.has(basename))
  ) {
    return true;
  }

  if (HARD_DENIED_EXTENSIONS.some((ext) => basename.endsWith(ext))) {
    return true;
  }

  if (extraPatterns !== undefined) {
    for (const pattern of extraPatterns) {
      if (matchesExcludePattern(normalized, pattern)) {
        return true;
      }
    }
  }

  return false;
}
