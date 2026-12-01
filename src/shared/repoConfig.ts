/**
 * Shared configuration schema, parsers, and resolvers used across browser runtime,
 * Vite build/dev tooling, and Node build scripts.
 *
 * Kept dependency-free so both bundled frontend modules and native Node scripts
 * can import it directly without cross-environment loader friction.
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
  homepage?: {
    allowedFolders?: string[];
    allowedFileTypes?: string[];
  };
  download?: {
    hideFolders?: string[];
  };
  preview?: {
    maxTextSize?: string | number;
  };
  static?: {
    maxFileSize?: string | number;
    remoteExtensions?: string[];
    exclude?: string[];
    remoteRefStrategy?: StaticRemoteRefStrategy;
    basePath?: string;
  };
}

export interface PublicAppConfig {
  site: {
    title: string;
    description: string;
    keywords: string;
    ogImage: string;
  };
  github: {
    repoOwner: string;
    repoName: string;
    repoBranch: string;
  };
  features: {
    homepageFilter: {
      enabled: boolean;
      allowedFolders: string[];
      allowedFileTypes: string[];
    };
    hideDownload: {
      enabled: boolean;
      hiddenFolders: string[];
    };
    footer: {
      leftText: string;
    };
  };
  data: {
    mode: DataMode;
    staticBasePath: string;
    maxTextPreviewBytes: number;
  };
  proxy: {
    urls: string[];
    recoveryTime: number;
  };
  logging: {
    level: LogLevel;
  };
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

const DEFAULT_STATIC_MAX_FILE_SIZE = 2 * 1024 * 1024;
const DEFAULT_MAX_TEXT_PREVIEW_SIZE = 10 * 1024 * 1024;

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
  STATIC_MAX_FILE_SIZE: DEFAULT_STATIC_MAX_FILE_SIZE,
  STATIC_REMOTE_REF_STRATEGY: "commit" as StaticRemoteRefStrategy,
  MAX_TEXT_PREVIEW_SIZE: DEFAULT_MAX_TEXT_PREVIEW_SIZE,

  DOWNLOAD_PROXY_URL: "https://gh-proxy.com,https://ghproxy.com,https://raw.staticdn.net",
  PROXY_RECOVERY_TIME_MS: 300000,

  LOG_LEVEL: "error" as LogLevel,
} as const;

const DISABLED_PROXY_VALUES = new Set(["none", "direct", "off"]);

const BYTE_UNIT_MULTIPLIERS: Record<string, number> = {
  "": 1,
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 * 1024,
  mib: 1024 * 1024,
  gb: 1024 * 1024 * 1024,
  gib: 1024 * 1024 * 1024,
};

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const normalizeEnvValue = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const normalizeBaseUrl = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? "";

  if (trimmed === "" || trimmed === "/") {
    return "/";
  }

  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith("/") ? withLeadingSlash : `${withLeadingSlash}/`;
};

export const normalizeStaticBasePath = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "" || trimmed === "/") {
    return CONFIG_DEFAULTS.STATIC_BASE_PATH;
  }
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/u, "");
};

export const parseDataMode = (value: string | undefined): DataMode =>
  normalizeEnvValue(value)?.toLowerCase() === "static" ? "static" : "api";

export const parseLogLevel = (value: string | undefined): LogLevel => {
  const normalized = normalizeEnvValue(value)?.toLowerCase();
  if (
    normalized === "silent" ||
    normalized === "error" ||
    normalized === "warn" ||
    normalized === "debug"
  ) {
    return normalized;
  }
  return CONFIG_DEFAULTS.LOG_LEVEL;
};

export const parseRemoteRefStrategy = (value: string | undefined): StaticRemoteRefStrategy =>
  normalizeEnvValue(value)?.toLowerCase() === "branch" ? "branch" : "commit";

export const parseStringList = (value: string | undefined): string[] => {
  const normalized = normalizeEnvValue(value);
  if (normalized === undefined) {
    return [];
  }
  return Array.from(
    new Set(
      normalized
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  );
};

export const normalizeExtensionList = (items: readonly string[]): string[] =>
  Array.from(
    new Set(
      items
        .map((item) => item.trim().replace(/^\./u, "").toLowerCase())
        .filter((item) => item.length > 0),
    ),
  );

export const parseProxyUrls = (raw: string): string[] => {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || DISABLED_PROXY_VALUES.has(trimmed.toLowerCase())) {
    return [];
  }

  return trimmed
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && !DISABLED_PROXY_VALUES.has(item.toLowerCase()));
};

export const parseByteSizeValue = (
  value: string | number | undefined,
  fallback: number,
  options?: { min?: number },
): number => {
  const min = options?.min ?? 0;

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < min) {
      return fallback;
    }
    return Math.floor(value);
  }

  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0) {
    return fallback;
  }

  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/u.exec(trimmed);
  if (match === null) {
    return fallback;
  }

  const numStr = match[1];
  const unit = match[2] ?? "";
  const multiplier = BYTE_UNIT_MULTIPLIERS[unit];
  if (numStr === undefined || multiplier === undefined) {
    return fallback;
  }

  const parsed = Number.parseFloat(numStr);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  const bytes = Math.floor(parsed * multiplier);
  if (!Number.isFinite(bytes) || bytes < min) {
    return fallback;
  }

  return bytes;
};

/**
 * Parses `owner/repo`, `owner/repo@branch`, or a GitHub repository URL.
 * Branch names containing slashes (e.g. `owner/repo@release/v2`) are preserved.
 */
export const parseRepoSpec = (raw: string | undefined): ParsedRepoSpec | null => {
  const trimmed = normalizeEnvValue(raw);
  if (trimmed === undefined) {
    return null;
  }

  let candidate = trimmed;
  let branch: string | undefined;

  const atIndex = candidate.indexOf("@");
  if (atIndex !== -1) {
    const rawBranch = candidate.slice(atIndex + 1).trim();
    candidate = candidate.slice(0, atIndex).trim();
    if (rawBranch.length === 0) {
      return null;
    }
    branch = rawBranch;
  }

  if (/^https?:\/\/github\.com\//iu.test(candidate)) {
    candidate = candidate.replace(/^https?:\/\/github\.com\//iu, "");
  }

  candidate = candidate.replace(/^\/+|\/+$/gu, "").replace(/\.git$/iu, "");
  const segments = candidate.split("/");
  if (segments.length !== 2) {
    return null;
  }

  const owner = segments[0]?.trim() ?? "";
  const name = segments[1]?.trim() ?? "";
  if (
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
  if (normalized === undefined) {
    return false;
  }
  return !(normalized === "your_token_here" || normalized.toLowerCase().includes("placeholder"));
};

/**
 * Parses one or more GitHub tokens from a single `GITHUB_TOKEN` value
 * separated by commas or whitespace/newlines.
 */
export const parseTokenList = (raw: string | undefined): string[] => {
  const normalized = normalizeEnvValue(raw);
  if (normalized === undefined) {
    return [];
  }

  return Array.from(
    new Set(
      normalized
        .split(/[\s,]+/u)
        .map((item) => item.trim())
        .filter((item) => isValidTokenValue(item)),
    ),
  );
};

/**
 * Parses `STATIC_SOURCE`:
 * - `auto` (default)
 * - `remote`
 * - `local`
 * - `worktree`
 * - `local:<dir>` or `<dir>`
 * - `worktree:<dir>`
 */
export const parseStaticSource = (raw: string | undefined): ParsedStaticSource => {
  const trimmed = normalizeEnvValue(raw);
  if (trimmed === undefined) {
    return { mode: "auto" };
  }

  const lower = trimmed.toLowerCase();
  if (lower === "auto") {
    return { mode: "auto" };
  }
  if (lower === "remote") {
    return { mode: "remote" };
  }
  if (lower === "local") {
    return { mode: "local", worktree: false };
  }
  if (lower === "worktree") {
    return { mode: "local", worktree: true };
  }
  if (lower.startsWith("worktree:")) {
    const dir = trimmed.slice("worktree:".length).trim();
    return dir.length > 0
      ? { mode: "local", dir, worktree: true }
      : { mode: "local", worktree: true };
  }
  if (lower.startsWith("local:")) {
    const dir = trimmed.slice("local:".length).trim();
    return dir.length > 0
      ? { mode: "local", dir, worktree: false }
      : { mode: "local", worktree: false };
  }

  return { mode: "local", dir: trimmed, worktree: false };
};

const assertOptionalString = (
  record: Record<string, unknown>,
  key: string,
  section: string,
): string | undefined => {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`[config] Expected "${section}${key}" to be a string.`);
  }
  return value;
};

const assertOptionalStringArray = (
  record: Record<string, unknown>,
  key: string,
  section: string,
): string[] | undefined => {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`[config] Expected "${section}${key}" to be an array of strings.`);
  }
  return (value as string[]).map((item) => item.trim()).filter((item) => item.length > 0);
};

const assertOptionalSize = (
  record: Record<string, unknown>,
  key: string,
  section: string,
): string | number | undefined => {
  const value = record[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`[config] Expected "${section}${key}" to be a size string or number.`);
  }
  return value;
};

const assertOptionalSection = (
  root: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined => {
  const value = root[key];
  if (value === undefined) {
    return undefined;
  }
  if (!isPlainRecord(value)) {
    throw new Error(`[config] Expected "${key}" to be an object.`);
  }
  return value;
};

const assertAllowedKeys = (
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  section: string,
): void => {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new Error(`[config] Unknown configuration key "${section}${key}".`);
    }
  }
};

const ROOT_KEYS = new Set(["$schema", "repo", "site", "homepage", "download", "preview", "static"]);
const SITE_KEYS = new Set(["title", "description", "keywords", "ogImage", "footerLeftText"]);
const HOMEPAGE_KEYS = new Set(["allowedFolders", "allowedFileTypes"]);
const DOWNLOAD_KEYS = new Set(["hideFolders"]);
const PREVIEW_KEYS = new Set(["maxTextSize"]);
const STATIC_KEYS = new Set([
  "maxFileSize",
  "remoteExtensions",
  "exclude",
  "remoteRefStrategy",
  "basePath",
]);

export const validateRepoViewerFileConfig = (raw: unknown): RepoViewerFileConfig => {
  if (!isPlainRecord(raw)) {
    throw new Error(`[config] ${REPO_VIEWER_CONFIG_FILENAME} must contain a JSON object.`);
  }
  assertAllowedKeys(raw, ROOT_KEYS, "");

  const config: RepoViewerFileConfig = {};

  const schema = assertOptionalString(raw, "$schema", "");
  if (schema !== undefined) {
    config.$schema = schema;
  }

  const repo = assertOptionalString(raw, "repo", "");
  if (repo !== undefined) {
    const normalizedRepo = normalizeEnvValue(repo);
    if (normalizedRepo !== undefined) {
      if (parseRepoSpec(normalizedRepo) === null) {
        throw new Error(
          `[config] Invalid "repo" value "${repo}". Expected "owner/repo" or "owner/repo@branch".`,
        );
      }
      config.repo = normalizedRepo;
    }
  }

  const siteRaw = assertOptionalSection(raw, "site");
  if (siteRaw !== undefined) {
    assertAllowedKeys(siteRaw, SITE_KEYS, "site.");
    const site: NonNullable<RepoViewerFileConfig["site"]> = {};
    const title = assertOptionalString(siteRaw, "title", "site.");
    const description = assertOptionalString(siteRaw, "description", "site.");
    const ogImage = assertOptionalString(siteRaw, "ogImage", "site.");
    const footerLeftText = assertOptionalString(siteRaw, "footerLeftText", "site.");

    if (title !== undefined) {
      site.title = title;
    }
    if (description !== undefined) {
      site.description = description;
    }
    if (ogImage !== undefined) {
      site.ogImage = ogImage;
    }
    if (footerLeftText !== undefined) {
      site.footerLeftText = footerLeftText;
    }

    const keywordsRaw = siteRaw["keywords"];
    if (keywordsRaw !== undefined) {
      if (typeof keywordsRaw === "string") {
        site.keywords = keywordsRaw;
      } else if (
        Array.isArray(keywordsRaw) &&
        keywordsRaw.every((item) => typeof item === "string")
      ) {
        site.keywords = (keywordsRaw as string[])
          .map((item) => item.trim())
          .filter((item) => item.length > 0);
      } else {
        throw new Error('[config] Expected "site.keywords" to be a string or array of strings.');
      }
    }

    config.site = site;
  }

  const homepageRaw = assertOptionalSection(raw, "homepage");
  if (homepageRaw !== undefined) {
    assertAllowedKeys(homepageRaw, HOMEPAGE_KEYS, "homepage.");
    const homepage: NonNullable<RepoViewerFileConfig["homepage"]> = {};
    const allowedFolders = assertOptionalStringArray(homepageRaw, "allowedFolders", "homepage.");
    const allowedFileTypes = assertOptionalStringArray(
      homepageRaw,
      "allowedFileTypes",
      "homepage.",
    );
    if (allowedFolders !== undefined) {
      homepage.allowedFolders = allowedFolders;
    }
    if (allowedFileTypes !== undefined) {
      homepage.allowedFileTypes = allowedFileTypes;
    }
    config.homepage = homepage;
  }

  const downloadRaw = assertOptionalSection(raw, "download");
  if (downloadRaw !== undefined) {
    assertAllowedKeys(downloadRaw, DOWNLOAD_KEYS, "download.");
    const download: NonNullable<RepoViewerFileConfig["download"]> = {};
    const hideFolders = assertOptionalStringArray(downloadRaw, "hideFolders", "download.");
    if (hideFolders !== undefined) {
      download.hideFolders = hideFolders;
    }
    config.download = download;
  }

  const previewRaw = assertOptionalSection(raw, "preview");
  if (previewRaw !== undefined) {
    assertAllowedKeys(previewRaw, PREVIEW_KEYS, "preview.");
    const preview: NonNullable<RepoViewerFileConfig["preview"]> = {};
    const maxTextSize = assertOptionalSize(previewRaw, "maxTextSize", "preview.");
    if (maxTextSize !== undefined) {
      preview.maxTextSize = maxTextSize;
    }
    config.preview = preview;
  }

  const staticRaw = assertOptionalSection(raw, "static");
  if (staticRaw !== undefined) {
    assertAllowedKeys(staticRaw, STATIC_KEYS, "static.");
    const staticSection: NonNullable<RepoViewerFileConfig["static"]> = {};
    const maxFileSize = assertOptionalSize(staticRaw, "maxFileSize", "static.");
    const remoteExtensions = assertOptionalStringArray(staticRaw, "remoteExtensions", "static.");
    const exclude = assertOptionalStringArray(staticRaw, "exclude", "static.");
    const basePath = assertOptionalString(staticRaw, "basePath", "static.");
    const remoteRefStrategy = assertOptionalString(staticRaw, "remoteRefStrategy", "static.");

    if (maxFileSize !== undefined) {
      staticSection.maxFileSize = maxFileSize;
    }
    if (remoteExtensions !== undefined) {
      staticSection.remoteExtensions = remoteExtensions;
    }
    if (exclude !== undefined) {
      staticSection.exclude = exclude;
    }
    if (basePath !== undefined) {
      staticSection.basePath = basePath;
    }
    if (remoteRefStrategy !== undefined) {
      const normalizedStrategy = remoteRefStrategy.trim().toLowerCase();
      if (normalizedStrategy !== "commit" && normalizedStrategy !== "branch") {
        throw new Error(
          `[config] Invalid "static.remoteRefStrategy" value "${remoteRefStrategy}". Expected "commit" or "branch".`,
        );
      }
      staticSection.remoteRefStrategy = normalizedStrategy;
    }

    config.static = staticSection;
  }

  return config;
};

const resolveFileKeywords = (keywords: string[] | string | undefined): string | undefined => {
  if (keywords === undefined) {
    return undefined;
  }
  if (typeof keywords === "string") {
    return normalizeEnvValue(keywords);
  }
  const joined = keywords
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .join(", ");
  return joined.length > 0 ? joined : undefined;
};

/**
 * Resolves explicit repo target from `GITHUB_REPO` env var or `repo-viewer.config.json`.
 * Throws if an explicit non-empty `GITHUB_REPO` value is malformed.
 */
export const resolveConfiguredRepoSpec = (
  env: Record<string, string | undefined>,
  fileConfig?: RepoViewerFileConfig | null,
): ParsedRepoSpec | null => {
  const envRepoRaw = normalizeEnvValue(env["GITHUB_REPO"]);
  if (envRepoRaw !== undefined) {
    const parsed = parseRepoSpec(envRepoRaw);
    if (parsed === null) {
      throw new Error(
        `Invalid GITHUB_REPO "${envRepoRaw}". Expected "owner/repo" or "owner/repo@branch".`,
      );
    }
    return parsed;
  }

  const fileRepoRaw = normalizeEnvValue(fileConfig?.repo);
  if (fileRepoRaw !== undefined) {
    const parsed = parseRepoSpec(fileRepoRaw);
    if (parsed === null) {
      throw new Error(
        `Invalid repo "${fileRepoRaw}" in ${REPO_VIEWER_CONFIG_FILENAME}. Expected "owner/repo" or "owner/repo@branch".`,
      );
    }
    return parsed;
  }

  return null;
};

/**
 * Resolves all public client configuration with precedence:
 * `environment variables > repo-viewer.config.json > built-in defaults`.
 * Never includes server secrets such as `GITHUB_TOKEN`.
 */
export const resolvePublicAppConfig = ({
  env,
  fileConfig,
}: {
  env: Record<string, string | undefined>;
  fileConfig?: RepoViewerFileConfig | null;
}): PublicAppConfig => {
  const configuredRepo = resolveConfiguredRepoSpec(env, fileConfig);
  const repoOwner = configuredRepo?.owner ?? CONFIG_DEFAULTS.GITHUB_REPO_OWNER;
  const repoName = configuredRepo?.name ?? CONFIG_DEFAULTS.GITHUB_REPO_NAME;
  const repoBranch =
    configuredRepo !== null
      ? (configuredRepo.branch ?? CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK)
      : CONFIG_DEFAULTS.GITHUB_REPO_BRANCH;

  const dataMode = parseDataMode(env["DATA_MODE"]);
  const staticBasePath = normalizeStaticBasePath(
    normalizeEnvValue(env["STATIC_BASE_PATH"]) ?? fileConfig?.static?.basePath,
  );

  const envMaxTextPreview = normalizeEnvValue(env["MAX_TEXT_PREVIEW_SIZE"]);
  const maxTextPreviewBytes = parseByteSizeValue(
    envMaxTextPreview ?? fileConfig?.preview?.maxTextSize,
    CONFIG_DEFAULTS.MAX_TEXT_PREVIEW_SIZE,
    { min: 1 },
  );

  const envProxyRaw = normalizeEnvValue(env["DOWNLOAD_PROXY_URL"]);
  const defaultProxyRaw = dataMode === "static" ? "" : CONFIG_DEFAULTS.DOWNLOAD_PROXY_URL;
  const proxyUrls = parseProxyUrls(envProxyRaw ?? defaultProxyRaw);

  const envAllowedFolders = normalizeEnvValue(env["HOMEPAGE_ALLOWED_FOLDERS"]);
  const allowedFolders =
    envAllowedFolders !== undefined
      ? parseStringList(envAllowedFolders)
      : (fileConfig?.homepage?.allowedFolders ?? []);

  const envAllowedFileTypes = normalizeEnvValue(env["HOMEPAGE_ALLOWED_FILETYPES"]);
  const allowedFileTypes = normalizeExtensionList(
    envAllowedFileTypes !== undefined
      ? parseStringList(envAllowedFileTypes)
      : (fileConfig?.homepage?.allowedFileTypes ?? []),
  );

  const envHideFolders = normalizeEnvValue(env["HIDE_DOWNLOAD_FOLDERS"]);
  const hiddenFolders =
    envHideFolders !== undefined
      ? parseStringList(envHideFolders)
      : (fileConfig?.download?.hideFolders ?? []);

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
      repoOwner,
      repoName,
      repoBranch,
    },
    features: {
      homepageFilter: {
        enabled: allowedFolders.length > 0 || allowedFileTypes.length > 0,
        allowedFolders,
        allowedFileTypes,
      },
      hideDownload: {
        enabled: hiddenFolders.length > 0,
        hiddenFolders,
      },
      footer: {
        leftText:
          normalizeEnvValue(env["FOOTER_LEFT_TEXT"]) ??
          normalizeEnvValue(fileConfig?.site?.footerLeftText) ??
          "",
      },
    },
    data: {
      mode: dataMode,
      staticBasePath,
      maxTextPreviewBytes,
    },
    proxy: {
      urls: proxyUrls,
      recoveryTime: CONFIG_DEFAULTS.PROXY_RECOVERY_TIME_MS,
    },
    logging: {
      level: parseLogLevel(env["LOG_LEVEL"]),
    },
  };
};

/**
 * Resolves static snapshot build parameters with precedence:
 * `environment variables > repo-viewer.config.json > built-in defaults`.
 */
export const resolveStaticBuildConfig = ({
  env,
  fileConfig,
}: {
  env: Record<string, string | undefined>;
  fileConfig?: RepoViewerFileConfig | null;
}): ResolvedStaticBuildConfig => {
  const repo = resolveConfiguredRepoSpec(env, fileConfig);
  const source = parseStaticSource(env["STATIC_SOURCE"]);

  const envMaxFileSize = normalizeEnvValue(env["STATIC_MAX_FILE_SIZE"]);
  const maxFileSize = parseByteSizeValue(
    envMaxFileSize ?? fileConfig?.static?.maxFileSize,
    CONFIG_DEFAULTS.STATIC_MAX_FILE_SIZE,
    { min: 0 },
  );

  const envRemoteExtensions = normalizeEnvValue(env["STATIC_REMOTE_EXTENSIONS"]);
  const remoteExtensions = normalizeExtensionList(
    envRemoteExtensions !== undefined
      ? parseStringList(envRemoteExtensions)
      : (fileConfig?.static?.remoteExtensions ?? []),
  );

  const envExclude = normalizeEnvValue(env["STATIC_EXCLUDE_PATTERNS"]);
  const excludePatterns =
    envExclude !== undefined ? parseStringList(envExclude) : (fileConfig?.static?.exclude ?? []);

  const remoteRefStrategy = parseRemoteRefStrategy(
    normalizeEnvValue(env["STATIC_REMOTE_REF_STRATEGY"]) ?? fileConfig?.static?.remoteRefStrategy,
  );

  const staticBasePath = normalizeStaticBasePath(
    normalizeEnvValue(env["STATIC_BASE_PATH"]) ?? fileConfig?.static?.basePath,
  );

  return {
    repo,
    source,
    maxFileSize,
    remoteExtensions,
    excludePatterns,
    remoteRefStrategy,
    staticBasePath,
  };
};
