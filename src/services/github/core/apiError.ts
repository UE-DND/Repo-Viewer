import { logger } from "@/utils/logging/logger";

export class GitHubHttpError extends Error {
  public readonly rateLimitRemaining?: number;
  public readonly rateLimitReset?: number;

  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly endpoint: string,
    public readonly method: string,
    rateLimitInfo?: { remaining: number; reset: number },
  ) {
    super(message);
    this.name = "GitHubHttpError";
    if (rateLimitInfo !== undefined) {
      this.rateLimitRemaining = rateLimitInfo.remaining;
      this.rateLimitReset = rateLimitInfo.reset;
    }
  }
}

export function handleApiError(error: Response, endpoint: string, method = "GET"): GitHubHttpError {
  const parseHeader = (name: string): number => {
    const raw = error.headers.get(name);
    return raw !== null && raw !== "" ? Number.parseInt(raw, 10) : 0;
  };
  const message = error.statusText !== "" ? error.statusText : `HTTP ${error.status} 错误`;
  const err = new GitHubHttpError(message, error.status, endpoint, method, {
    remaining: parseHeader("x-ratelimit-remaining"),
    reset: parseHeader("x-ratelimit-reset"),
  });

  if (error.status >= 400) {
    logger.error(`[api] HTTP ${error.status} ${method} ${endpoint}: ${message}`, {
      url: error.url,
      rateLimitRemaining: err.rateLimitRemaining,
      rateLimitReset: err.rateLimitReset,
    });
  } else {
    logger.warn(`[api] HTTP ${error.status} ${method} ${endpoint}: ${message}`);
  }
  return err;
}
