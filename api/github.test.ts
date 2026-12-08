import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { mockedAxiosGet } = vi.hoisted(() => ({
  mockedAxiosGet: vi.fn(),
}));

vi.mock("axios", () => ({
  default: {
    get: mockedAxiosGet,
  },
}));

interface MockResponseState {
  headers: Record<string, string | number>;
  jsonBody: unknown;
  sentBody: unknown;
  statusCode: number;
}

const originalEnv = { ...process.env };
const baseEnv = Object.fromEntries(
  Object.entries(originalEnv).filter(([key]) => key !== "GITHUB_TOKEN" && key !== "GITHUB_REPO"),
);

const createMockRes = (): {
  res: {
    status: (code: number) => unknown;
    json: (data: unknown) => unknown;
    send: (data: unknown) => unknown;
    setHeader: (name: string, value: string | number) => unknown;
  };
  state: MockResponseState;
} => {
  const state: MockResponseState = {
    headers: {},
    jsonBody: null,
    sentBody: null,
    statusCode: 200,
  };

  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(data: unknown) {
      state.jsonBody = data;
      return res;
    },
    send(data: unknown) {
      state.sentBody = data;
      return res;
    },
    setHeader(name: string, value: string | number) {
      state.headers[name] = value;
      return res;
    },
  };

  return { res, state };
};

const loadHandler = async (): Promise<(req: unknown, res: unknown) => Promise<void>> => {
  vi.resetModules();
  const mod = await import("./github");
  return mod.default as (req: unknown, res: unknown) => Promise<void>;
};

describe("api/github handler security hardening", () => {
  beforeEach(() => {
    mockedAxiosGet.mockReset();
    process.env = {
      ...baseEnv,
      GITHUB_REPO: "test-owner/test-repo@main",
      GITHUB_TOKEN: "",
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects deprecated getFileContent url parameter", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    await handler(
      {
        query: {
          action: "getFileContent",
          url: "https://example.com/test.txt",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(400);
    expect(state.jsonBody).toEqual({
      error: "The url parameter is deprecated. Use path and optional branch instead.",
    });
    expect(mockedAxiosGet).not.toHaveBeenCalled();
  });

  it("rejects getFileContent without path", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    await handler(
      {
        query: {
          action: "getFileContent",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(400);
    expect(state.jsonBody).toEqual({ error: "Missing path parameter" });
    expect(mockedAxiosGet).not.toHaveBeenCalled();
  });

  it("fetches repo files with composed raw URL and auth header", async () => {
    process.env["GITHUB_TOKEN"] = "secret-token";
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    mockedAxiosGet.mockResolvedValueOnce({
      data: new Uint8Array([65, 66, 67]).buffer,
      headers: {
        "content-type": "text/plain; charset=utf-8",
      },
    } as never);

    await handler(
      {
        query: {
          action: "getFileContent",
          path: "docs/readme.md",
          branch: "main",
        },
      },
      res,
    );

    expect(mockedAxiosGet).toHaveBeenCalledTimes(1);
    const [calledUrl, calledConfig] = mockedAxiosGet.mock.calls[0] ?? [];
    expect(calledUrl).toBe(
      "https://raw.githubusercontent.com/test-owner/test-repo/main/docs/readme.md",
    );
    expect(calledConfig?.maxRedirects).toBe(0);
    expect(calledConfig?.headers?.Authorization).toBe("token secret-token");
    expect(state.statusCode).toBe(200);
    expect(Buffer.isBuffer(state.sentBody)).toBe(true);
  });

  it("returns upstream search branch separately from the configured browsing branch", async () => {
    process.env["GITHUB_REPO"] = "test-owner/test-repo@release";
    const handler = await loadHandler();
    const legacy = createMockRes();
    await handler({ query: { action: "getConfig" } }, legacy.res);
    expect(legacy.state.jsonBody).toMatchObject({ data: { repoBranch: "release" } });
    expect(mockedAxiosGet).not.toHaveBeenCalled();

    mockedAxiosGet.mockResolvedValueOnce({ data: { default_branch: "main" } });
    const metadata = createMockRes();
    await handler({ query: { action: "getConfig", includeSearchBranch: "1" } }, metadata.res);
    expect(metadata.state.jsonBody).toMatchObject({
      data: { repoBranch: "release", searchBranch: "main" },
    });
    expect(mockedAxiosGet).toHaveBeenCalledWith(
      "https://api.github.com/repos/test-owner/test-repo",
      expect.objectContaining({ headers: expect.any(Object) }),
    );
  });

  it("serves verified PDFs inline from the requested repository branch", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();
    const pdf = Buffer.from("%PDF-1.7\n");
    mockedAxiosGet.mockResolvedValueOnce({
      data: pdf,
      headers: { "content-type": "application/octet-stream", "content-disposition": "attachment" },
    });
    await handler(
      {
        query: {
          action: "getFileContent",
          branch: "release/v2",
          path: "docs/a b.PDF",
          inline: "pdf",
        },
      },
      res,
    );
    expect(mockedAxiosGet).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/test-owner/test-repo/release/v2/docs/a%20b.PDF",
      expect.objectContaining({ maxRedirects: 0 }),
    );
    expect(state.statusCode).toBe(200);
    expect(state.headers).toMatchObject({
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline",
      "Content-Length": pdf.length,
      "X-Content-Type-Options": "nosniff",
    });
    expect(state.sentBody).toEqual(pdf);
  });

  it("rejects non-PDF content in inline responses", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();
    mockedAxiosGet.mockResolvedValueOnce({ data: Buffer.from("Not a PDF"), headers: {} });
    await handler(
      { query: { action: "getFileContent", path: "docs/mislabeled.pdf", inline: "pdf" } },
      res,
    );
    expect(state.statusCode).toBe(415);
    expect(state.sentBody).toBeNull();
  });

  it("encodes special characters in the getContents directory path", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    mockedAxiosGet.mockResolvedValueOnce({
      data: [{ name: "a.md" }],
      headers: {},
    } as never);

    await handler(
      {
        query: {
          action: "getContents",
          path: "docs 文档",
          branch: "main",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(200);
    expect(mockedAxiosGet).toHaveBeenCalledTimes(1);
    const [calledUrl] = mockedAxiosGet.mock.calls[0] ?? [];
    expect(calledUrl).toBe(
      `https://api.github.com/repos/test-owner/test-repo/contents/docs%20%E6%96%87%E6%A1%A3?ref=main`,
    );
  });

  it("rejects getGitHubAsset non-https url", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    await handler(
      {
        query: {
          action: "getGitHubAsset",
          url: "http://raw.githubusercontent.com/test-owner/test-repo/main/a.md",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(400);
    expect(state.jsonBody).toEqual({ error: "Only https protocol is allowed" });
    expect(mockedAxiosGet).not.toHaveBeenCalled();
  });

  it("rejects getGitHubAsset non-allowlisted host", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    await handler(
      {
        query: {
          action: "getGitHubAsset",
          url: "https://example.com/assets/a.png",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(400);
    expect(state.jsonBody).toEqual({ error: "Host is not allowed" });
    expect(mockedAxiosGet).not.toHaveBeenCalled();
  });

  it("fetches allowlisted GitHub assets without Authorization", async () => {
    process.env["GITHUB_TOKEN"] = "secret-token";
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    mockedAxiosGet.mockResolvedValueOnce({
      data: new Uint8Array([1, 2, 3]).buffer,
      headers: {
        "content-type": "image/png",
      },
    } as never);

    await handler(
      {
        query: {
          action: "getGitHubAsset",
          url: "https://user-images.githubusercontent.com/123/abc.png",
        },
      },
      res,
    );

    expect(mockedAxiosGet).toHaveBeenCalledTimes(1);
    const [, calledConfig] = mockedAxiosGet.mock.calls[0] ?? [];
    expect(calledConfig?.maxRedirects).toBe(0);
    expect(calledConfig?.headers?.Authorization).toBeUndefined();
    expect(state.statusCode).toBe(200);
  });

  it("does not follow getGitHubAsset redirects", async () => {
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    mockedAxiosGet.mockRejectedValueOnce({
      response: {
        status: 302,
      },
      message: "Found",
    });

    await handler(
      {
        query: {
          action: "getGitHubAsset",
          url: "https://raw.githubusercontent.com/test-owner/test-repo/main/file.png",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(302);
    expect(state.jsonBody).toEqual({ error: "Failed to fetch GitHub asset" });
  });

  it("does not get stuck in infinite retry loop when all tokens return 401", async () => {
    process.env["GITHUB_TOKEN"] = "bad-token-1, bad-token-2";
    const handler = await loadHandler();
    const { res, state } = createMockRes();

    mockedAxiosGet.mockImplementation(() =>
      Promise.reject({
        response: { status: 401 },
        message: "Unauthorized",
      }),
    );

    await handler(
      {
        query: {
          action: "getContents",
          path: "",
        },
      },
      res,
    );

    expect(state.statusCode).toBe(401);
    expect(mockedAxiosGet.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("recovers a failed token after the backoff window", async () => {
    process.env["GITHUB_TOKEN"] = "pat-a\npat-b";
    vi.useFakeTimers();
    const handler = await loadHandler();
    const mockOk = {
      data: [{ name: "a.md" }],
      headers: {},
    } as never;

    // 第一次请求：pat-a 返回 403，轮换到 pat-b 后重试成功
    mockedAxiosGet
      .mockRejectedValueOnce({ response: { status: 403 }, message: "Forbidden" })
      .mockResolvedValueOnce(mockOk);
    const { res: res1, state: state1 } = createMockRes();
    await handler({ query: { action: "getContents", path: "" } }, res1);
    expect(state1.statusCode).toBe(200);

    // 第二次请求：pat-b 也返回 403，两个 token 均失败，无法重试
    mockedAxiosGet.mockRejectedValueOnce({ response: { status: 403 }, message: "Forbidden" });
    const { res: res2, state: state2 } = createMockRes();
    await handler({ query: { action: "getContents", path: "" } }, res2);
    expect(state2.statusCode).toBe(403);

    // 超过退避窗口后，pat-a 应恢复并再次参与轮换
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
    mockedAxiosGet
      .mockRejectedValueOnce({ response: { status: 403 }, message: "Forbidden" })
      .mockResolvedValueOnce(mockOk);
    const { res: res3, state: state3 } = createMockRes();
    await handler({ query: { action: "getContents", path: "" } }, res3);

    expect(state3.statusCode).toBe(200);
    vi.useRealTimers();
  });

  it("defaults branch to main when GITHUB_REPO omits @branch and rejects malformed values", async () => {
    process.env["GITHUB_REPO"] = "test-owner/test-repo";
    const handler = await loadHandler();
    const ok = createMockRes();
    await handler({ query: { action: "getConfig" } }, ok.res);
    expect(ok.state.statusCode).toBe(200);
    expect(ok.state.jsonBody).toMatchObject({
      data: { repoOwner: "test-owner", repoName: "test-repo", repoBranch: "main" },
    });

    process.env["GITHUB_REPO"] = "not-valid-repo";
    const settings = createMockRes();
    await handler({ query: { action: "getConfig", includeSearchBranch: "1" } }, settings.res);
    expect(settings.state.statusCode).toBe(200);
    expect(settings.state.jsonBody).toEqual({
      status: "success",
      data: { repoOwner: "", repoName: "", repoBranch: "main" },
    });

    const bad = createMockRes();
    await handler({ query: { action: "getContents", path: "" } }, bad.res);
    expect(bad.state.statusCode).toBe(500);
    expect(bad.state.jsonBody).toMatchObject({ error: "Repository configuration missing" });
    expect(mockedAxiosGet).not.toHaveBeenCalled();
  });
});
