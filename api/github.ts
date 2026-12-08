import fs from "node:fs";
import path from "node:path";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import axios, { type AxiosResponse } from "axios";
import {
  CONFIG_DEFAULTS,
  normalizeEnvValue,
  parseLogLevel,
  parseRepoSpec,
  parseTokenList,
} from "../src/shared/repoConfig.js";
import { TokenRotator } from "../src/shared/tokenRotator.js";

const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  brightWhite: "\x1b[97m",
  gray: "\x1b[90m",
};

// 配置常量
const GITHUB_API_BASE = "https://api.github.com";
const PROXY_REQUEST_TIMEOUT_MS = 15000;
const GITHUB_ASSET_ALLOWED_HOSTS = new Set([
  "api.github.com",
  "raw.githubusercontent.com",
  "user-images.githubusercontent.com",
  "objects.githubusercontent.com",
  "avatars.githubusercontent.com",
  "camo.githubusercontent.com",
  "media.githubusercontent.com",
  "github.githubassets.com",
]);

const parseBooleanFlag = (value: string | undefined): boolean =>
  ["1", "true", "yes", "on"].includes(value?.trim().toLowerCase() ?? "");

const configuredLogLevel = parseLogLevel(process.env["LOG_LEVEL"]);

type LogSeverity = "info" | "warn" | "error";

const shouldLog = (level: LogSeverity): boolean => {
  switch (level) {
    case "info":
      return configuredLogLevel === "debug";
    case "warn":
      return configuredLogLevel === "warn" || configuredLogLevel === "debug";
    case "error":
      return configuredLogLevel !== "silent";
  }
};

const getTimestamp = (): string => {
  const now = new Date();
  return now.toLocaleTimeString("zh-CN", { hour12: false });
};

const apiLogger = {
  info: (...args: unknown[]): void => {
    if (shouldLog("info")) {
      // 开发者模式下允许使用 console.log
      // oxlint-disable-next-line no-console
      console.log(
        `${colors.dim}${getTimestamp()}${colors.reset}`,
        `${colors.bright}${colors.cyan}[api]${colors.reset}`,
        ...args,
      );
    }
  },
  warn: (...args: unknown[]): void => {
    if (shouldLog("warn")) {
      console.warn(
        `${colors.dim}${getTimestamp()}${colors.reset}`,
        `${colors.bright}${colors.yellow}[api]${colors.reset}`,
        ...args,
      );
    }
  },
  error: (...args: unknown[]): void => {
    if (shouldLog("error")) {
      console.error(
        `${colors.dim}${getTimestamp()}${colors.reset}`,
        `${colors.bright}${colors.red}[api]${colors.reset}`,
        ...args,
      );
    }
  },
};

const tokenManager = new TokenRotator();
tokenManager.setTokens(parseTokenList(process.env["GITHUB_TOKEN"]));
apiLogger.info(
  `${colors.green}Loaded${colors.reset} ${colors.brightWhite}${String(tokenManager.getTokenCount())}${colors.reset} GitHub token(s)`,
);

const readRepoSpecFromConfigFile = (): string | undefined => {
  // The Vercel tracer uses the literal path to include the optional config file.
  const configPath = path.resolve(process.cwd(), "repo-viewer.config.json");
  let rawText: string;
  try {
    rawText = fs.readFileSync(configPath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(rawText);
  if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
    return normalizeEnvValue((parsed as Record<string, unknown>)["repo"]);
  }
  return undefined;
};

interface RepoEnvConfig {
  repoOwner: string;
  repoName: string;
  repoBranch: string;
}

const getRepoEnvConfig = (): RepoEnvConfig | null => {
  const rawSpec = normalizeEnvValue(process.env["GITHUB_REPO"]) ?? readRepoSpecFromConfigFile();
  const parsed = parseRepoSpec(rawSpec);
  if (parsed === null) {
    return null;
  }
  return {
    repoOwner: parsed.owner,
    repoName: parsed.name,
    repoBranch: parsed.branch ?? CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK,
  };
};

class MissingRepositoryConfigError extends Error {
  constructor() {
    super(
      "Missing or invalid GITHUB_REPO configuration (expected owner/repo or owner/repo@branch)",
    );
  }
}

function requireRepoEnvConfig(): RepoEnvConfig {
  const config = getRepoEnvConfig();
  if (config === null) {
    throw new MissingRepositoryConfigError();
  }
  return config;
}

const encodePathSegments = (input: string): string =>
  input
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

const getSingleQueryParam = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const parseBranchOverride = (value: string | string[] | undefined): string | undefined =>
  normalizeEnvValue(getSingleQueryParam(value));

const parsePositiveInt = (
  value: string | string[] | undefined,
  fallback: number,
  maxValue?: number,
): number => {
  const param = getSingleQueryParam(value);
  if (param === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(param, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback;
  }

  if (maxValue !== undefined) {
    return Math.min(parsed, maxValue);
  }

  return parsed;
};

const parseListParam = (value: string | string[] | undefined): string[] => {
  const raw = getSingleQueryParam(value);
  if (raw === undefined) {
    return [];
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
};

// 构造 GitHub Code Search 查询语句
const buildCodeSearchQuery = (
  repoOwner: string,
  repoName: string,
  keyword: string,
  pathPrefix = "",
  extensions: string[] = [],
): string => {
  const parts = [`repo:${repoOwner}/${repoName}`, keyword];
  const normalizedPrefix = pathPrefix.trim().replace(/^\/+/, "");
  if (normalizedPrefix.length > 0) {
    const prefixWithSlash = normalizedPrefix.endsWith("/")
      ? normalizedPrefix
      : `${normalizedPrefix}/`;
    parts.push(`path:${prefixWithSlash}`);
  }
  for (const extension of extensions) {
    parts.push(`extension:${extension}`);
  }
  return parts.join(" ");
};

// 归一化 Code Search 响应项，仅保留前端需要的字段
const normalizeCodeSearchItems = (items: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(items)) {
    return [];
  }
  const normalized: Record<string, unknown>[] = [];
  for (const item of items) {
    if (item === null || typeof item !== "object") {
      continue;
    }
    const raw = item as Record<string, unknown>;
    const textMatches: { fragment: string }[] = [];
    if (Array.isArray(raw["text_matches"])) {
      for (const match of raw["text_matches"]) {
        if (match === null || typeof match !== "object") {
          continue;
        }
        const fragment = (match as Record<string, unknown>)["fragment"];
        if (typeof fragment === "string" && fragment.length > 0) {
          textMatches.push({ fragment });
        }
      }
    }
    normalized.push({
      name: typeof raw["name"] === "string" ? raw["name"] : "",
      path: typeof raw["path"] === "string" ? raw["path"] : "",
      sha: typeof raw["sha"] === "string" ? raw["sha"] : "",
      htmlUrl: typeof raw["html_url"] === "string" ? raw["html_url"] : "",
      textMatches,
    });
  }
  return normalized;
};

const isAllowedGitHubAssetHost = (hostname: string): boolean =>
  GITHUB_ASSET_ALLOWED_HOSTS.has(hostname.toLowerCase());

const getPublicGitHubHeaders = (accept: string): Record<string, string> => ({
  Accept: accept,
  "User-Agent": "Repo-Viewer",
});

const getResponseHeader = (
  responseHeaders: AxiosResponse<ArrayBuffer>["headers"],
  name: string,
): string | undefined => {
  const value: unknown =
    typeof responseHeaders.get === "function" ? responseHeaders.get(name) : responseHeaders[name];
  return typeof value === "string" ? value : undefined;
};

const copyFileResponseHeaders = (
  res: VercelResponse,
  response: AxiosResponse<ArrayBuffer>,
): void => {
  const upstreamContentType = getResponseHeader(response.headers, "content-type");
  const upstreamContentLength = getResponseHeader(response.headers, "content-length");
  const upstreamDisposition = getResponseHeader(response.headers, "content-disposition");
  const upstreamCacheControl = getResponseHeader(response.headers, "cache-control");

  res.setHeader("Content-Type", upstreamContentType ?? "application/octet-stream");
  if (upstreamContentLength !== undefined) {
    res.setHeader("Content-Length", upstreamContentLength);
  }
  if (upstreamDisposition !== undefined) {
    res.setHeader("Content-Disposition", upstreamDisposition);
  }
  if (upstreamCacheControl !== undefined) {
    res.setHeader("Cache-Control", upstreamCacheControl);
  }
};

// 构建认证头
function getAuthHeaders(): Record<string, string> {
  const token = tokenManager.getCurrentToken();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "Repo-Viewer",
  };

  if (token.length > 0) {
    headers["Authorization"] = `token ${token}`;
  }

  return headers;
}

// Axios 错误响应接口
interface AxiosErrorResponse {
  response?: {
    status: number;
    data?: {
      message?: string;
    };
  };
  message?: string;
}

// 处理API请求失败
async function handleRequestWithRetry<T>(requestFn: () => Promise<T>): Promise<T> {
  try {
    return await requestFn();
  } catch (error) {
    const axiosError = error as AxiosErrorResponse;
    // 检查是否是认证错误或速率限制错误
    const responseStatus = axiosError.response?.status;
    if (responseStatus === 401 || responseStatus === 403) {
      apiLogger.warn("Token authentication failed or rate limit reached, rotating token...");
      const currentToken = tokenManager.getCurrentToken();
      tokenManager.markTokenFailed(currentToken);

      // 获取新令牌并重试
      const newToken = tokenManager.getNextToken();
      if (newToken.length > 0 && newToken !== currentToken) {
        apiLogger.info("Rotated to new token");
        return requestFn(); // 使用新令牌重试
      }
    }

    // 其他错误或没有可用令牌，抛出异常
    throw error;
  }
}

/**
 * GitHub API请求处理函数
 *
 * 统一处理所有GitHub相关的API请求，包括获取内容、搜索、分支列表等。
 * 支持token管理和自动轮换。
 *
 * @param req - Vercel请求对象
 * @param res - Vercel响应对象
 * @returns Promise，处理完成后解析
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const { action, path, url, branch, page, per_page } = req.query;

    const actionParam = getSingleQueryParam(action);

    if (actionParam === undefined || actionParam.length === 0) {
      res.status(400).json({ error: "Missing action parameter" });
      return;
    }

    // 获取配置信息 - 新增API
    if (actionParam === "getConfig") {
      const config = getRepoEnvConfig();
      let searchBranch: string | undefined;
      if (config !== null && getSingleQueryParam(req.query["includeSearchBranch"]) === "1") {
        const { repoOwner, repoName } = config;
        try {
          const endpoint = `${GITHUB_API_BASE}/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`;
          const response = await handleRequestWithRetry(() =>
            axios.get<{ default_branch?: unknown }>(endpoint, {
              headers: getAuthHeaders(),
              timeout: PROXY_REQUEST_TIMEOUT_MS,
            }),
          );
          const defaultBranch = response.data?.default_branch;
          if (typeof defaultBranch === "string" && defaultBranch.trim().length > 0) {
            searchBranch = defaultBranch.trim();
          }
        } catch {
          // The configured browsing branch is still available when repository metadata is not.
        }
      }
      res.status(200).json({
        status: "success",
        data: {
          ...(config ?? {
            repoOwner: "",
            repoName: "",
            repoBranch: CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK,
          }),
          ...(searchBranch !== undefined ? { searchBranch } : {}),
        },
      });
      return;
    }

    if (actionParam === "getBranches") {
      const { repoOwner, repoName, repoBranch } = requireRepoEnvConfig();

      const perPageValue = parsePositiveInt(per_page, 100, 100);
      const pageValue = parsePositiveInt(page, 1);

      const query = new URLSearchParams();
      query.set("per_page", perPageValue.toString());
      query.set("page", pageValue.toString());

      const apiPath = `/repos/${repoOwner}/${repoName}/branches?${query.toString()}`;

      try {
        const response = await handleRequestWithRetry(() =>
          axios.get<unknown>(`${GITHUB_API_BASE}${apiPath}`, {
            headers: getAuthHeaders(),
          }),
        );

        res.status(200).json({
          status: "success",
          data: {
            defaultBranch: repoBranch,
            branches: response.data,
          },
        });
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        apiLogger.error("Failed to fetch branch list:", axiosError.message ?? "Unknown error");

        res.status(axiosError.response?.status ?? 500).json({
          error: "Failed to fetch branch list",
          message: axiosError.message ?? "Unknown error",
        });
        return;
      }
    }

    if (actionParam === "getGitRef") {
      const refParam = getSingleQueryParam(req.query["ref"]);
      if (refParam === undefined || refParam.trim().length === 0) {
        res.status(400).json({ error: "Missing ref parameter" });
        return;
      }

      const { repoOwner, repoName } = requireRepoEnvConfig();

      const encodedRef = encodePathSegments(refParam);

      try {
        const response = await handleRequestWithRetry(() =>
          axios.get(`${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/git/ref/${encodedRef}`, {
            headers: getAuthHeaders(),
          }),
        );

        res.status(200).json(response.data);
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        const status = axiosError.response?.status ?? 500;

        if (status === 404) {
          res.status(404).json({ error: "ref_not_found" });
          return;
        }

        apiLogger.error("Failed to fetch Git ref:", axiosError.message ?? "Unknown error");
        res.status(status).json({
          error: "Failed to fetch Git ref",
          message: axiosError.message ?? "Unknown error",
        });
        return;
      }
    }

    if (actionParam === "getTree") {
      const branchParam = getSingleQueryParam(req.query["branch"]);
      if (branchParam === undefined || branchParam.trim().length === 0) {
        res.status(400).json({ error: "Missing branch parameter" });
        return;
      }

      const recursive = parseBooleanFlag(getSingleQueryParam(req.query["recursive"]));

      const { repoOwner, repoName } = requireRepoEnvConfig();

      const encodedBranch = encodePathSegments(branchParam.trim());
      const queryString = recursive ? "?recursive=1" : "";

      try {
        const response = await handleRequestWithRetry(() =>
          axios.get(
            `${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/git/trees/${encodedBranch}${queryString}`,
            {
              headers: getAuthHeaders(),
            },
          ),
        );

        res.status(200).json(response.data);
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        const status = axiosError.response?.status ?? 500;

        apiLogger.error("Failed to fetch Git tree:", axiosError.message ?? "Unknown error");
        res.status(status).json({
          error: "Failed to fetch Git tree",
          message: axiosError.message ?? "Unknown error",
        });
        return;
      }
    }

    if (actionParam === "searchCode") {
      const keywordParam = getSingleQueryParam(req.query["keyword"]);
      if (keywordParam === undefined || keywordParam.trim().length === 0) {
        res.status(400).json({ error: "Missing keyword parameter" });
        return;
      }

      const { repoOwner, repoName } = requireRepoEnvConfig();

      const pathPrefix = getSingleQueryParam(req.query["pathPrefix"]) ?? "";
      const extensions = parseListParam(req.query["extensions"]);
      const perPage = parsePositiveInt(req.query["limit"], 100, 100);

      const query = buildCodeSearchQuery(
        repoOwner,
        repoName,
        keywordParam.trim(),
        pathPrefix,
        extensions,
      );

      try {
        const response = await handleRequestWithRetry(() =>
          axios.get<unknown>(`${GITHUB_API_BASE}/search/code`, {
            headers: {
              ...getAuthHeaders(),
              Accept: "application/vnd.github.text-match+json",
            },
            params: {
              q: query,
              per_page: perPage,
            },
          }),
        );

        const payload = response.data as {
          total_count?: number;
          incomplete_results?: boolean;
          items?: unknown;
        };
        res.status(200).json({
          status: "success",
          data: {
            totalCount: typeof payload.total_count === "number" ? payload.total_count : 0,
            items: normalizeCodeSearchItems(payload.items),
            ...(payload.incomplete_results === true ? { incompleteResults: true } : {}),
          },
        });
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        const status = axiosError.response?.status ?? 500;

        if (status === 403 || status === 429) {
          apiLogger.warn("Code search rate limited or permission denied");
          res.status(429).json({
            error: "Code search rate limit reached",
            message: "GitHub 搜索限速或权限不足，请稍后重试",
          });
          return;
        }

        apiLogger.error("Failed to search code:", axiosError.message ?? "Unknown error");
        res.status(status).json({
          error: "Failed to search code",
          message: axiosError.message ?? "Unknown error",
        });
        return;
      }
    }

    // 获取仓库内容
    if (actionParam === "getContents") {
      if (typeof path !== "string") {
        res.status(400).json({ error: "Missing path parameter" });
        return;
      }

      const { repoOwner, repoName, repoBranch } = requireRepoEnvConfig();
      const branchOverride = parseBranchOverride(branch);

      const branchToUse = branchOverride ?? repoBranch;
      const encodedBranch = encodeURIComponent(branchToUse);

      // 目录路径需段级编码（与直连路径 getApiUrl 及 getFileContent 保持一致），
      // 否则含空格/中文等特殊字符的目录在代理模式下无法访问
      const encodedPath = encodePathSegments(path);
      const pathSegment = path === "" ? "" : `/${encodedPath}`;
      const apiPath = `/repos/${repoOwner}/${repoName}/contents${pathSegment}?ref=${encodedBranch}`;

      try {
        const response = await handleRequestWithRetry(() =>
          axios.get<unknown>(`${GITHUB_API_BASE}${apiPath}`, {
            headers: getAuthHeaders(),
          }),
        );

        res.status(200).json(response.data);
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        apiLogger.error("GitHub API request failed:", axiosError.message ?? "Unknown error");

        res.status(axiosError.response?.status ?? 500).json({
          error: "Failed to fetch content",
          message: axiosError.message ?? "Unknown error",
        });
        return;
      }
    }

    // 获取文件内容
    if (actionParam === "getFileContent") {
      if (getSingleQueryParam(url) !== undefined) {
        res.status(400).json({
          error: "The url parameter is deprecated. Use path and optional branch instead.",
        });
        return;
      }

      const pathParam = getSingleQueryParam(path);
      if (pathParam === undefined || pathParam.trim().length === 0) {
        res.status(400).json({ error: "Missing path parameter" });
        return;
      }

      const { repoOwner, repoName, repoBranch } = requireRepoEnvConfig();

      const branchToUse = parseBranchOverride(branch) ?? repoBranch;
      const normalizedPath = pathParam.trim().replace(/^\/+/u, "");
      if (normalizedPath.length === 0) {
        res.status(400).json({ error: "Missing path parameter" });
        return;
      }
      if (
        [normalizedPath, branchToUse].some((value) =>
          value.split("/").some((segment) => segment === "." || segment === ".."),
        )
      ) {
        res.status(400).json({ error: "Invalid repository file path or branch" });
        return;
      }
      const inlinePdf = getSingleQueryParam(req.query["inline"]) === "pdf";
      if (inlinePdf && !/\.pdf$/iu.test(normalizedPath)) {
        res.status(400).json({ error: "PDF preview requires a .pdf path" });
        return;
      }

      const encodedBranch = encodePathSegments(branchToUse);
      const encodedPath = encodePathSegments(normalizedPath);
      const rawUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/${encodedBranch}/${encodedPath}`;

      try {
        const headers = {
          ...getAuthHeaders(),
          Accept: "application/vnd.github.v3.raw",
        };

        const response = await handleRequestWithRetry<AxiosResponse<ArrayBuffer>>(() =>
          axios.get<ArrayBuffer>(rawUrl, {
            headers,
            responseType: "arraybuffer",
            timeout: PROXY_REQUEST_TIMEOUT_MS,
            maxRedirects: 0,
          }),
        );

        const buffer = Buffer.from(response.data);
        if (inlinePdf) {
          if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
            res.status(415).json({ error: "File does not have a PDF header" });
            return;
          }
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", "inline");
          res.setHeader("Content-Length", buffer.length);
          res.setHeader("Cache-Control", "private, no-store");
          res.setHeader("X-Content-Type-Options", "nosniff");
        } else {
          copyFileResponseHeaders(res, response);
        }
        res.status(200).send(buffer);
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        apiLogger.error(
          "Failed to fetch file content:",
          `${branchToUse}/${normalizedPath}`,
          axiosError.message ?? "Unknown error",
        );
        res.status(axiosError.response?.status ?? 500).json({
          error: "Failed to fetch file content",
        });
        return;
      }
    }

    // 获取 GitHub 静态资源（禁止带认证头）
    if (actionParam === "getGitHubAsset") {
      const urlParam = getSingleQueryParam(url);
      if (urlParam === undefined || urlParam.trim().length === 0) {
        res.status(400).json({ error: "Missing url parameter" });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(urlParam);
      } catch {
        res.status(400).json({ error: "Invalid url parameter" });
        return;
      }

      if (parsedUrl.protocol !== "https:") {
        res.status(400).json({ error: "Only https protocol is allowed" });
        return;
      }

      if (!isAllowedGitHubAssetHost(parsedUrl.hostname)) {
        res.status(400).json({ error: "Host is not allowed" });
        return;
      }

      try {
        const response = await axios.get<ArrayBuffer>(parsedUrl.toString(), {
          headers: getPublicGitHubHeaders("application/vnd.github.v3.raw"),
          responseType: "arraybuffer",
          timeout: PROXY_REQUEST_TIMEOUT_MS,
          maxRedirects: 0,
        });

        copyFileResponseHeaders(res, response);
        res.status(200).send(Buffer.from(response.data));
        return;
      } catch (error) {
        const axiosError = error as AxiosErrorResponse;
        const status = axiosError.response?.status ?? 500;
        apiLogger.error(
          "Failed to fetch GitHub asset:",
          parsedUrl.toString(),
          axiosError.message ?? "Unknown error",
        );
        res.status(status).json({
          error: "Failed to fetch GitHub asset",
        });
        return;
      }
    }

    // 未知操作
    res.status(400).json({ error: "Unsupported operation" });
  } catch (error) {
    if (error instanceof MissingRepositoryConfigError) {
      res.status(500).json({
        error: "Repository configuration missing",
        message: error.message,
      });
      return;
    }

    const axiosError = error as AxiosErrorResponse;
    apiLogger.error("API request processing error:", error);
    let message = "An error occurred while processing the request";

    const response = axiosError.response;
    if (response !== undefined) {
      const status = response.status;
      const statusStr = String(status);
      message = `GitHub API error (${statusStr}): ${response.data?.message ?? "Unknown error"}`;
    } else {
      const errorMsg = axiosError.message;
      if (errorMsg !== undefined && errorMsg.length > 0) {
        message = errorMsg;
      }
    }

    res.status(500).json({ error: message });
  }
}
