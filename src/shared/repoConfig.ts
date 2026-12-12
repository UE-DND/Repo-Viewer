/**
 * Dependency-free configuration schema, parsers, and resolvers shared across
 * browser runtime, Vite tooling, Vercel API, and Node build scripts.
 */

export type DataMode = "api" | "static";
export type LogLevel = "silent" | "error" | "warn" | "debug";
export type StaticRemoteRefStrategy = "commit" | "branch";

export interface ParsedRepoSpec {
  owner: string;
  name: string;
  branch?: string;
}

export type ParsedStaticSource =
  | { mode: "auto" }
  | { mode: "remote" }
  | { mode: "local"; dir?: string; worktree: boolean };

export interface RepoViewerFileConfig {
  $schema?: string;
  repo?: string;
  site?: {
    title?: string;
    description?: string;
    keywords?: string[] | string;
    ogImage?: string;
    footerLeftText?: string;
  };
  homepage?: { allowedFolders?: string[]; allowedFileTypes?: string[] };
  download?: { hideFolders?: string[] };
  preview?: { maxTextSize?: string | number };
  static?: {
    maxFileSize?: string | number;
    remoteExtensions?: string[];
    exclude?: string[];
    remoteRefStrategy?: StaticRemoteRefStrategy;
    basePath?: string;
  };
}

export interface PublicAppConfig {
  site: { title: string; description: string; keywords: string; ogImage: string };
  github: { repoOwner: string; repoName: string; repoBranch: string };
  features: {
    homepageFilter: { enabled: boolean; allowedFolders: string[]; allowedFileTypes: string[] };
    hideDownload: { enabled: boolean; hiddenFolders: string[] };
    footer: { leftText: string };
  };
  data: { mode: DataMode; staticBasePath: string; maxTextPreviewBytes: number };
  proxy: { urls: string[]; recoveryTime: number };
  logging: { level: LogLevel };
}

export interface ResolvedStaticBuildConfig {
  repo: ParsedRepoSpec | null;
  source: ParsedStaticSource;
  maxFileSize: number;
  remoteExtensions: string[];
  excludePatterns: string[];
  remoteRefStrategy: StaticRemoteRefStrategy;
  staticBasePath: string;
}

export const REPO_VIEWER_CONFIG_FILENAME = "repo-viewer.config.json";

export const CONFIG_DEFAULTS = {
  SITE_TITLE: "Repo-Viewer",
  SITE_DESCRIPTION: "基于MD3设计语言的GitHub仓库浏览应用",
  SITE_KEYWORDS: "GitHub, 仓库, 浏览器, 代码, 查看器",
  SITE_OG_IMAGE: "/icon.svg",

  GITHUB_REPO_OWNER: "CQUT-OpenProject",
  GITHUB_REPO_NAME: "Repo-Viewer",
  GITHUB_REPO_BRANCH: "master",
  OMITTED_BRANCH_FALLBACK: "main",

  DATA_MODE: "api" as DataMode,
  STATIC_BASE_PATH: "/static-repo",
  STATIC_MAX_FILE_SIZE: 2 * 1024 * 1024,
  STATIC_REMOTE_REF_STRATEGY: "commit" as StaticRemoteRefStrategy,
  MAX_TEXT_PREVIEW_SIZE: 10 * 1024 * 1024,

  DOWNLOAD_PROXY_URL: "https://gh-proxy.com,https://ghproxy.com,https://raw.staticdn.net",
  PROXY_RECOVERY_TIME_MS: 300000,

  LOG_LEVEL: "error" as LogLevel,
} as const;

const DISABLED_PROXY_VALUES = new Set(["none", "direct", "off"]);
const LOG_LEVELS = new Set<LogLevel>(["silent", "error", "warn", "debug"]);
const BYTE_UNIT_MULTIPLIERS: Record<string, number> = {
  "": 1,
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 ** 2,
  mib: 1024 ** 2,
  gb: 1024 ** 3,
  gib: 1024 ** 3,
};

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const normalizeEnvValue = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const normalizeBaseUrl = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? "";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
};

export const normalizeStaticBasePath = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "" || trimmed === "/") {
    return CONFIG_DEFAULTS.STATIC_BASE_PATH;
  }
  return (trimmed.startsWith("/") ? trimmed : `/${trimmed}`).replace(/\/+$/u, "");
};

export const parseDataMode = (value: string | undefined): DataMode =>
  normalizeEnvValue(value)?.toLowerCase() === "static" ? "static" : "api";

export const parseLogLevel = (value: string | undefined): LogLevel => {
  const normalized = normalizeEnvValue(value)?.toLowerCase() as LogLevel | undefined;
  return normalized !== undefined && LOG_LEVELS.has(normalized)
    ? normalized
    : CONFIG_DEFAULTS.LOG_LEVEL;
};

export const parseRemoteRefStrategy = (value: string | undefined): StaticRemoteRefStrategy =>
  normalizeEnvValue(value)?.toLowerCase() === "branch" ? "branch" : "commit";

export const parseStringList = (value: string | undefined): string[] => {
  const normalized = normalizeEnvValue(value);
  return normalized === undefined
    ? []
    : [
        ...new Set(
          normalized
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ];
};

export const normalizeExtensionList = (items: readonly string[]): string[] => [
  ...new Set(items.map((s) => s.trim().replace(/^\./u, "").toLowerCase()).filter(Boolean)),
];

export const parseProxyUrls = (raw: string): string[] =>
  raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !DISABLED_PROXY_VALUES.has(s.toLowerCase()));

export const parseByteSizeValue = (
  value: string | number | undefined,
  fallback: number,
  options?: { min?: number },
): number => {
  const min = options?.min ?? 0;
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= min ? Math.floor(value) : fallback;
  }
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/u.exec(trimmed);
  const multiplier = match !== null ? BYTE_UNIT_MULTIPLIERS[match[2] ?? ""] : undefined;
  if (multiplier === undefined) {
    return fallback;
  }
  const bytes = Math.floor(Number.parseFloat(trimmed) * multiplier);
  return Number.isFinite(bytes) && bytes >= min ? bytes : fallback;
};

export const parseRepoSpec = (raw: string | undefined): ParsedRepoSpec | null => {
  const trimmed = normalizeEnvValue(raw);
  if (trimmed === undefined) {
    return null;
  }

  let candidate = trimmed;
  let branch: string | undefined;
  const atIndex = candidate.indexOf("@");
  if (atIndex !== -1) {
    branch = candidate.slice(atIndex + 1).trim();
    candidate = candidate.slice(0, atIndex).trim();
    if (branch.length === 0) {
      return null;
    }
  }

  const [rawOwner = "", rawName = "", extra] = candidate
    .replace(/^https?:\/\/github\.com\//iu, "")
    .replace(/^\/+|\/+$/gu, "")
    .replace(/\.git$/iu, "")
    .split("/");
  const owner = rawOwner.trim();
  const name = rawName.trim();
  if (
    extra !== undefined ||
    owner.length === 0 ||
    name.length === 0 ||
    owner === "." ||
    owner === ".." ||
    name === "." ||
    name === ".." ||
    /\s/u.test(owner) ||
    /\s/u.test(name)
  ) {
    return null;
  }
  return branch !== undefined ? { owner, name, branch } : { owner, name };
};

export const isValidTokenValue = (token: unknown): token is string => {
  const normalized = normalizeEnvValue(token);
  return (
    normalized !== undefined &&
    normalized !== "your_token_here" &&
    !normalized.toLowerCase().includes("placeholder")
  );
};

export const parseTokenList = (raw: string | undefined): string[] => {
  const normalized = normalizeEnvValue(raw);
  return normalized === undefined
    ? []
    : [...new Set(normalized.split(/[\s,]+/u).filter(isValidTokenValue))];
};

export const parseStaticSource = (raw: string | undefined): ParsedStaticSource => {
  const trimmed = normalizeEnvValue(raw);
  if (trimmed === undefined) {
    return { mode: "auto" };
  }
  const lower = trimmed.toLowerCase();
  if (lower === "auto" || lower === "remote") {
    return { mode: lower };
  }
  if (lower === "local" || lower === "worktree") {
    return { mode: "local", worktree: lower === "worktree" };
  }
  const prefix = lower.startsWith("worktree:")
    ? "worktree:"
    : lower.startsWith("local:")
      ? "local:"
      : null;
  if (prefix !== null) {
    const dir = trimmed.slice(prefix.length).trim();
    const worktree = prefix === "worktree:";
    return dir.length > 0 ? { mode: "local", dir, worktree } : { mode: "local", worktree };
  }
  return { mode: "local", dir: trimmed, worktree: false };
};

type FieldKind = "string" | "stringArray" | "size" | "keywords" | "remoteRefStrategy";

function validateField(value: unknown, kind: FieldKind, fullKey: string): unknown {
  if (kind === "string") {
    if (typeof value !== "string") {
      throw new Error(`[config] Expected "${fullKey}" to be a string.`);
    }
    return value;
  }
  if (kind === "stringArray") {
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
      throw new Error(`[config] Expected "${fullKey}" to be an array of strings.`);
    }
    return (value as string[]).map((s) => s.trim()).filter(Boolean);
  }
  if (kind === "size") {
    if (typeof value !== "string" && typeof value !== "number") {
      throw new Error(`[config] Expected "${fullKey}" to be a size string or number.`);
    }
    return value;
  }
  if (kind === "keywords") {
    if (typeof value === "string") {
      return value;
    }
    if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      return (value as string[]).map((s) => s.trim()).filter(Boolean);
    }
    throw new Error(`[config] Expected "${fullKey}" to be a string or array of strings.`);
  }
  if (typeof value !== "string") {
    throw new Error(`[config] Expected "${fullKey}" to be a string.`);
  }
  const normalized = value.trim().toLowerCase();
  if (normalized !== "commit" && normalized !== "branch") {
    throw new Error(
      `[config] Invalid "${fullKey}" value "${value}". Expected "commit" or "branch".`,
    );
  }
  return normalized;
}

function validateSection(
  root: Record<string, unknown>,
  sectionKey: string,
  schema: Record<string, FieldKind>,
): Record<string, unknown> | undefined {
  const raw = root[sectionKey];
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new Error(`[config] Expected "${sectionKey}" to be an object.`);
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const kind = schema[key];
    if (kind === undefined) {
      throw new Error(`[config] Unknown configuration key "${sectionKey}.${key}".`);
    }
    if (value !== undefined) {
      out[key] = validateField(value, kind, `${sectionKey}.${key}`);
    }
  }
  return out;
}

const SECTION_SCHEMAS: Record<string, Record<string, FieldKind>> = {
  site: {
    title: "string",
    description: "string",
    keywords: "keywords",
    ogImage: "string",
    footerLeftText: "string",
  },
  homepage: { allowedFolders: "stringArray", allowedFileTypes: "stringArray" },
  download: { hideFolders: "stringArray" },
  preview: { maxTextSize: "size" },
  static: {
    maxFileSize: "size",
    remoteExtensions: "stringArray",
    exclude: "stringArray",
    remoteRefStrategy: "remoteRefStrategy",
    basePath: "string",
  },
};
const ROOT_KEYS = new Set(["$schema", "repo", ...Object.keys(SECTION_SCHEMAS)]);

export const validateRepoViewerFileConfig = (raw: unknown): RepoViewerFileConfig => {
  if (!isPlainRecord(raw)) {
    throw new Error(`[config] ${REPO_VIEWER_CONFIG_FILENAME} must contain a JSON object.`);
  }
  for (const key of Object.keys(raw)) {
    if (!ROOT_KEYS.has(key)) {
      throw new Error(`[config] Unknown configuration key "${key}".`);
    }
  }

  const config: Record<string, unknown> = {};
  if (raw["$schema"] !== undefined) {
    config["$schema"] = validateField(raw["$schema"], "string", "$schema");
  }
  if (raw["repo"] !== undefined) {
    const repo = validateField(raw["repo"], "string", "repo") as string;
    const normalizedRepo = normalizeEnvValue(repo);
    if (normalizedRepo !== undefined) {
      if (parseRepoSpec(normalizedRepo) === null) {
        throw new Error(
          `[config] Invalid "repo" value "${repo}". Expected "owner/repo" or "owner/repo@branch".`,
        );
      }
      config["repo"] = normalizedRepo;
    }
  }
  for (const [sectionKey, schema] of Object.entries(SECTION_SCHEMAS)) {
    const validated = validateSection(raw, sectionKey, schema);
    if (validated !== undefined) {
      config[sectionKey] = validated;
    }
  }
  return config as RepoViewerFileConfig;
};

const resolveFileKeywords = (keywords: string[] | string | undefined): string | undefined => {
  if (keywords === undefined) {
    return undefined;
  }
  if (typeof keywords === "string") {
    return normalizeEnvValue(keywords);
  }
  const joined = keywords
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
  return joined.length > 0 ? joined : undefined;
};

const resolveList = (envRaw: string | undefined, fileList: string[] | undefined): string[] => {
  const normalized = normalizeEnvValue(envRaw);
  return normalized !== undefined ? parseStringList(normalized) : (fileList ?? []);
};

export const resolveConfiguredRepoSpec = (
  env: Record<string, string | undefined>,
  fileConfig?: RepoViewerFileConfig | null,
): ParsedRepoSpec | null => {
  for (const [raw, label] of [
    [env["GITHUB_REPO"], "GITHUB_REPO"],
    [fileConfig?.repo, `repo`],
  ] as const) {
    const normalized = normalizeEnvValue(raw);
    if (normalized !== undefined) {
      const parsed = parseRepoSpec(normalized);
      if (parsed === null) {
        const suffix = label === "repo" ? ` in ${REPO_VIEWER_CONFIG_FILENAME}` : "";
        throw new Error(
          `Invalid ${label} "${normalized}"${suffix}. Expected "owner/repo" or "owner/repo@branch".`,
        );
      }
      return parsed;
    }
  }
  return null;
};

export const resolvePublicAppConfig = ({
  env,
  fileConfig,
}: {
  env: Record<string, string | undefined>;
  fileConfig?: RepoViewerFileConfig | null;
}): PublicAppConfig => {
  const configuredRepo = resolveConfiguredRepoSpec(env, fileConfig);
  const dataMode = parseDataMode(env["DATA_MODE"]);
  const allowedFolders = resolveList(
    env["HOMEPAGE_ALLOWED_FOLDERS"],
    fileConfig?.homepage?.allowedFolders,
  );
  const allowedFileTypes = normalizeExtensionList(
    resolveList(env["HOMEPAGE_ALLOWED_FILETYPES"], fileConfig?.homepage?.allowedFileTypes),
  );
  const hiddenFolders = resolveList(
    env["HIDE_DOWNLOAD_FOLDERS"],
    fileConfig?.download?.hideFolders,
  );

  return {
    site: {
      title:
        normalizeEnvValue(env["SITE_TITLE"]) ??
        normalizeEnvValue(fileConfig?.site?.title) ??
        CONFIG_DEFAULTS.SITE_TITLE,
      description:
        normalizeEnvValue(env["SITE_DESCRIPTION"]) ??
        normalizeEnvValue(fileConfig?.site?.description) ??
        CONFIG_DEFAULTS.SITE_DESCRIPTION,
      keywords:
        normalizeEnvValue(env["SITE_KEYWORDS"]) ??
        resolveFileKeywords(fileConfig?.site?.keywords) ??
        CONFIG_DEFAULTS.SITE_KEYWORDS,
      ogImage:
        normalizeEnvValue(env["SITE_OG_IMAGE"]) ??
        normalizeEnvValue(fileConfig?.site?.ogImage) ??
        CONFIG_DEFAULTS.SITE_OG_IMAGE,
    },
    github: {
      repoOwner: configuredRepo?.owner ?? CONFIG_DEFAULTS.GITHUB_REPO_OWNER,
      repoName: configuredRepo?.name ?? CONFIG_DEFAULTS.GITHUB_REPO_NAME,
      repoBranch:
        configuredRepo !== null
          ? (configuredRepo.branch ?? CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK)
          : CONFIG_DEFAULTS.GITHUB_REPO_BRANCH,
    },
    features: {
      homepageFilter: {
        enabled: allowedFolders.length > 0 || allowedFileTypes.length > 0,
        allowedFolders,
        allowedFileTypes,
      },
      hideDownload: { enabled: hiddenFolders.length > 0, hiddenFolders },
      footer: {
        leftText:
          normalizeEnvValue(env["FOOTER_LEFT_TEXT"]) ??
          normalizeEnvValue(fileConfig?.site?.footerLeftText) ??
          "",
      },
    },
    data: {
      mode: dataMode,
      staticBasePath: normalizeStaticBasePath(
        normalizeEnvValue(env["STATIC_BASE_PATH"]) ?? fileConfig?.static?.basePath,
      ),
      maxTextPreviewBytes: parseByteSizeValue(
        normalizeEnvValue(env["MAX_TEXT_PREVIEW_SIZE"]) ?? fileConfig?.preview?.maxTextSize,
        CONFIG_DEFAULTS.MAX_TEXT_PREVIEW_SIZE,
        { min: 1 },
      ),
    },
    proxy: {
      urls: parseProxyUrls(
        normalizeEnvValue(env["DOWNLOAD_PROXY_URL"]) ??
          (dataMode === "static" ? "" : CONFIG_DEFAULTS.DOWNLOAD_PROXY_URL),
      ),
      recoveryTime: CONFIG_DEFAULTS.PROXY_RECOVERY_TIME_MS,
    },
    logging: { level: parseLogLevel(env["LOG_LEVEL"]) },
  };
};

export const resolveStaticBuildConfig = ({
  env,
  fileConfig,
}: {
  env: Record<string, string | undefined>;
  fileConfig?: RepoViewerFileConfig | null;
}): ResolvedStaticBuildConfig => ({
  repo: resolveConfiguredRepoSpec(env, fileConfig),
  source: parseStaticSource(env["STATIC_SOURCE"]),
  maxFileSize: parseByteSizeValue(
    normalizeEnvValue(env["STATIC_MAX_FILE_SIZE"]) ?? fileConfig?.static?.maxFileSize,
    CONFIG_DEFAULTS.STATIC_MAX_FILE_SIZE,
    { min: 0 },
  ),
  remoteExtensions: normalizeExtensionList(
    resolveList(env["STATIC_REMOTE_EXTENSIONS"], fileConfig?.static?.remoteExtensions),
  ),
  excludePatterns: resolveList(env["STATIC_EXCLUDE_PATTERNS"], fileConfig?.static?.exclude),
  remoteRefStrategy: parseRemoteRefStrategy(
    normalizeEnvValue(env["STATIC_REMOTE_REF_STRATEGY"]) ?? fileConfig?.static?.remoteRefStrategy,
  ),
  staticBasePath: normalizeStaticBasePath(
    normalizeEnvValue(env["STATIC_BASE_PATH"]) ?? fileConfig?.static?.basePath,
  ),
});
