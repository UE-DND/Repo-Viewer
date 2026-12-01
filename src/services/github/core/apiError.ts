import { ErrorManager } from "@/utils/error";
import type { GitHubError } from "@/types/errors";

/**
 * 统一封装上游 HTTP 错误响应并记录到 ErrorManager。
 */
export function handleApiError(error: Response, endpoint: string, method = "GET"): GitHubError {
  const remainingHeader = error.headers.get("x-ratelimit-remaining");
  const resetHeader = error.headers.get("x-ratelimit-reset");

  const gitHubError = ErrorManager.createGitHubError(
    error.statusText !== "" ? error.statusText : `HTTP ${error.status.toString()} 错误`,
    error.status,
    endpoint,
    method,
    {
      remaining:
        remainingHeader !== null && remainingHeader !== "" ? parseInt(remainingHeader, 10) : 0,
      reset: resetHeader !== null && resetHeader !== "" ? parseInt(resetHeader, 10) : 0,
    },
    {
      url: error.url,
      headers: Object.fromEntries(error.headers.entries()),
    },
  );

  ErrorManager.captureError(gitHubError);

  return gitHubError;
}
