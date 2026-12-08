import { execFile, spawn } from "child_process";
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { Readable } from "stream";
import type { ReadableStream as NodeWebReadableStream } from "stream/web";
import { promisify } from "util";
import { createGunzip } from "zlib";

import type { StaticTreeEntry } from "../../src/types/github.ts";
import {
  LFS_MAX_POINTER_BYTES,
  normalizeStaticRelativePath,
  parseGitLfsPointer,
  shouldExcludeStaticPath,
} from "../../src/shared/staticSnapshot.ts";
import { parseTarStream } from "./tarReader.ts";

const execFileAsync = promisify(execFile);

export type RemoteRefStrategy = "commit" | "branch";

export interface StaticSourceReaderOptions {
  branch: string;
  owner: string;
  repo: string;
  filesUrlPath: string;
  maxFileSize: number;
  remoteExtensions: ReadonlySet<string>;
  excludePatterns: readonly string[];
  remoteRefStrategy: RemoteRefStrategy;
  filesOutputDir: string;
}

export interface BranchSnapshotBuildResult {
  sourceKind: "local-git" | "local-dir" | "remote-tarball";
  commitSha?: string;
  entries: StaticTreeEntry[];
  fileCount: number;
  bundledCount: number;
  remoteCount: number;
  lfsCount: number;
  bundledBytes: number;
}

export interface InferredGitRepoInfo {
  owner: string;
  name: string;
  branch: string;
  checkoutBranch: string;
}

interface GitTreeBlobCandidate {
  sha: string;
  size: number;
  path: string;
}

function encodePathSegments(value: string): string {
  return value
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function getBasename(relPath: string): string {
  const idx = relPath.lastIndexOf("/");
  return idx === -1 ? relPath : relPath.slice(idx + 1);
}

function getFileExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) {
    return "";
  }
  return fileName.slice(dotIdx + 1).toLowerCase();
}

function isRemoteByExtension(relPath: string, remoteExtensions: ReadonlySet<string>): boolean {
  if (remoteExtensions.size === 0) {
    return false;
  }
  const ext = getFileExtension(getBasename(relPath));
  return ext !== "" && remoteExtensions.has(ext);
}

function shouldUseRemote(
  relPath: string,
  size: number,
  options: StaticSourceReaderOptions,
): boolean {
  return (
    options.maxFileSize === 0 ||
    size > options.maxFileSize ||
    isRemoteByExtension(relPath, options.remoteExtensions)
  );
}

// Serve source files as text. Only allow extensions for passive media to reach the host unchanged.
const PASSIVE_EXTENSIONS = new Set([
  "apng",
  "avif",
  "bmp",
  "gif",
  "ico",
  "jpeg",
  "jpg",
  "png",
  "webp",
  "aac",
  "flac",
  "m4a",
  "mov",
  "mp3",
  "mp4",
  "oga",
  "ogg",
  "ogv",
  "wav",
  "webm",
  "pdf",
]);

function buildRemoteRawUrl(owner: string, repo: string, ref: string, relPath: string): string {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodePathSegments(ref)}/${encodePathSegments(relPath)}`;
}

function buildGitHubRawUrl(owner: string, repo: string, branch: string, relPath: string): string {
  return `https://github.com/${owner}/${repo}/raw/${encodePathSegments(branch)}/${encodePathSegments(relPath)}`;
}

function buildGitHubBlobUrl(owner: string, repo: string, branch: string, relPath: string): string {
  return `https://github.com/${owner}/${repo}/blob/${encodePathSegments(branch)}/${encodePathSegments(relPath)}`;
}

function resolveRemoteRef(
  branch: string,
  commitSha: string | undefined,
  strategy: RemoteRefStrategy,
): string {
  if (strategy === "commit" && commitSha !== undefined && commitSha.length > 0) {
    return commitSha;
  }
  return branch;
}

async function writeBundledFile(
  options: StaticSourceReaderOptions,
  relPath: string,
  content: Buffer,
): Promise<string> {
  const extension = getFileExtension(getBasename(relPath));
  const suffix = PASSIVE_EXTENSIONS.has(extension)
    ? extension
    : extension === "svg" || extension === "svgz"
      ? `${extension}.txt`
      : "txt";
  const pathHash = createHash("sha256").update(relPath).digest("hex");
  const fileName = `${pathHash}.${suffix}`;
  const destPath = path.join(options.filesOutputDir, fileName);
  await fs.promises.mkdir(options.filesOutputDir, { recursive: true });
  await fs.promises.writeFile(destPath, content);
  return `${options.filesUrlPath}/${fileName}`;
}

function createFileEntry(
  options: StaticSourceReaderOptions,
  relPath: string,
  sha: string,
  size: number,
): StaticTreeEntry {
  return {
    name: getBasename(relPath),
    path: relPath,
    type: "file",
    sha,
    size,
    htmlUrl: buildGitHubBlobUrl(options.owner, options.repo, options.branch, relPath),
  };
}

async function buildFileEntry(
  options: StaticSourceReaderOptions,
  file: GitTreeBlobCandidate,
  content: Buffer | null,
  remoteRef: string,
): Promise<StaticTreeEntry> {
  const entry = createFileEntry(options, file.path, file.sha, file.size);
  const lfs = content === null ? null : parseGitLfsPointer(content);
  if (lfs !== null) {
    return {
      ...entry,
      size: lfs.size,
      storage: "lfs",
      remoteUrl: buildGitHubRawUrl(options.owner, options.repo, remoteRef, file.path),
    };
  }
  if (content === null || shouldUseRemote(file.path, file.size, options)) {
    return {
      ...entry,
      storage: "remote",
      remoteUrl: buildRemoteRawUrl(options.owner, options.repo, remoteRef, file.path),
    };
  }
  return {
    ...entry,
    storage: "bundled",
    downloadPath: await writeBundledFile(options, file.path, content),
  };
}

function summarizeBranch(
  sourceKind: BranchSnapshotBuildResult["sourceKind"],
  entries: StaticTreeEntry[],
  commitSha?: string,
): BranchSnapshotBuildResult {
  let bundledCount = 0;
  let remoteCount = 0;
  let lfsCount = 0;
  let bundledBytes = 0;
  for (const entry of entries) {
    switch (entry.storage) {
      case "bundled":
        bundledCount += 1;
        bundledBytes += entry.size ?? 0;
        break;
      case "remote":
        remoteCount += 1;
        break;
      case "lfs":
        lfsCount += 1;
        break;
    }
  }
  return {
    sourceKind,
    ...(commitSha !== undefined ? { commitSha } : {}),
    entries,
    fileCount: entries.length,
    bundledCount,
    remoteCount,
    lfsCount,
    bundledBytes,
  };
}

async function computeFileGitBlobSha(filePath: string, size: number): Promise<string> {
  const hash = createHash("sha1");
  hash.update(`blob ${size.toString()}\0`);

  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

function computeBufferGitBlobSha(content: Buffer): string {
  return createHash("sha1")
    .update(`blob ${content.byteLength.toString()}\0`)
    .update(content)
    .digest("hex");
}

function parseGitHubRemoteUrl(remoteUrl: string): { owner: string; name: string } | null {
  const trimmed = remoteUrl.trim();
  const httpsMatch = /^https?:\/\/[^/]+\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/iu.exec(trimmed);
  if (httpsMatch !== null) {
    return { owner: httpsMatch[1], name: httpsMatch[2] };
  }

  const sshMatch = /^git@[^:]+:([^/]+)\/([^/]+?)(?:\.git)?$/iu.exec(trimmed);
  if (sshMatch !== null) {
    return { owner: sshMatch[1], name: sshMatch[2] };
  }

  const sshProtoMatch = /^ssh:\/\/[^/]+\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/iu.exec(trimmed);
  if (sshProtoMatch !== null) {
    return { owner: sshProtoMatch[1], name: sshProtoMatch[2] };
  }

  return null;
}

async function runGitCommand(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout.trim();
}

const isOptionalGitUnavailable = (error: unknown): boolean => {
  const nodeError = error as NodeJS.ErrnoException;
  return typeof nodeError.code === "number" || nodeError.code === "ENOENT";
};

async function runOptionalGitCommand(cwd: string, args: string[]): Promise<string | null> {
  try {
    return await runGitCommand(cwd, args);
  } catch (error) {
    if (isOptionalGitUnavailable(error)) {
      return null;
    }
    throw error;
  }
}

export async function isGitRepository(dir: string): Promise<boolean> {
  const result = await runOptionalGitCommand(dir, ["rev-parse", "--show-toplevel"]);
  if (result === null) {
    return false;
  }
  return (await fs.promises.realpath(result)) === (await fs.promises.realpath(dir));
}

export async function inferGitRepoInfo(dir: string): Promise<InferredGitRepoInfo | null> {
  if (!(await isGitRepository(dir))) {
    return null;
  }

  let owner = "";
  let name = "";
  const remoteUrl = await runOptionalGitCommand(dir, ["remote", "get-url", "origin"]);
  if (remoteUrl !== null) {
    const parsed = parseGitHubRemoteUrl(remoteUrl);
    if (parsed !== null) {
      owner = parsed.owner;
      name = parsed.name;
    }
  }

  const checkoutBranch =
    (await runOptionalGitCommand(dir, ["symbolic-ref", "--short", "HEAD"])) ?? "";

  let branch = checkoutBranch;
  const prefix = "refs/remotes/origin/";
  const remoteHead = await runOptionalGitCommand(dir, ["symbolic-ref", "refs/remotes/origin/HEAD"]);
  if (remoteHead !== null && remoteHead.startsWith(prefix)) {
    branch = remoteHead.slice(prefix.length);
  }
  return { owner, name, branch, checkoutBranch };
}

async function resolveGitCommitSha(dir: string, branch: string): Promise<string> {
  await runGitCommand(dir, ["check-ref-format", "--branch", branch]);
  const candidates = [
    `refs/heads/${branch}^{commit}`,
    `refs/remotes/origin/${branch}^{commit}`,
    `refs/tags/${branch}^{commit}`,
  ];

  for (const ref of candidates) {
    const sha = await runOptionalGitCommand(dir, ["rev-parse", "--verify", ref]);
    if (sha !== null && /^[0-9a-f]{40}$/iu.test(sha)) {
      return sha.toLowerCase();
    }
  }

  throw new Error(`Unable to resolve Git commit for branch or tag "${branch}" in ${dir}`);
}

async function listGitTreeBlobs(dir: string, commitSha: string): Promise<GitTreeBlobCandidate[]> {
  const { stdout } = await execFileAsync("git", ["ls-tree", "-r", "-l", "-z", commitSha], {
    cwd: dir,
    encoding: "buffer",
    maxBuffer: 128 * 1024 * 1024,
  });

  const blobs: GitTreeBlobCandidate[] = [];
  let offset = 0;

  while (offset < stdout.length) {
    const nulIdx = stdout.indexOf(0, offset);
    const endIdx = nulIdx === -1 ? stdout.length : nulIdx;
    const record = stdout.subarray(offset, endIdx).toString("utf8");
    offset = endIdx + 1;

    if (record.length === 0) {
      continue;
    }

    const tabIdx = record.indexOf("\t");
    if (tabIdx === -1) {
      throw new Error(`Unexpected git ls-tree record: ${record}`);
    }

    const meta = record.slice(0, tabIdx).trim();
    const entryPath = record.slice(tabIdx + 1);
    const parts = meta.split(/\s+/u);
    if (parts.length < 4) {
      throw new Error(`Unexpected git ls-tree metadata: ${meta}`);
    }
    const [mode, type, sha, sizeStr] = parts;

    if (type !== "blob" || mode === "120000") {
      continue;
    }
    if (!/^\d+$/u.test(sizeStr)) {
      throw new Error(`Invalid git ls-tree blob size "${sizeStr}" for ${entryPath}`);
    }

    blobs.push({ sha, size: Number.parseInt(sizeStr, 10), path: entryPath });
  }

  return blobs;
}

async function readGitBlobsBatch(
  dir: string,
  candidates: readonly GitTreeBlobCandidate[],
  onBlob: (candidate: GitTreeBlobCandidate, content: Buffer) => Promise<void>,
): Promise<void> {
  if (candidates.length === 0) {
    return;
  }

  const child = spawn("git", ["cat-file", "--batch"], {
    cwd: dir,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stderrText = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderrText += chunk.toString("utf8");
  });

  const exitPromise = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(`git cat-file --batch exited with code ${code ?? "unknown"}: ${stderrText}`),
      );
    });
  });

  const writeStdinPromise = (async () => {
    for (const candidate of candidates) {
      const ok = child.stdin.write(`${candidate.sha}\n`);
      if (!ok) {
        await new Promise<void>((resolve) => {
          child.stdin.once("drain", resolve);
        });
      }
    }
    child.stdin.end();
  })();

  let buffer: Buffer = Buffer.alloc(0);
  let candidateIndex = 0;
  let expectingSize: number | null = null;

  for await (const chunk of child.stdout as AsyncIterable<Buffer>) {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);

    while (candidateIndex < candidates.length) {
      if (expectingSize === null) {
        const newlineIdx = buffer.indexOf(10);
        if (newlineIdx === -1) {
          break;
        }
        const headerLine = buffer.subarray(0, newlineIdx).toString("utf8").trim();
        buffer = buffer.subarray(newlineIdx + 1);

        const headerParts = headerLine.split(/\s+/u);
        if (headerParts[1] === "missing") {
          throw new Error(`Missing Git blob object: ${headerLine}`);
        }
        const sizeStr = headerParts[2];
        if (sizeStr === undefined || !/^\d+$/u.test(sizeStr)) {
          throw new Error(`Unexpected git cat-file header: ${headerLine}`);
        }
        expectingSize = Number.parseInt(sizeStr, 10);
      }

      if (buffer.length < expectingSize + 1) {
        break;
      }

      const content = Buffer.from(buffer.subarray(0, expectingSize));
      // Consume trailing LF written by git cat-file --batch
      buffer = buffer.subarray(expectingSize + 1);
      const currentCandidate = candidates[candidateIndex];
      candidateIndex += 1;
      expectingSize = null;
      await onBlob(currentCandidate, content);
    }
  }

  await Promise.all([writeStdinPromise, exitPromise]);

  if (candidateIndex !== candidates.length) {
    throw new Error(
      `git cat-file --batch returned ${candidateIndex.toString()} of ${candidates.length.toString()} blobs`,
    );
  }
}

export async function readLocalGitBranch(
  repoDir: string,
  options: StaticSourceReaderOptions,
): Promise<BranchSnapshotBuildResult> {
  const commitSha = await resolveGitCommitSha(repoDir, options.branch);
  const blobs = await listGitTreeBlobs(repoDir, commitSha);
  const remoteRef = resolveRemoteRef(options.branch, commitSha, options.remoteRefStrategy);

  const entries: StaticTreeEntry[] = [];
  const readCandidates: GitTreeBlobCandidate[] = [];
  for (const blob of blobs) {
    const normalizedPath = normalizeStaticRelativePath(blob.path);
    if (shouldExcludeStaticPath(normalizedPath, options.excludePatterns)) {
      continue;
    }
    const candidate = { ...blob, path: normalizedPath };
    if (blob.size > LFS_MAX_POINTER_BYTES && shouldUseRemote(normalizedPath, blob.size, options)) {
      entries.push(await buildFileEntry(options, candidate, null, remoteRef));
    } else {
      readCandidates.push(candidate);
    }
  }

  await readGitBlobsBatch(repoDir, readCandidates, async (candidate, content) => {
    entries.push(await buildFileEntry(options, candidate, content, remoteRef));
  });
  return summarizeBranch("local-git", entries, commitSha);
}

export async function readLocalDirectoryBranch(
  sourceDir: string,
  options: StaticSourceReaderOptions,
): Promise<BranchSnapshotBuildResult> {
  const resolvedRoot = await fs.promises.realpath(sourceDir);
  const remoteRef = resolveRemoteRef(options.branch, undefined, options.remoteRefStrategy);
  const entries: StaticTreeEntry[] = [];

  async function walk(currentDir: string, relDir: string): Promise<void> {
    const dirents = await fs.promises.readdir(currentDir, { withFileTypes: true });
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const dirent of dirents) {
      if (dirent.isSymbolicLink()) {
        continue;
      }

      const relPath = relDir === "" ? dirent.name : `${relDir}/${dirent.name}`;
      const normalizedPath = normalizeStaticRelativePath(relPath);
      if (shouldExcludeStaticPath(normalizedPath, options.excludePatterns)) {
        continue;
      }

      const fullPath = path.join(currentDir, dirent.name);
      if (dirent.isDirectory()) {
        await walk(fullPath, normalizedPath);
        continue;
      }
      if (!dirent.isFile()) {
        continue;
      }

      const realFilePath = await fs.promises.realpath(fullPath);
      if (!realFilePath.startsWith(`${resolvedRoot}${path.sep}`)) {
        throw new Error(`Path escapes source directory: ${fullPath}`);
      }

      const stat = await fs.promises.stat(realFilePath);
      const size = stat.size;
      const content =
        size > LFS_MAX_POINTER_BYTES && shouldUseRemote(normalizedPath, size, options)
          ? null
          : await fs.promises.readFile(realFilePath);
      const sha =
        content === null
          ? await computeFileGitBlobSha(realFilePath, size)
          : computeBufferGitBlobSha(content);
      const file = { path: normalizedPath, sha, size: content?.byteLength ?? size };
      entries.push(await buildFileEntry(options, file, content, remoteRef));
    }
  }

  await walk(resolvedRoot, "");
  return summarizeBranch("local-dir", entries);
}

function stripTarTopDirectory(rawPath: string): string {
  const normalized = normalizeStaticRelativePath(rawPath);
  const slashIdx = normalized.indexOf("/");
  if (slashIdx === -1) {
    return "";
  }
  return normalizeStaticRelativePath(normalized.slice(slashIdx + 1));
}

async function fetchGitHubSource(url: string, tokens: readonly string[]): Promise<Response> {
  let response: Response | undefined;
  for (const token of [...new Set(tokens), ""]) {
    const headers: Record<string, string> = { "User-Agent": "Repo-Viewer" };
    if (token !== "") {
      headers["Authorization"] = `token ${token}`;
    }
    response = await fetch(url, { headers });
    if (response.ok || ![401, 403, 404, 429].includes(response.status)) {
      break;
    }
    await response.body?.cancel();
  }
  if (response === undefined || !response.ok) {
    throw new Error(`Unable to fetch ${url}: HTTP ${response?.status ?? "unknown"}`);
  }
  return response;
}

export async function readRemoteDefaultBranch(
  owner: string,
  repo: string,
  tokens: readonly string[],
): Promise<string> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const response = await fetchGitHubSource(url, tokens);
  const metadata = (await response.json()) as { default_branch?: unknown } | null;
  const branch = metadata?.default_branch;
  if (typeof branch !== "string" || branch.trim() === "") {
    throw new Error(`Unable to determine the default branch for ${owner}/${repo}`);
  }
  return branch;
}

export async function readRemoteTarballBranch(
  options: StaticSourceReaderOptions,
  tokens: readonly string[],
): Promise<BranchSnapshotBuildResult> {
  const tarballUrl = `https://codeload.github.com/${encodeURIComponent(options.owner)}/${encodeURIComponent(options.repo)}/tar.gz/refs/heads/${encodePathSegments(options.branch)}`;
  const response = await fetchGitHubSource(tarballUrl, tokens);
  if (response.body === null) {
    throw new Error(`Empty response fetching remote tarball: ${tarballUrl}`);
  }

  const entries: StaticTreeEntry[] = [];
  const nodeStream = Readable.fromWeb(
    response.body as unknown as NodeWebReadableStream<Uint8Array>,
  );
  const gunzipStream = createGunzip();
  nodeStream.on("error", (error) => gunzipStream.destroy(error));
  nodeStream.pipe(gunzipStream);
  try {
    const { commitSha } = await parseTarStream(gunzipStream, {
      shouldBufferEntry: ({ path, size }) => {
        const relPath = stripTarTopDirectory(path);
        return (
          !shouldExcludeStaticPath(relPath, options.excludePatterns) &&
          (size <= LFS_MAX_POINTER_BYTES || !shouldUseRemote(relPath, size, options))
        );
      },
      onEntry: async (entry) => {
        const relPath = stripTarTopDirectory(entry.path);
        if (shouldExcludeStaticPath(relPath, options.excludePatterns)) {
          return;
        }

        const remoteRef = resolveRemoteRef(
          options.branch,
          entry.commitSha ?? undefined,
          options.remoteRefStrategy,
        );
        const file = { path: relPath, sha: entry.sha, size: entry.size };
        entries.push(await buildFileEntry(options, file, entry.bytes, remoteRef));
      },
    });
    return summarizeBranch("remote-tarball", entries, commitSha ?? undefined);
  } finally {
    nodeStream.destroy();
    gunzipStream.destroy();
  }
}
