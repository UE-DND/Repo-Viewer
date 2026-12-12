import fs from "node:fs";
import path from "node:path";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import axios, { type AxiosRequestConfig, type AxiosResponse } from "axios";
import {
  CONFIG_DEFAULTS,
  normalizeEnvValue,
  parseLogLevel,
  parseRepoSpec,
  parseStringList,
  parseTokenList,
} from "../src/shared/repoConfig.js";
import { TokenRotator } from "../src/shared/tokenRotator.js";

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

const configuredLogLevel = parseLogLevel(process.env["LOG_LEVEL"]);
const LOG_RANK = { silent: 0, error: 1, warn: 2, debug: 3 } as const;

const LOG_META = {
  info: { rank: 3, color: "\x1b[36m" },
  warn: { rank: 2, color: "\x1b[33m" },
  error: { rank: 1, color: "\x1b[31m" },
} as const;

function apiLog(level: keyof typeof LOG_META, ...args: unknown[]): void {
  const { rank, color } = LOG_META[level];
  if (LOG_RANK[configuredLogLevel] < rank) {
    return;
  }
  const ts = `\x1b[2m${new Date().toLocaleTimeString("zh-CN", { hour12: false })}\x1b[0m`;
  const tag = `\x1b[1m${color}[api]\x1b[0m`;
  // oxlint-disable-next-line no-console
  console[level === "info" ? "log" : level](ts, tag, ...args);
}

const tokenManager = new TokenRotator();
tokenManager.setTokens(parseTokenList(process.env["GITHUB_TOKEN"]));
apiLog("info", `Loaded ${tokenManager.getTokenCount()} GitHub token(s)`);

interface RepoEnvConfig {
  repoOwner: string;
  repoName: string;
  repoBranch: string;
}

class MissingRepositoryConfigError extends Error {
  constructor() {
    super(
      "Missing or invalid GITHUB_REPO configuration (expected owner/repo or owner/repo@branch)",
    );
  }
}

function readRepoSpecFromConfigFile(): string | undefined {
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
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? normalizeEnvValue((parsed as Record<string, unknown>)["repo"])
    : undefined;
}

function getRepoEnvConfig(): RepoEnvConfig | null {
  const parsed = parseRepoSpec(
    normalizeEnvValue(process.env["GITHUB_REPO"]) ?? readRepoSpecFromConfigFile(),
  );
  return parsed === null
    ? null
    : {
        repoOwner: parsed.owner,
        repoName: parsed.name,
        repoBranch: parsed.branch ?? CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK,
      };
}

function requireRepoEnvConfig(): RepoEnvConfig {
  const config = getRepoEnvConfig();
  if (config === null) {
    throw new MissingRepositoryConfigError();
  }
  return config;
}

const encodePathSegments = (input: string): string =>
  input.split("/").map(encodeURIComponent).join("/");

const getSingleQueryParam = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const parsePositiveInt = (
  value: string | string[] | undefined,
  fallback: number,
  maxValue?: number,
): number => {
  const parsed = Number.parseInt(getSingleQueryParam(value) ?? "", 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback;
  }
  return maxValue !== undefined ? Math.min(parsed, maxValue) : parsed;
};

function buildCodeSearchQuery(
  repoOwner: string,
  repoName: string,
  keyword: string,
  pathPrefix = "",
  extensions: string[] = [],
): string {
  const parts = [`repo:${repoOwner}/${repoName}`, keyword];
  const prefix = pathPrefix.trim().replace(/^\/+/, "");
  if (prefix.length > 0) {
    parts.push(`path:${prefix.endsWith("/") ? prefix : `${prefix}/`}`);
  }
  for (const ext of extensions) {
    parts.push(`extension:${ext}`);
  }
  return parts.join(" ");
}

function normalizeCodeSearchItems(items: unknown): Record<string, unknown>[] {
  if (!Array.isArray(items)) {
    return [];
  }
  const out: Record<string, unknown>[] = [];
  for (const item of items) {
    if (item === null || typeof item !== "object") {
      continue;
    }
    const raw = item as Record<string, unknown>;
    const textMatches = Array.isArray(raw["text_matches"])
      ? raw["text_matches"]
          .map((m) =>
            m !== null && typeof m === "object"
              ? (m as Record<string, unknown>)["fragment"]
              : undefined,
          )
          .filter((f): f is string => typeof f === "string" && f.length > 0)
          .map((fragment) => ({ fragment }))
      : [];
    out.push({
      name: typeof raw["name"] === "string" ? raw["name"] : "",
      path: typeof raw["path"] === "string" ? raw["path"] : "",
      sha: typeof raw["sha"] === "string" ? raw["sha"] : "",
      htmlUrl: typeof raw["html_url"] === "string" ? raw["html_url"] : "",
      textMatches,
    });
  }
  return out;
}

function copyFileResponseHeaders(res: VercelResponse, response: AxiosResponse<ArrayBuffer>): void {
  const read = (name: string): string | undefined => {
    const v: unknown =
      typeof response.headers.get === "function"
        ? response.headers.get(name)
        : response.headers[name];
    return typeof v === "string" ? v : undefined;
  };
  res.setHeader("Content-Type", read("content-type") ?? "application/octet-stream");
  for (const [header, outName] of [
    ["content-length", "Content-Length"],
    ["content-disposition", "Content-Disposition"],
    ["cache-control", "Cache-Control"],
  ] as const) {
    const val = read(header);
    if (val !== undefined) {
      res.setHeader(outName, val);
    }
  }
}

function getAuthHeaders(accept = "application/vnd.github.v3+json"): Record<string, string> {
  const token = tokenManager.getCurrentToken();
  return {
    Accept: accept,
    "User-Agent": "Repo-Viewer",
    ...(token.length > 0 ? { Authorization: `token ${token}` } : {}),
  };
}

interface AxiosErrorResponse {
  response?: { status: number; data?: { message?: string } };
  message?: string;
}

async function githubGet<T>(
  requestUrl: string,
  config?: Omit<AxiosRequestConfig, "headers"> & { accept?: string },
): Promise<AxiosResponse<T>> {
  const { accept, ...axiosConfig } = config ?? {};
  const run = () => axios.get<T>(requestUrl, { ...axiosConfig, headers: getAuthHeaders(accept) });
  try {
    return await run();
  } catch (error) {
    const status = (error as AxiosErrorResponse).response?.status;
    if (status === 401 || status === 403) {
      apiLog("warn", "Token authentication failed or rate limit reached, rotating token...");
      const current = tokenManager.getCurrentToken();
      tokenManager.markTokenFailed(current);
      const next = tokenManager.getNextToken();
      if (next.length > 0 && next !== current) {
        apiLog("info", "Rotated to new token");
        return run();
      }
    }
    throw error;
  }
}

function handleUpstreamError(
  res: VercelResponse,
  error: unknown,
  errorLabel: string,
  logLabel = errorLabel,
  includeMessage = true,
): void {
  const axiosError = error as AxiosErrorResponse;
  const message = axiosError.message ?? "Unknown error";
  apiLog("error", `${logLabel}:`, message);
  res
    .status(axiosError.response?.status ?? 500)
    .json(includeMessage ? { error: errorLabel, message } : { error: errorLabel });
}

const sendError = (res: VercelResponse, status: number, error: string): void => {
  res.status(status).json({ error });
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const { action, path: rawPath, url, branch, page, per_page } = req.query;
    const actionParam = getSingleQueryParam(action);
    if (actionParam === undefined || actionParam.length === 0) {
      return sendError(res, 400, "Missing action parameter");
    }

    if (actionParam === "getConfig") {
      const config = getRepoEnvConfig();
      let searchBranch: string | undefined;
      if (config !== null && getSingleQueryParam(req.query["includeSearchBranch"]) === "1") {
        try {
          const endpoint = `${GITHUB_API_BASE}/repos/${encodeURIComponent(config.repoOwner)}/${encodeURIComponent(config.repoName)}`;
          const { data } = await githubGet<{ default_branch?: unknown }>(endpoint, {
            timeout: PROXY_REQUEST_TIMEOUT_MS,
          });
          if (typeof data?.default_branch === "string" && data.default_branch.trim().length > 0) {
            searchBranch = data.default_branch.trim();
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
      const query = new URLSearchParams({
        per_page: String(parsePositiveInt(per_page, 100, 100)),
        page: String(parsePositiveInt(page, 1)),
      });
      try {
        const { data } = await githubGet<unknown>(
          `${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/branches?${query.toString()}`,
        );
        res
          .status(200)
          .json({ status: "success", data: { defaultBranch: repoBranch, branches: data } });
      } catch (error) {
        handleUpstreamError(res, error, "Failed to fetch branch list");
      }
      return;
    }

    if (actionParam === "getGitRef") {
      const refParam = getSingleQueryParam(req.query["ref"])?.trim() ?? "";
      if (refParam.length === 0) {
        return sendError(res, 400, "Missing ref parameter");
      }
      const { repoOwner, repoName } = requireRepoEnvConfig();
      try {
        const { data } = await githubGet(
          `${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/git/ref/${encodePathSegments(refParam)}`,
        );
        res.status(200).json(data);
      } catch (error) {
        if ((error as AxiosErrorResponse).response?.status === 404) {
          return sendError(res, 404, "ref_not_found");
        }
        handleUpstreamError(res, error, "Failed to fetch Git ref");
      }
      return;
    }

    if (actionParam === "getTree") {
      const branchParam = getSingleQueryParam(req.query["branch"])?.trim() ?? "";
      if (branchParam.length === 0) {
        return sendError(res, 400, "Missing branch parameter");
      }
      const recursive = ["1", "true", "yes", "on"].includes(
        getSingleQueryParam(req.query["recursive"])?.trim().toLowerCase() ?? "",
      );
      const { repoOwner, repoName } = requireRepoEnvConfig();
      try {
        const { data } = await githubGet(
          `${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/git/trees/${encodePathSegments(branchParam)}${recursive ? "?recursive=1" : ""}`,
        );
        res.status(200).json(data);
      } catch (error) {
        handleUpstreamError(res, error, "Failed to fetch Git tree");
      }
      return;
    }

    if (actionParam === "searchCode") {
      const keywordParam = getSingleQueryParam(req.query["keyword"])?.trim() ?? "";
      if (keywordParam.length === 0) {
        return sendError(res, 400, "Missing keyword parameter");
      }
      const { repoOwner, repoName } = requireRepoEnvConfig();
      const query = buildCodeSearchQuery(
        repoOwner,
        repoName,
        keywordParam,
        getSingleQueryParam(req.query["pathPrefix"]) ?? "",
        parseStringList(getSingleQueryParam(req.query["extensions"])),
      );
      try {
        const { data: payload } = await githubGet<{
          total_count?: number;
          incomplete_results?: boolean;
          items?: unknown;
        }>(`${GITHUB_API_BASE}/search/code`, {
          accept: "application/vnd.github.text-match+json",
          params: { q: query, per_page: parsePositiveInt(req.query["limit"], 100, 100) },
        });
        res.status(200).json({
          status: "success",
          data: {
            totalCount: typeof payload.total_count === "number" ? payload.total_count : 0,
            items: normalizeCodeSearchItems(payload.items),
            ...(payload.incomplete_results === true ? { incompleteResults: true } : {}),
          },
        });
      } catch (error) {
        const status = (error as AxiosErrorResponse).response?.status ?? 500;
        if (status === 403 || status === 429) {
          apiLog("warn", "Code search rate limited or permission denied");
          res.status(429).json({
            error: "Code search rate limit reached",
            message: "GitHub 搜索限速或权限不足，请稍后重试",
          });
          return;
        }
        handleUpstreamError(res, error, "Failed to search code");
      }
      return;
    }

    if (actionParam === "getContents") {
      if (typeof rawPath !== "string") {
        return sendError(res, 400, "Missing path parameter");
      }
      const { repoOwner, repoName, repoBranch } = requireRepoEnvConfig();
      const branchToUse = normalizeEnvValue(getSingleQueryParam(branch)) ?? repoBranch;
      const pathSegment = rawPath === "" ? "" : `/${encodePathSegments(rawPath)}`;
      try {
        const { data } = await githubGet<unknown>(
          `${GITHUB_API_BASE}/repos/${repoOwner}/${repoName}/contents${pathSegment}?ref=${encodeURIComponent(branchToUse)}`,
        );
        res.status(200).json(data);
      } catch (error) {
        handleUpstreamError(res, error, "Failed to fetch content", "GitHub API request failed");
      }
      return;
    }

    if (actionParam === "getFileContent") {
      if (getSingleQueryParam(url) !== undefined) {
        return sendError(
          res,
          400,
          "The url parameter is deprecated. Use path and optional branch instead.",
        );
      }
      const normalizedPath = getSingleQueryParam(rawPath)?.trim().replace(/^\/+/u, "") ?? "";
      if (normalizedPath.length === 0) {
        return sendError(res, 400, "Missing path parameter");
      }
      const { repoOwner, repoName, repoBranch } = requireRepoEnvConfig();
      const branchToUse = normalizeEnvValue(getSingleQueryParam(branch)) ?? repoBranch;
      if (
        [normalizedPath, branchToUse].some((v) => v.split("/").some((s) => s === "." || s === ".."))
      ) {
        return sendError(res, 400, "Invalid repository file path or branch");
      }
      const inlinePdf = getSingleQueryParam(req.query["inline"]) === "pdf";
      if (inlinePdf && !/\.pdf$/iu.test(normalizedPath)) {
        return sendError(res, 400, "PDF preview requires a .pdf path");
      }

      const rawUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/${encodePathSegments(branchToUse)}/${encodePathSegments(normalizedPath)}`;
      try {
        const response = await githubGet<ArrayBuffer>(rawUrl, {
          accept: "application/vnd.github.v3.raw",
          responseType: "arraybuffer",
          timeout: PROXY_REQUEST_TIMEOUT_MS,
          maxRedirects: 0,
        });
        const buffer = Buffer.from(response.data);
        if (inlinePdf) {
          if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
            return sendError(res, 415, "File does not have a PDF header");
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
      } catch (error) {
        handleUpstreamError(
          res,
          error,
          "Failed to fetch file content",
          `Failed to fetch file content: ${branchToUse}/${normalizedPath}`,
          false,
        );
      }
      return;
    }

    if (actionParam === "getGitHubAsset") {
      const urlParam = getSingleQueryParam(url)?.trim() ?? "";
      if (urlParam.length === 0) {
        return sendError(res, 400, "Missing url parameter");
      }
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(urlParam);
      } catch {
        return sendError(res, 400, "Invalid url parameter");
      }
      if (parsedUrl.protocol !== "https:") {
        return sendError(res, 400, "Only https protocol is allowed");
      }
      if (!GITHUB_ASSET_ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
        return sendError(res, 400, "Host is not allowed");
      }
      try {
        const response = await axios.get<ArrayBuffer>(parsedUrl.toString(), {
          headers: { Accept: "application/vnd.github.v3.raw", "User-Agent": "Repo-Viewer" },
          responseType: "arraybuffer",
          timeout: PROXY_REQUEST_TIMEOUT_MS,
          maxRedirects: 0,
        });
        copyFileResponseHeaders(res, response);
        res.status(200).send(Buffer.from(response.data));
      } catch (error) {
        handleUpstreamError(
          res,
          error,
          "Failed to fetch GitHub asset",
          `Failed to fetch GitHub asset: ${parsedUrl.toString()}`,
          false,
        );
      }
      return;
    }

    res.status(400).json({ error: "Unsupported operation" });
  } catch (error) {
    if (error instanceof MissingRepositoryConfigError) {
      res.status(500).json({ error: "Repository configuration missing", message: error.message });
      return;
    }
    const axiosError = error as AxiosErrorResponse;
    apiLog("error", "API request processing error:", error);
    const message =
      axiosError.response !== undefined
        ? `GitHub API error (${axiosError.response.status}): ${axiosError.response.data?.message ?? "Unknown error"}`
        : axiosError.message && axiosError.message.length > 0
          ? axiosError.message
          : "An error occurred while processing the request";
    res.status(500).json({ error: message });
  }
}
