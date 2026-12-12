import { saveAs } from "file-saver";
import { Zip, ZipDeflate, type DeflateOptions } from "fflate";
import { LFS_MAX_POINTER_BYTES, parseGitLfsPointer } from "@/shared/staticSnapshot";
import { isAbortError, throwIfAborted } from "@/utils/network/abort";

const ZIP_MIME_TYPE = "application/zip";
type ZipCompressionLevel = NonNullable<DeflateOptions["level"]>;
const DEFAULT_COMPRESSION_LEVEL: ZipCompressionLevel = 6;
const ZIP_MAX_ENTRIES = 65_535;
const ZIP_MAX_BYTES = 0xffff_ffff;

const toArrayBufferView = (chunk: Uint8Array): Uint8Array<ArrayBuffer> =>
  chunk.buffer instanceof ArrayBuffer ? (chunk as Uint8Array<ArrayBuffer>) : new Uint8Array(chunk);

type SaveAsLike = (data: Blob, filename: string) => void;
type ShowSaveFilePickerLike = (options?: {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}) => Promise<FileSystemFileHandle>;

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

const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

const getDefaultShowSaveFilePicker = (): ShowSaveFilePickerLike | null => {
  const picker = (globalThis as typeof globalThis & { showSaveFilePicker?: ShowSaveFilePickerLike })
    .showSaveFilePicker;
  return typeof picker === "function" ? picker.bind(globalThis) : null;
};

const createBlobSink = (archiveName: string, saveAsImpl: SaveAsLike): ZipOutputSink => {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let done = false;
  return {
    async write(chunk) {
      if (!done) {
        chunks.push(toArrayBufferView(chunk));
      }
    },
    async close() {
      if (!done) {
        saveAsImpl(new Blob(chunks, { type: ZIP_MIME_TYPE }), archiveName);
        done = true;
        chunks.length = 0;
      }
    },
    async abort() {
      done = true;
      chunks.length = 0;
    },
  };
};

const createNativeFileSink = (writable: FileSystemWritableFileStream): ZipOutputSink => {
  let done = false;
  return {
    async write(chunk) {
      if (!done) {
        await writable.write(toArrayBufferView(chunk));
      }
    },
    async close() {
      if (!done) {
        await writable.close();
        done = true;
      }
    },
    async abort(reason) {
      if (!done) {
        done = true;
        await writable.abort(reason);
      }
    },
  };
};

export const prepareZipOutputSink = async ({
  archiveName,
  saveAsImpl = saveAs,
  showSaveFilePickerImpl = getDefaultShowSaveFilePicker(),
}: Pick<
  DownloadFolderAsZipOptions,
  "archiveName" | "saveAsImpl" | "showSaveFilePickerImpl"
>): Promise<ZipOutputSink> => {
  if (showSaveFilePickerImpl === null) {
    return createBlobSink(archiveName, saveAsImpl);
  }
  const handle = await showSaveFilePickerImpl({
    suggestedName: archiveName,
    types: [{ description: "ZIP archive", accept: { [ZIP_MIME_TYPE]: [".zip"] } }],
  });
  return createNativeFileSink(await handle.createWritable());
};

const appendFileToZip = async (
  zip: Zip,
  flushWriter: () => Promise<void>,
  file: FolderDownloadEntry,
  fetchImpl: FetchFile,
  signal: AbortSignal,
  compressionLevel: ZipCompressionLevel,
): Promise<void> => {
  throwIfAborted(signal, "Download aborted");

  const { gitBlobSha: expectedSha, size: expectedSize } = file;
  let normalizedExpectedSha: string | null = null;
  let verificationContent: Uint8Array<ArrayBuffer> | null = null;
  let headerLength = 0;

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
      globalThis.crypto.subtle === undefined
    ) {
      throw new Error("Cannot verify mutable snapshot file");
    }
    normalizedExpectedSha = expectedSha.toLowerCase();
    const header = new TextEncoder().encode(`blob ${expectedSize}\0`);
    headerLength = header.byteLength;
    verificationContent = new Uint8Array(headerLength + expectedSize);
    verificationContent.set(header);
  }

  const response = await fetchImpl(file.url, { signal }, file);
  if (!response.ok) {
    throw new Error(`下载失败: ${response.status} ${response.statusText}`);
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
      throwIfAborted(signal, "Download aborted");
      const { done, value } = await reader.read();

      if (done) {
        throwIfAborted(signal, "Download aborted");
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
          const hash = Array.from(new Uint8Array(digest), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join("");
          if (hash !== normalizedExpectedSha) {
            throw new Error("Downloaded file does not match the static snapshot");
          }
          throwIfAborted(signal, "Download aborted");
        }
        zipEntry.push(new Uint8Array(0), true);
        await flushWriter();
        return;
      }

      if (value.length > 0) {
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
        await flushWriter();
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
  fetchImpl = globalThis.fetch.bind(globalThis),
  saveAsImpl = saveAs,
  showSaveFilePickerImpl = getDefaultShowSaveFilePicker(),
}: DownloadFolderAsZipOptions): Promise<void> => {
  if (outputSink === undefined) {
    throwIfAborted(signal, "Download aborted");
  }
  const sink =
    outputSink ?? (await prepareZipOutputSink({ archiveName, saveAsImpl, showSaveFilePickerImpl }));

  let pendingWrite = Promise.resolve();
  let writtenBytes = 0;
  let zipCallbackError: Error | null = null;
  const flushWriter = () => pendingWrite;

  const zip = new Zip((error, chunk) => {
    if (error !== null) {
      zipCallbackError = toError(error);
      return;
    }
    pendingWrite = pendingWrite.then(async () => {
      throwIfAborted(signal, "Download aborted");
      writtenBytes += chunk.byteLength;
      if (writtenBytes >= ZIP_MAX_BYTES) {
        throw new FolderZipSizeLimitError("ZIP size limit exceeded (ZIP64 is unsupported)");
      }
      await sink.write(chunk);
    });
    void pendingWrite.catch((writerError) => {
      zipCallbackError = toError(writerError);
    });
  });

  try {
    throwIfAborted(signal, "Download aborted");
    if (files.length >= ZIP_MAX_ENTRIES) {
      throw new FolderZipSizeLimitError("ZIP entry count limit exceeded");
    }
    const paths = new Set<string>();
    let processedCount = 0;

    for (const file of files) {
      throwIfAborted(signal, "Download aborted");
      try {
        if (
          file.path.split("/").some((s) => s === "" || s === "." || s === "..") ||
          /[\\\0]/u.test(file.path) ||
          /^[a-z]:/iu.test(file.path) ||
          paths.has(file.path)
        ) {
          throw new Error("Invalid or duplicate ZIP path");
        }
        paths.add(file.path);
        await appendFileToZip(zip, flushWriter, file, fetchImpl, signal, compressionLevel);
        processedCount += 1;
        onFileComplete?.(processedCount, files.length);
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new FolderZipFileError(file.path, error);
      }
      if (zipCallbackError !== null) {
        throw zipCallbackError;
      }
    }

    zip.end();
    await flushWriter();
    if (zipCallbackError !== null) {
      throw zipCallbackError;
    }
    await beforeSave?.();
    throwIfAborted(signal, "Download aborted");
    await sink.close();
  } catch (error) {
    zip.terminate();
    try {
      await sink.abort(error);
    } catch {
      // Preserve the original error and leave the unfinished archive uncommitted.
    }
    if (isAbortError(error)) {
      throw error;
    }
    throw toError(error);
  }
};
