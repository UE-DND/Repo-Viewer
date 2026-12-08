import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { logger } from "@/utils/logging/logger";
import { GitHubHttpError, handleApiError } from "./apiError";

describe("apiError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a GitHubHttpError instance extending Error so callers never see [object Object]", () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const response = new Response(null, {
      status: 403,
      statusText: "Forbidden",
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "1700000000",
      },
    });

    const result = handleApiError(response, "/repos/o/r/contents", "GET");

    expect(result).toBeInstanceOf(Error);
    expect(result).toBeInstanceOf(GitHubHttpError);
    expect(result.name).toBe("GitHubHttpError");
    expect(result.message).toBe("Forbidden");
    expect(result.statusCode).toBe(403);
    expect(result.endpoint).toBe("/repos/o/r/contents");
    expect(result.method).toBe("GET");
    expect(result.rateLimitRemaining).toBe(0);
    expect(result.rateLimitReset).toBe(1700000000);
    expect(String(result)).toContain("Forbidden");
    expect(String(result)).not.toContain("[object Object]");
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("uses HTTP status fallback message when statusText is empty", () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const response = new Response(null, { status: 500 });

    const result = handleApiError(response, "/repos/o/r");

    expect(result.message).toBe("HTTP 500 错误");
    expect(result.statusCode).toBe(500);
    expect(result.rateLimitRemaining).toBe(0);
    expect(result.rateLimitReset).toBe(0);
  });
});
