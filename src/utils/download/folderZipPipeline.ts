import { saveAs } from "file-saver";
import { Zip, ZipDeflate, type DeflateOptions } from "fflate";

import { LFS_MAX_POINTER_BYTES, parseGitLfsPointer } from "@/shared/staticSnapshot";
import { createAbortError, isAbortError } from "@/utils/network/abort";

const ZIP_MIME_TYPE = "application/zip";
type ZipCompressionLevel = NonNullable<DeflateOptions["level"]>;
const DEFAULT_COMPRESSION_LEVEL: ZipCompressionLevel = 6;
const ZIP_MAX_ENTRIES = 65_535;
const ZIP_MAX_BYTES = 0xffff_ffff;

const toArrayBufferView = (chunk: Uint8Array): Uint8Array<ArrayBuffer> =>
  chunk.buffer instanceof ArrayBuffer ? (chunk as Uint8Array<ArrayBuffer>) : new Uint8Array(chunk);

interface SaveAsLike {
  (data: Blob, filename: string): void;
}

interface SaveFilePickerOptionsLike {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

type ShowSaveFilePickerLike = (
  options?: SaveFilePickerOptionsLike,
) => Promise<FileSystemFileHandle>;

export interface FolderDownloadEntry {
  path: string;
  url: string;
  size?: number;
  gitBlobSha?: string;
}

export interface ZipOutputSink {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

type FetchFile = (
  url: string,
  options: { signal: AbortSignal },
  file: FolderDownloadEntry,
) => Promise<Response>;

export interface DownloadFolderAsZipOptions {
  files: FolderDownloadEntry[];
  signal: AbortSignal;
  archiveName: string;
  outputSink?: ZipOutputSink;
  compressionLevel?: ZipCompressionLevel;
  onFileComplete?: (processedCount: number, totalFiles: number) => void;
  beforeSave?: () => void | Promise<void>;
  fetchImpl?: FetchFile;
  saveAsImpl?: SaveAsLike;
  showSaveFilePickerImpl?: ShowSaveFilePickerLike | null;
}

export class FolderZipFileError extends Error {
  constructor(
    readonly path: string,
    cause: unknown,
  ) {
    super(`Unable to archive ${path}`, { cause });
  }
}

export class FolderZipLfsPointerError extends Error {}

export class FolderZipSizeLimitError extends Error {}

class BlobZipOutputSink implements ZipOutputSink {
  private readonly chunks: Uint8Array<ArrayBuffer>[] = [];
  private closed = false;
  private aborted = false;

  constructor(
    private readonly archiveName: string,
    private readonly saveAsImpl: SaveAsLike,
  ) {}

  async write(chunk: Uint8Array): Promise<void> {
    if (this.closed || this.aborted) {
      return;
    }

    this.chunks.push(toArrayBufferView(chunk));
  }

  async close(): Promise<void> {
    if (this.closed || this.aborted) {
      return;
    }

    this.saveAsImpl(new Blob(this.chunks, { type: ZIP_MIME_TYPE }), this.archiveName);
    this.closed = true;
    this.chunks.length = 0;
  }

  async abort(): Promise<void> {
    this.aborted = true;
    this.chunks.length = 0;
  }
}

class NativeFileZipOutputSink implements ZipOutputSink {
  private closed = false;
  private aborted = false;

  constructor(private readonly writable: FileSystemWritableFileStream) {}

  async write(chunk: Uint8Array): Promise<void> {
    if (this.closed || this.aborted) {
      return;
    }

    await this.writable.write(toArrayBufferView(chunk));
  }

  async close(): Promise<void> {
    if (this.closed || this.aborted) {
      return;
    }

    await this.writable.close();
    this.closed = true;
  }

  async abort(reason?: unknown): Promise<void> {
    if (this.closed || this.aborted) {
      return;
    }

    this.aborted = true;

    await this.writable.abort(reason);
  }
}

class ZipChunkWriter {
  private pending: Promise<void> = Promise.resolve();
  private writtenBytes = 0;

  constructor(
    private readonly sink: ZipOutputSink,
    private readonly signal: AbortSignal,
  ) {}

  enqueue(chunk: Uint8Array): Promise<void> {
    this.pending = this.pending.then(async () => {
      throwIfAborted(this.signal);
      this.writtenBytes += chunk.byteLength;
      if (this.writtenBytes >= ZIP_MAX_BYTES) {
        throw new FolderZipSizeLimitError("ZIP size limit exceeded (ZIP64 is unsupported)");
      }
      await this.sink.write(chunk);
    });

    return this.pending;
  }

  async flush(): Promise<void> {
    await this.pending;
  }
}

const throwIfAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw createAbortError("Download aborted");
  }
};

const toError = (error: unknown): Error => {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
};

const getDefaultFetch = (): typeof fetch => {
  if (typeof globalThis.fetch !== "function") {
    throw new Error("Fetch API is unavailable");
  }

  return globalThis.fetch.bind(globalThis);
};

const getDefaultShowSaveFilePicker = (): ShowSaveFilePickerLike | null => {
  const picker = (
    globalThis as typeof globalThis & {
      showSaveFilePicker?: ShowSaveFilePickerLike;
    }
  ).showSaveFilePicker;

  return typeof picker === "function" ? picker.bind(globalThis) : null;
};

const createZipOutputSink = async (
  archiveName: string,
  saveAsImpl: SaveAsLike,
  showSaveFilePickerImpl: ShowSaveFilePickerLike | null,
): Promise<ZipOutputSink> => {
  if (showSaveFilePickerImpl === null) {
    return new BlobZipOutputSink(archiveName, saveAsImpl);
  }

  try {
    const fileHandle = await showSaveFilePickerImpl({
      suggestedName: archiveName,
      types: [
        {
          description: "ZIP archive",
          accept: {
            [ZIP_MIME_TYPE]: [".zip"],
          },
        },
      ],
    });

    const writable = await fileHandle.createWritable();
    return new NativeFileZipOutputSink(writable);
  } catch (error) {
    if (isAbortError(error)) {
      throw createAbortError("Download aborted");
    }

    throw error;
  }
};

export const prepareZipOutputSink = async ({
  archiveName,
  saveAsImpl = saveAs,
  showSaveFilePickerImpl = getDefaultShowSaveFilePicker(),
}: Pick<
  DownloadFolderAsZipOptions,
  "archiveName" | "saveAsImpl" | "showSaveFilePickerImpl"
>): Promise<ZipOutputSink> => createZipOutputSink(archiveName, saveAsImpl, showSaveFilePickerImpl);

const appendFileToZip = async (
  zip: Zip,
  writer: ZipChunkWriter,
  file: FolderDownloadEntry,
  fetchImpl: FetchFile,
  signal: AbortSignal,
  compressionLevel: ZipCompressionLevel,
): Promise<void> => {
  throwIfAborted(signal);

  const expectedSha = file.gitBlobSha;
  let verificationContent: Uint8Array<ArrayBuffer> | null = null;
  let headerLength = 0;
  const expectedSize = file.size;
  if (expectedSize !== undefined && expectedSize >= ZIP_MAX_BYTES) {
    throw new FolderZipSizeLimitError("ZIP entry size limit exceeded");
  }
  // A mutable remote URL has to match the exact blob represented in the static index.
  if (expectedSha !== undefined) {
    if (
      !/^[a-f0-9]{40}$/iu.test(expectedSha) ||
      expectedSize === undefined ||
      !Number.isSafeInteger(expectedSize) ||
      expectedSize < 0 ||
      globalThis.crypto?.subtle === undefined
    ) {
      throw new Error("Cannot verify mutable snapshot file");
    }
    const header = new TextEncoder().encode("blob " + expectedSize.toString() + "\0");
    headerLength = header.byteLength;
    verificationContent = new Uint8Array(headerLength + expectedSize);
    verificationContent.set(header);
  }

  const response = await fetchImpl(file.url, { signal }, file);

  if (!response.ok) {
    throw new Error(`下载失败: ${String(response.status)} ${response.statusText}`);
  }

  if (response.body === null) {
    throw new Error("当前浏览器不支持流式读取下载内容");
  }

  const zipEntry = new ZipDeflate(file.path, { level: compressionLevel });
  zip.add(zipEntry);

  const reader = response.body.getReader();
  const pointerBytes = new Uint8Array(LFS_MAX_POINTER_BYTES);
  let byteCount = 0;

  try {
    while (true) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();

      if (done) {
        throwIfAborted(signal);
        if (
          byteCount <= pointerBytes.length &&
          parseGitLfsPointer(pointerBytes.subarray(0, byteCount)) !== null
        ) {
          throw new FolderZipLfsPointerError("Git LFS pointer returned instead of file");
        }
        if (expectedSize !== undefined && byteCount !== expectedSize) {
          throw new Error("Downloaded file size does not match the repository entry");
        }
        if (verificationContent !== null) {
          const digest = await crypto.subtle.digest("SHA-1", verificationContent);
          const hash = Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, "0"),
          ).join("");
          if (hash !== expectedSha?.toLowerCase()) {
            throw new Error("Downloaded file does not match the static snapshot");
          }
          throwIfAborted(signal);
        }
        zipEntry.push(new Uint8Array(0), true);
        await writer.flush();
        return;
      }

      if (value !== undefined && value.length > 0) {
        const nextByteCount = byteCount + value.byteLength;
        if (nextByteCount >= ZIP_MAX_BYTES) {
          throw new FolderZipSizeLimitError("ZIP entry size limit exceeded");
        }
        if (expectedSize !== undefined && nextByteCount > expectedSize) {
          throw new Error("Downloaded file size does not match the repository entry");
        }
        verificationContent?.set(value, headerLength + byteCount);
        if (nextByteCount <= pointerBytes.length) {
          pointerBytes.set(value, byteCount);
        }
        byteCount = nextByteCount;
        zipEntry.push(value, false);
        await writer.flush();
      }
    }
  } catch (error) {
    try {
      await reader.cancel(error);
    } catch {
      // Ignore reader cancellation failures during cleanup.
    }

    throw error;
  } finally {
    reader.releaseLock();
  }
};

export const downloadFolderAsZip = async ({
  files,
  signal,
  archiveName,
  outputSink,
  compressionLevel = DEFAULT_COMPRESSION_LEVEL,
  onFileComplete,
  beforeSave,
  fetchImpl = getDefaultFetch(),
  saveAsImpl = saveAs,
  showSaveFilePickerImpl = getDefaultShowSaveFilePicker(),
}: DownloadFolderAsZipOptions): Promise<void> => {
  if (outputSink === undefined) {
    throwIfAborted(signal);
  }
  const sink =
    outputSink ?? (await createZipOutputSink(archiveName, saveAsImpl, showSaveFilePickerImpl));
  const writer = new ZipChunkWriter(sink, signal);
  let zipCallbackError: Error | null = null;

  const zip = new Zip((error, chunk) => {
    if (error !== null) {
      zipCallbackError = toError(error);
      return;
    }

    void writer.enqueue(chunk).catch((writerError) => {
      zipCallbackError = toError(writerError);
    });
  });

  try {
    throwIfAborted(signal);
    if (files.length >= ZIP_MAX_ENTRIES) {
      throw new FolderZipSizeLimitError("ZIP entry count limit exceeded");
    }
    const paths = new Set<string>();
    let processedCount = 0;

    for (const file of files) {
      throwIfAborted(signal);

      try {
        const segments = file.path.split("/");
        if (
          segments.some((segment) => segment === "" || segment === "." || segment === "..") ||
          file.path.includes("\\") ||
          file.path.includes("\0") ||
          /^[a-z]:/iu.test(file.path) ||
          paths.has(file.path)
        ) {
          throw new Error("Invalid or duplicate ZIP path");
        }
        paths.add(file.path);
        await appendFileToZip(zip, writer, file, fetchImpl, signal, compressionLevel);
        processedCount += 1;
        onFileComplete?.(processedCount, files.length);
      } catch (error) {
        if (isAbortError(error)) {
          throw createAbortError("Download aborted");
        }

        throw new FolderZipFileError(file.path, error);
      }

      if (zipCallbackError !== null) {
        throw zipCallbackError;
      }
    }

    zip.end();
    await writer.flush();

    if (zipCallbackError !== null) {
      throw zipCallbackError;
    }

    await beforeSave?.();
    throwIfAborted(signal);
    await sink.close();
  } catch (error) {
    zip.terminate();
    try {
      await sink.abort(error);
    } catch {
      // Preserve the original error and leave the unfinished archive uncommitted.
    }

    if (isAbortError(error)) {
      throw createAbortError("Download aborted");
    }

    throw toError(error);
  }
};
