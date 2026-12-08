import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createAbortError } from "@/utils/network/abort";

const { axiosGet } = vi.hoisted(() => ({
  axiosGet: vi.fn(),
}));

vi.mock("axios", () => ({
  default: {
    get: axiosGet,
  },
}));

import { clearBranchTreeCache, getBranchTree } from "./trees";

describe("getBranchTree", () => {
  beforeEach(() => {
    clearBranchTreeCache();
    axiosGet.mockReset();
  });

  it("reuses the cached tree when the branch head SHA is unchanged", async () => {
    axiosGet.mockImplementation((url: string) => {
      if (url.includes("action=getGitRef")) {
        return Promise.resolve({
          data: {
            object: {
              sha: "commit-1",
            },
          },
        });
      }

      if (url.includes("action=getTree")) {
        return Promise.resolve({
          data: {
            tree: [{ path: "src/main.ts", type: "blob", sha: "blob-1" }],
          },
        });
      }

      throw new Error(`Unexpected request: ${url}`);
    });

    const first = await getBranchTree("main");
    const second = await getBranchTree("main");

    expect(second).toBe(first);
    expect(
      axiosGet.mock.calls.filter(([url]) => String(url).includes("action=getTree")),
    ).toHaveLength(1);
    expect(
      axiosGet.mock.calls.filter(([url]) => String(url).includes("action=getGitRef")),
    ).toHaveLength(2);
  });

  it("invalidates the cached tree when the branch head SHA changes", async () => {
    let currentSha = "commit-1";
    let treeVersion = 0;

    axiosGet.mockImplementation((url: string) => {
      if (url.includes("action=getGitRef")) {
        return Promise.resolve({
          data: {
            object: {
              sha: currentSha,
            },
          },
        });
      }

      if (url.includes("action=getTree")) {
        treeVersion += 1;

        return Promise.resolve({
          data: {
            tree: [
              {
                path: `src/file-${treeVersion.toString()}.ts`,
                type: "blob",
                sha: `blob-${treeVersion.toString()}`,
              },
            ],
          },
        });
      }

      throw new Error(`Unexpected request: ${url}`);
    });

    const first = await getBranchTree("main");
    currentSha = "commit-2";
    const second = await getBranchTree("main");

    expect(second).not.toBe(first);
    expect(second).toEqual([{ path: "src/file-2.ts", type: "blob", sha: "blob-2" }]);
    expect(
      axiosGet.mock.calls.filter(([url]) => String(url).includes("action=getTree")),
    ).toHaveLength(2);
  });

  it("propagates an unsignaled tree request failure and allows a retry", async () => {
    const error = new Error("Tree temporarily unavailable");
    const tree = [{ path: "src/main.ts", type: "blob", sha: "blob-1" }];
    const fetchTree = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({ data: { tree } });
    axiosGet.mockImplementation((url: string) =>
      url.includes("action=getGitRef")
        ? Promise.resolve({ data: { object: { sha: "commit-1" } } })
        : fetchTree(),
    );

    await expect(getBranchTree("main")).rejects.toBe(error);
    await expect(getBranchTree("main")).resolves.toEqual(tree);
    expect(fetchTree).toHaveBeenCalledTimes(2);
  });

  it("keeps a request started before cache clearing out of the new cache", async () => {
    const oldTree = [{ path: "src/old.ts", type: "blob", sha: "old" }];
    const newTree = [{ path: "src/new.ts", type: "blob", sha: "new" }];
    const started = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<{ data: { tree: typeof oldTree } }>();
    const fetchTree = vi
      .fn()
      .mockImplementationOnce(() => {
        started.resolve();
        return pending.promise;
      })
      .mockResolvedValueOnce({ data: { tree: newTree } });
    axiosGet.mockImplementation((url: string) =>
      url.includes("action=getGitRef")
        ? Promise.resolve({ data: { object: { sha: "commit-1" } } })
        : fetchTree(),
    );

    const oldRequest = getBranchTree("main");
    await started.promise;
    clearBranchTreeCache();
    pending.resolve({ data: { tree: oldTree } });

    await expect(oldRequest).resolves.toEqual(oldTree);
    await expect(getBranchTree("main")).resolves.toEqual(newTree);
    expect(fetchTree).toHaveBeenCalledTimes(2);
  });

  it("passes abort signals to server tree requests", async () => {
    const controller = new AbortController();
    let resolveStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      resolveStarted = resolve;
    });

    axiosGet.mockImplementation((url: string, config?: { signal?: AbortSignal }) => {
      if (url.includes("action=getGitRef")) {
        return Promise.resolve({
          data: {
            object: {
              sha: "commit-1",
            },
          },
        });
      }

      if (url.includes("action=getTree")) {
        resolveStarted?.();
        return new Promise((_, reject) => {
          config?.signal?.addEventListener(
            "abort",
            () => reject(createAbortError("Request aborted")),
            { once: true },
          );
        });
      }

      throw new Error(`Unexpected request: ${url}`);
    });

    const promise = getBranchTree("main", controller.signal);
    await started;
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(axiosGet).toHaveBeenCalledWith("/api/github?action=getTree&branch=main&recursive=1", {
      signal: controller.signal,
    });
  });

  it("does not cache a malformed response as an empty tree", async () => {
    axiosGet.mockImplementation((url: string) => {
      if (url.includes("action=getGitRef")) {
        return Promise.resolve({
          data: {
            object: {
              sha: "commit-1",
            },
          },
        });
      }

      if (url.includes("action=getTree")) {
        return Promise.resolve({ data: {} });
      }

      throw new Error(`Unexpected request: ${url}`);
    });

    const first = await getBranchTree("main");
    expect(first).toBeNull();

    const second = await getBranchTree("main");

    expect(second).toBeNull();
    expect(
      axiosGet.mock.calls.filter(([url]) => String(url).includes("action=getTree")),
    ).toHaveLength(2);
  });
});
