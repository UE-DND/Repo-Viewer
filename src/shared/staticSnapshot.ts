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
    hash = Math.imul(hash ^ input.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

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

export function parseGitLfsPointer(input: Uint8Array | string): GitLfsPointerInfo | null {
  const text =
    typeof input === "string"
      ? input.length <= LFS_MAX_POINTER_BYTES
        ? input
        : null
      : input.byteLength > 0 && input.byteLength <= LFS_MAX_POINTER_BYTES
        ? new TextDecoder("utf-8", { fatal: false }).decode(input)
        : null;
  if (text === null) {
    return null;
  }
  const normalized = text.replace(/\r\n/gu, "\n");
  if (!normalized.startsWith(`${LFS_VERSION_HEADER}\n`)) {
    return null;
  }
  const oidMatch = /^oid sha256:\s*([0-9a-f]{64})\s*$/imu.exec(normalized);
  const sizeMatch = /^size\s+(\d+)\s*$/mu.exec(normalized);
  if (oidMatch?.[1] === undefined || sizeMatch?.[1] === undefined) {
    return null;
  }
  const size = Number.parseInt(sizeMatch[1], 10);
  return Number.isSafeInteger(size) && size >= 0 ? { oid: oidMatch[1].toLowerCase(), size } : null;
}

export const normalizeStaticRelativePath = (input: string): string =>
  input
    .replace(/\\/gu, "/")
    .replace(/\/+/gu, "/")
    .replace(/^\/+|\/+$/gu, "");

function globToRegExp(pattern: string): RegExp {
  const regexStr = pattern.replace(
    /\*\*\/|\*\*|\*|\?|[.+^${}()|[\]\\]/gu,
    (token) =>
      ({
        "**/": "(?:.*/)?",
        "**": ".*",
        "*": "[^/]*",
        "?": "[^/]",
      })[token] ?? `\\${token}`,
  );
  return new RegExp(`^${regexStr}$`, "iu");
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

export function shouldExcludeStaticPath(
  relativePath: string,
  extraPatterns?: readonly string[],
): boolean {
  const normalized = normalizeStaticRelativePath(relativePath);
  if (normalized.length === 0) {
    return true;
  }
  const segments = normalized.split("/");
  if (segments.some((s) => s === "." || s === ".." || HARD_DENIED_SEGMENTS.has(s.toLowerCase()))) {
    return true;
  }
  const lowerPath = normalized.toLowerCase();
  if (HARD_DENIED_PREFIXES.some((p) => lowerPath === p || lowerPath.startsWith(`${p}/`))) {
    return true;
  }
  const basename = lowerPath.slice(lowerPath.lastIndexOf("/") + 1);
  if (
    HARD_DENIED_BASENAMES.has(basename) ||
    basename === ".env" ||
    (basename.startsWith(".env.") && !ALLOWED_ENV_BASENAMES.has(basename)) ||
    HARD_DENIED_EXTENSIONS.some((ext) => basename.endsWith(ext))
  ) {
    return true;
  }
  return extraPatterns?.some((p) => matchesExcludePattern(normalized, p)) === true;
}
