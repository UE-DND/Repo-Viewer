import { createHash } from "crypto";

export interface TarEntryStartInfo {
  path: string;
  size: number;
  commitSha: string | null;
}

export interface TarEntryResult {
  path: string;
  size: number;
  sha: string;
  bytes: Buffer | null;
  commitSha: string | null;
}

export interface ParseTarStreamOptions {
  shouldBufferEntry: (info: TarEntryStartInfo) => boolean;
  onEntry: (result: TarEntryResult) => Promise<void> | void;
}

const TAR_BLOCK_SIZE = 512;

class ByteStreamReader {
  private readonly iterator: AsyncIterator<Uint8Array>;
  private buffer: Buffer = Buffer.alloc(0);
  private eof = false;

  constructor(source: AsyncIterable<Uint8Array>) {
    this.iterator = source[Symbol.asyncIterator]();
  }

  private async fill(minBytes: number): Promise<boolean> {
    while (this.buffer.length < minBytes && !this.eof) {
      const next = await this.iterator.next();
      if (next.done === true) {
        this.eof = true;
        break;
      }
      const chunk = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value);
      if (chunk.length > 0) {
        this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
      }
    }
    return this.buffer.length >= minBytes;
  }

  async readExact(length: number): Promise<Buffer | null> {
    if (length === 0) {
      return Buffer.alloc(0);
    }

    const ok = await this.fill(length);
    if (!ok) {
      return null;
    }

    const slice = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return slice;
  }

  async streamBytes(length: number, onChunk: (chunk: Buffer) => void): Promise<void> {
    let remaining = length;
    while (remaining > 0) {
      if (this.buffer.length === 0) {
        const ok = await this.fill(1);
        if (!ok) {
          throw new Error("Unexpected EOF while reading tar entry payload");
        }
      }

      const take = Math.min(remaining, this.buffer.length);
      const slice = this.buffer.subarray(0, take);
      this.buffer = this.buffer.subarray(take);
      onChunk(slice);
      remaining -= take;
    }
  }

  async skipBytes(length: number): Promise<void> {
    await this.streamBytes(length, () => {});
  }
}

function isZeroBlock(block: Buffer): boolean {
  for (let i = 0; i < block.length; i += 1) {
    if (block[i] !== 0) {
      return false;
    }
  }
  return true;
}

function readTarString(block: Buffer, start: number, end: number): string {
  const slice = block.subarray(start, end);
  const zeroIdx = slice.indexOf(0);
  const trimmed = zeroIdx === -1 ? slice : slice.subarray(0, zeroIdx);
  return trimmed.toString("utf8");
}

function parseTarNumber(block: Buffer, start: number, end: number): number {
  const first = block[start];
  if ((first & 0x80) !== 0) {
    // GNU base-256 unsigned size encoding
    let value = BigInt(first & 0x7f);
    for (let i = start + 1; i < end; i += 1) {
      value = (value << 8n) | BigInt(block[i]);
    }
    const numeric = Number(value);
    if (!Number.isSafeInteger(numeric)) {
      throw new Error("Tar base-256 size exceeds safe integer range");
    }
    return numeric;
  }

  const raw = readTarString(block, start, end).trim();
  if (raw.length === 0) {
    return 0;
  }
  if (!/^[0-7]+$/u.test(raw)) {
    throw new Error(`Invalid tar octal number: ${raw}`);
  }
  const parsed = Number.parseInt(raw, 8);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Tar octal number exceeds safe integer range: ${raw}`);
  }
  return parsed;
}

function parsePaxRecords(payload: Buffer): Record<string, string> {
  const records: Record<string, string> = {};
  let offset = 0;

  while (offset < payload.length) {
    const spaceIdx = payload.indexOf(32, offset);
    const size = spaceIdx === -1 ? NaN : Number(payload.toString("ascii", offset, spaceIdx));
    const end = offset + size;
    if (
      !Number.isSafeInteger(size) ||
      end <= spaceIdx + 1 ||
      end > payload.length ||
      payload[end - 1] !== 10
    ) {
      throw new Error("Invalid PAX metadata record");
    }
    const line = payload.toString("utf8", spaceIdx + 1, end - 1);
    const eqIdx = line.indexOf("=");
    if (eqIdx > 0) {
      const key = line.slice(0, eqIdx);
      const val = line.slice(eqIdx + 1);
      records[key] = val;
    }
    offset = end;
  }

  return records;
}

/**
 * Streams a POSIX/ustar/PAX/GNU tar archive with O(1) memory for skipped or oversized entries.
 */
export async function parseTarStream(
  source: AsyncIterable<Uint8Array>,
  options: ParseTarStreamOptions,
): Promise<{ commitSha: string | null }> {
  const reader = new ByteStreamReader(source);
  let globalCommitSha: string | null = null;
  let nextPaxAttrs: Record<string, string> | null = null;
  let nextGnuLongName: string | null = null;

  while (true) {
    const header = await reader.readExact(TAR_BLOCK_SIZE);
    if (header === null) {
      throw new Error("Unexpected EOF before tar end marker");
    }
    if (isZeroBlock(header)) {
      break;
    }

    const headerName = readTarString(header, 0, 100);
    const headerPrefix = readTarString(header, 345, 500);
    const rawPath = headerPrefix.length > 0 ? `${headerPrefix}/${headerName}` : headerName;
    const headerSize = parseTarNumber(header, 124, 136);
    const typeFlagByte = header[156];
    const typeFlag = typeFlagByte === 0 ? "0" : String.fromCharCode(typeFlagByte);

    const paxSizeRaw = nextPaxAttrs?.["size"];
    let entrySize = headerSize;
    if (paxSizeRaw !== undefined) {
      if (!/^\d+$/u.test(paxSizeRaw)) {
        throw new Error(`Invalid PAX entry size: ${paxSizeRaw}`);
      }
      entrySize = Number.parseInt(paxSizeRaw, 10);
      if (!Number.isSafeInteger(entrySize)) {
        throw new Error(`PAX entry size exceeds safe integer range: ${paxSizeRaw}`);
      }
    }
    const padding = (TAR_BLOCK_SIZE - (entrySize % TAR_BLOCK_SIZE)) % TAR_BLOCK_SIZE;

    if (typeFlag === "g") {
      const payload = await reader.readExact(entrySize);
      if (payload === null) {
        throw new Error("Unexpected EOF while reading global PAX metadata");
      }
      if (padding > 0) {
        await reader.skipBytes(padding);
      }
      const globalRecords = parsePaxRecords(payload);
      const comment = globalRecords["comment"]?.trim();
      if (comment !== undefined && /^[0-9a-f]{40}$/iu.test(comment)) {
        globalCommitSha = comment.toLowerCase();
      }
      continue;
    }

    if (typeFlag === "x") {
      const payload = await reader.readExact(entrySize);
      if (payload === null) {
        throw new Error("Unexpected EOF while reading PAX metadata");
      }
      if (padding > 0) {
        await reader.skipBytes(padding);
      }
      nextPaxAttrs = { ...(nextPaxAttrs ?? {}), ...parsePaxRecords(payload) };
      continue;
    }

    if (typeFlag === "L") {
      const payload = await reader.readExact(entrySize);
      if (payload === null) {
        throw new Error("Unexpected EOF while reading GNU tar metadata");
      }
      if (padding > 0) {
        await reader.skipBytes(padding);
      }
      nextGnuLongName = payload.toString("utf8").replace(/\0+$/u, "");
      continue;
    }

    const entryPath = nextPaxAttrs?.["path"] ?? nextGnuLongName ?? rawPath;
    nextPaxAttrs = null;
    nextGnuLongName = null;

    const isRegularFile = typeFlag === "0";
    if (!isRegularFile) {
      if (entrySize > 0) {
        await reader.skipBytes(entrySize);
      }
      if (padding > 0) {
        await reader.skipBytes(padding);
      }
      continue;
    }

    const shouldBuffer = options.shouldBufferEntry({
      path: entryPath,
      size: entrySize,
      commitSha: globalCommitSha,
    });

    const shaHash = createHash("sha1");
    shaHash.update(`blob ${entrySize.toString()}\0`);
    const bufferedChunks: Buffer[] = [];

    if (entrySize > 0) {
      await reader.streamBytes(entrySize, (chunk) => {
        shaHash.update(chunk);
        if (shouldBuffer) {
          bufferedChunks.push(chunk);
        }
      });
    }

    if (padding > 0) {
      await reader.skipBytes(padding);
    }

    const sha = shaHash.digest("hex");
    const bytes = shouldBuffer ? Buffer.concat(bufferedChunks, entrySize) : null;

    await options.onEntry({
      path: entryPath,
      size: entrySize,
      sha,
      bytes,
      commitSha: globalCommitSha,
    });
  }

  return { commitSha: globalCommitSha };
}
