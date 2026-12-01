import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { unzipSync } from "fflate";

import { createAbortError } from "@/utils/network/abort";

import {
  downloadFolderAsZip,
  FolderZipFileError,
  FolderZipLfsPointerError,
  prepareZipOutputSink,
} from "./folderZipPipeline";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const createStreamResponse = (
  chunks: string[],
  options: {
    blobSpy?: ReturnType<typeof vi.fn>;
  } = {},
): Response => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  return {
    ok: true,
    status: 200,
    statusText: "OK",
    body: stream,
    blob: options.blobSpy ?? vi.fn(),
  } as unknown as Response;
};

const concatChunks = (chunks: Uint8Array[]): Uint8Array => {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(totalLength);
  let offset = 0;

  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }

  return output;
};

describe("downloadFolderAsZip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falls back to Blob download and streams file chunks into the zip", async () => {
    const saveAsImpl = vi.fn();
    const blobSpy = vi.fn();
    const fetchImpl = vi.fn(async () => createStreamResponse(["hello ", "world"], { blobSpy }));

    await downloadFolderAsZip({
      files: [{ path: "docs/readme.txt", url: "https://example.com/readme.txt" }],
      signal: new AbortController().signal,
      archiveName: "docs.zip",
      fetchImpl,
      saveAsImpl,
      showSaveFilePickerImpl: null,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(blobSpy).not.toHaveBeenCalled();
    expect(saveAsImpl).toHaveBeenCalledTimes(1);

    const [savedBlob, savedName] = saveAsImpl.mock.calls[0] as [Blob, string];
    expect(savedName).toBe("docs.zip");

    const unzipped = unzipSync(new Uint8Array(await savedBlob.arrayBuffer()));
    expect(decoder.decode(unzipped["docs/readme.txt"])).toBe("hello world");
  });

  it("can prepare the native output sink before downloads start", async () => {
    const writtenChunks: Uint8Array[] = [];
    const saveAsImpl = vi.fn();
    const write = vi.fn(async (chunk: Uint8Array) => {
      writtenChunks.push(chunk);
    });
    const close = vi.fn(async () => {});
    const abort = vi.fn(async () => {});
    const writable = {
      write,
      close,
      abort,
    } as unknown as FileSystemWritableFileStream;
    const createWritable = vi.fn(async () => writable);
    const showSaveFilePickerImpl = vi.fn(async () => ({
      createWritable,
    })) as unknown as (options?: unknown) => Promise<FileSystemFileHandle>;
    const fetchImpl = vi.fn(async () => createStreamResponse(["native sink"]));
    const outputSink = await prepareZipOutputSink({
      archiveName: "native.zip",
      saveAsImpl,
      showSaveFilePickerImpl,
    });

    expect(showSaveFilePickerImpl).toHaveBeenCalledTimes(1);
    expect(createWritable).toHaveBeenCalledTimes(1);

    await downloadFolderAsZip({
      files: [{ path: "docs/native.txt", url: "https://example.com/native.txt" }],
      signal: new AbortController().signal,
      archiveName: "native.zip",
      outputSink,
      fetchImpl,
      saveAsImpl,
      showSaveFilePickerImpl,
    });

    expect(showSaveFilePickerImpl).toHaveBeenCalledTimes(1);
    expect(saveAsImpl).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);

    const unzipped = unzipSync(concatChunks(writtenChunks));
    expect(decoder.decode(unzipped["docs/native.txt"])).toBe("native sink");
  });

  it("does not save an archive if one file returns 404", async () => {
    const saveAsImpl = vi.fn();
    const fetchImpl = vi.fn(async (url: string) =>
      url.endsWith("kept.txt")
        ? createStreamResponse(["kept"])
        : new Response(null, { status: 404 }),
    );

    await expect(
      downloadFolderAsZip({
        files: [
          { path: "kept.txt", url: "https://example.com/kept.txt" },
          { path: "missing.txt", url: "https://example.com/missing.txt" },
        ],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        fetchImpl,
        saveAsImpl,
        showSaveFilePickerImpl: null,
      }),
    ).rejects.toMatchObject({ path: "missing.txt" });

    expect(saveAsImpl).not.toHaveBeenCalled();
  });

  it("aborts the archive on a mid-stream failure and skips subsequent files", async () => {
    const outputSink = {
      write: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    };
    const streamError = new Error("connection dropped");
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: encoder.encode("partial-") })
        .mockRejectedValueOnce(streamError),
      cancel: vi.fn(async () => {}),
      releaseLock: vi.fn(),
    };
    const fetchImpl = vi.fn(async (url: string) =>
      url.endsWith("kept.txt")
        ? createStreamResponse(["kept"])
        : ({ ok: true, body: { getReader: () => reader } } as unknown as Response),
    );

    await expect(
      downloadFolderAsZip({
        files: [
          { path: "docs/kept.txt", url: "https://example.com/kept.txt" },
          { path: "docs/broken.txt", url: "https://example.com/broken.txt" },
          { path: "docs/later.txt", url: "https://example.com/later.txt" },
        ],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        outputSink,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ path: "docs/broken.txt", cause: streamError });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(reader.cancel).toHaveBeenCalledWith(streamError);
    expect(outputSink.write).toHaveBeenCalled();
    expect(outputSink.abort).toHaveBeenCalledWith(expect.any(FolderZipFileError));
    expect(outputSink.close).not.toHaveBeenCalled();
  });

  it("does not close an unfinished native file when abort fails", async () => {
    const close = vi.fn(async () => {});
    const abort = vi.fn(async () => {
      throw new Error("abort unavailable");
    });
    const showSaveFilePickerImpl: () => Promise<FileSystemFileHandle> = async () =>
      ({ createWritable: async () => ({ close, abort }) }) as unknown as FileSystemFileHandle;

    await expect(
      downloadFolderAsZip({
        files: [{ path: "missing.txt", url: "https://example.com/missing.txt" }],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        fetchImpl: async () => new Response(null, { status: 404 }),
        showSaveFilePickerImpl,
      }),
    ).rejects.toMatchObject({ path: "missing.txt" });

    expect(abort).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it("rejects a file that does not match its expected size", async () => {
    const saveAsImpl = vi.fn();

    await expect(
      downloadFolderAsZip({
        files: [{ path: "short.txt", url: "https://example.com/short.txt", size: 5 }],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        fetchImpl: async () => createStreamResponse(["test"]),
        saveAsImpl,
        showSaveFilePickerImpl: null,
      }),
    ).rejects.toMatchObject({ path: "short.txt", cause: expect.any(Error) });
    expect(saveAsImpl).not.toHaveBeenCalled();
  });

  it("rejects an LFS pointer before saving the archive", async () => {
    const saveAsImpl = vi.fn();
    const pointer =
      "version https://git-lfs.github.com/spec/v1\noid sha256:" + "a".repeat(64) + "\nsize 20000\n";

    await expect(
      downloadFolderAsZip({
        files: [
          { path: "pointer.txt", url: "https://example.com/pointer.txt", size: pointer.length },
        ],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        fetchImpl: async () => createStreamResponse([pointer.slice(0, 48), pointer.slice(48)]),
        saveAsImpl,
        showSaveFilePickerImpl: null,
      }),
    ).rejects.toMatchObject({ cause: expect.any(FolderZipLfsPointerError) });
    expect(saveAsImpl).not.toHaveBeenCalled();
  });

  it("checks the exact Git blob hash for mutable static files", async () => {
    const saveAsImpl = vi.fn();
    const signal = new AbortController().signal;
    const files = [
      {
        path: "file.txt",
        url: "https://example.com/file.txt",
        size: 4,
        gitBlobSha: "30d74d258442c7c65512eafab474568dd706c430",
      },
    ];
    const options = {
      files,
      signal,
      archiveName: "folder.zip",
      saveAsImpl,
      showSaveFilePickerImpl: null,
    };
    await downloadFolderAsZip({
      ...options,
      fetchImpl: async () => createStreamResponse(["test"]),
    });
    expect(saveAsImpl).toHaveBeenCalledOnce();
    await expect(
      downloadFolderAsZip({ ...options, fetchImpl: async () => createStreamResponse(["best"]) }),
    ).rejects.toMatchObject({ path: "file.txt" });
    expect(saveAsImpl).toHaveBeenCalledOnce();
  });

  it("aborts if the snapshot changes after all files are streamed", async () => {
    const saveAsImpl = vi.fn();
    const changed = new Error("snapshot changed");

    await expect(
      downloadFolderAsZip({
        files: [{ path: "file.txt", url: "https://example.com/file.txt" }],
        signal: new AbortController().signal,
        archiveName: "folder.zip",
        fetchImpl: async () => createStreamResponse(["test"]),
        saveAsImpl,
        showSaveFilePickerImpl: null,
        beforeSave: () => {
          throw changed;
        },
      }),
    ).rejects.toBe(changed);
    expect(saveAsImpl).not.toHaveBeenCalled();
  });

  it("aborts the active reader and sink when cancellation happens mid-stream", async () => {
    const abortController = new AbortController();
    const cancel = vi.fn(async () => {});
    const releaseLock = vi.fn();
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    const abort = vi.fn(async () => {});
    let resolveSecondReadStart: (() => void) | null = null;
    const secondReadStarted = new Promise<void>((resolve) => {
      resolveSecondReadStart = resolve;
    });
    const reader = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ done: false, value: encoder.encode("chunk-1") })
        .mockImplementationOnce(
          () =>
            new Promise<ReadableStreamReadResult<Uint8Array>>((_, reject) => {
              resolveSecondReadStart?.();
              abortController.signal.addEventListener(
                "abort",
                () => reject(createAbortError("Download aborted")),
                { once: true },
              );
            }),
        ),
      cancel,
      releaseLock,
    };
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      body: {
        getReader: () => reader,
      },
    })) as unknown as typeof fetch;
    const showSaveFilePickerImpl = vi.fn(async () => ({
      createWritable: async () =>
        ({
          write,
          close,
          abort,
        }) as unknown as FileSystemWritableFileStream,
    })) as unknown as (options?: unknown) => Promise<FileSystemFileHandle>;

    const promise = downloadFolderAsZip({
      files: [{ path: "docs/stream.txt", url: "https://example.com/stream.txt" }],
      signal: abortController.signal,
      archiveName: "stream.zip",
      fetchImpl,
      showSaveFilePickerImpl,
    });

    await secondReadStarted;
    abortController.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(releaseLock).toHaveBeenCalledTimes(1);
    expect(abort).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it("treats picker cancellation as an abort without starting any fetches", async () => {
    const fetchImpl = vi.fn();
    const showSaveFilePickerImpl = vi.fn(async () => {
      throw createAbortError("User cancelled");
    }) as unknown as (options?: unknown) => Promise<FileSystemFileHandle>;

    await expect(
      downloadFolderAsZip({
        files: [{ path: "docs/ignored.txt", url: "https://example.com/ignored.txt" }],
        signal: new AbortController().signal,
        archiveName: "ignored.zip",
        fetchImpl: fetchImpl as typeof fetch,
        showSaveFilePickerImpl,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each(["/docs/file.txt", "docs\\nested\\file.txt", "../file.txt"])(
    "rejects unsafe archive paths (%s)",
    async (path) => {
      const saveAsImpl = vi.fn();
      const fetchImpl = vi.fn(async () => createStreamResponse(["file"]));

      await expect(
        downloadFolderAsZip({
          files: [{ path, url: "https://example.com/file.txt" }],
          signal: new AbortController().signal,
          archiveName: "folder.zip",
          fetchImpl,
          saveAsImpl,
          showSaveFilePickerImpl: null,
        }),
      ).rejects.toMatchObject({ path });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(saveAsImpl).not.toHaveBeenCalled();
    },
  );
});
