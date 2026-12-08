import { logger } from "@/utils/logging/logger";

export class GitHubHttpError extends Error {
  public readonly statusCode: number;
  public readonly endpoint: string;
  public readonly method: string;
  public readonly rateLimitRemaining?: number;
  public readonly rateLimitReset?: number;

  constructor(
    message: string,
    statusCode: number,
    endpoint: string,
    method: string,
    rateLimitInfo?: { remaining: number; reset: number },
  ) {
    super(message);
    this.name = "GitHubHttpError";
    this.statusCode = statusCode;
    this.endpoint = endpoint;
    this.method = method;
    if (rateLimitInfo !== undefined) {
      this.rateLimitRemaining = rateLimitInfo.remaining;
      this.rateLimitReset = rateLimitInfo.reset;
    }
  }
}

/**
 * 统一封装上游 HTTP 错误响应并记录日志。
 */
export function handleApiError(error: Response, endpoint: string, method = "GET"): GitHubHttpError {
  const remainingHeader = error.headers.get("x-ratelimit-remaining");
  const resetHeader = error.headers.get("x-ratelimit-reset");
  const message =
    error.statusText !== "" ? error.statusText : `HTTP ${error.status.toString()} 错误`;

  const gitHubError = new GitHubHttpError(message, error.status, endpoint, method, {
    remaining:
      remainingHeader !== null && remainingHeader !== "" ? Number.parseInt(remainingHeader, 10) : 0,
    reset: resetHeader !== null && resetHeader !== "" ? Number.parseInt(resetHeader, 10) : 0,
  });

  if (error.status >= 400) {
    logger.error(`[api] HTTP ${error.status.toString()} ${method} ${endpoint}: ${message}`, {
      url: error.url,
      rateLimitRemaining: gitHubError.rateLimitRemaining,
      rateLimitReset: gitHubError.rateLimitReset,
    });
  } else {
    logger.warn(`[api] HTTP ${error.status.toString()} ${method} ${endpoint}: ${message}`);
  }

  return gitHubError;
}
