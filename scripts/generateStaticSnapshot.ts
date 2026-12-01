import { createHash, randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import {
  DEFAULT_STATIC_MAX_FILE_SIZE,
  parseByteSize,
  toSafeBranchKey,
} from "../src/shared/staticSnapshot.ts";
import type {
  StaticBranchManifestEntry,
  StaticBranchTreePayload,
  StaticRepoManifest,
  StaticTreeEntry,
} from "../src/types/github.ts";
import {
  inferGitRepoInfo,
  readLocalDirectoryBranch,
  readLocalGitBranch,
  readRemoteDefaultBranch,
  readRemoteTarballBranch,
  type BranchSnapshotBuildResult,
  type RemoteRefStrategy,
  type StaticSourceOption,
} from "./static/sources.ts";
import {
  createStaticSnapshotStage,
  findStaticSnapshotOutputs,
  publishStaticSnapshot,
  resolveStaticOutputPath,
} from "./static/output.ts";
import {
  collectTokens,
  loadEnvFiles,
  parseBoolean,
  parseList,
  resolveEnvValue,
} from "./utils/env.ts";
import { resolveRepoRoot } from "./utils/paths.ts";

const rootDir = resolveRepoRoot(import.meta.url);
if (process.argv[2] !== "--vite-env") {
  loadEnvFiles(rootDir);
}

function parseSourceOption(raw: string): StaticSourceOption {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "local" || normalized === "remote") {
    return normalized;
  }
  return "auto";
}

function parseRemoteRefStrategy(raw: string): RemoteRefStrategy {
  return raw.trim().toLowerCase() === "branch" ? "branch" : "commit";
}

function parseCommaList(raw: string): string[] {
  if (raw.trim().length === 0) {
    return [];
  }
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  );
}

function synthesizeDirectoryEntries(
  fileEntries: readonly StaticTreeEntry[],
  owner: string,
  repo: string,
  branch: string,
): StaticTreeEntry[] {
  const dirSet = new Set<string>();

  for (const fileEntry of fileEntries) {
    const segments = fileEntry.path.split("/");
    for (let i = 1; i < segments.length; i += 1) {
      const dirPath = segments.slice(0, i).join("/");
      if (dirPath.length > 0) {
        dirSet.add(dirPath);
      }
    }
  }

  const encodedBranch = branch
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const dirEntries: StaticTreeEntry[] = Array.from(dirSet).map((dirPath) => {
    const lastSlash = dirPath.lastIndexOf("/");
    const name = lastSlash === -1 ? dirPath : dirPath.slice(lastSlash + 1);
    const encodedDir = dirPath
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    const sha = createHash("sha1").update(`dir:${dirPath}`).digest("hex");

    return {
      name,
      path: dirPath,
      type: "dir",
      sha,
      htmlUrl: `https://github.com/${owner}/${repo}/tree/${encodedBranch}/${encodedDir}`,
    };
  });

  const combined = [...dirEntries, ...fileEntries];
  combined.sort((a, b) => a.path.localeCompare(b.path));
  return combined;
}

function serializeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)
    .replace(/\u2028/gu, "\\u2028")
    .replace(/\u2029/gu, "\\u2029")}\n`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes.toString()} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function run(): Promise<void> {
  const staticBasePath = resolveStaticOutputPath(
    resolveEnvValue(["VITE_STATIC_BASE_PATH", "STATIC_BASE_PATH"], "/static-repo"),
  );
  const publicDir = path.join(rootDir, "public");
  const previousOutputs = findStaticSnapshotOutputs(publicDir);

  const sourceOption = parseSourceOption(resolveEnvValue(["STATIC_SOURCE"], "auto"));
  const sourceDirRaw = resolveEnvValue(["STATIC_SOURCE_DIR"], "");
  const sourceDir = sourceDirRaw !== "" ? path.resolve(rootDir, sourceDirRaw) : rootDir;
  const useWorktree = parseBoolean(resolveEnvValue(["STATIC_GIT_WORKTREE"], "false"), false);
  const maxFileSize = parseByteSize(
    resolveEnvValue(["STATIC_MAX_FILE_SIZE"], ""),
    DEFAULT_STATIC_MAX_FILE_SIZE,
    { min: 0 },
  );
  const remoteRefStrategy = parseRemoteRefStrategy(
    resolveEnvValue(["STATIC_REMOTE_REF_STRATEGY"], "commit"),
  );
  const remoteExtensions = new Set(
    parseList(resolveEnvValue(["STATIC_REMOTE_EXTENSIONS"], "")).map((ext) =>
      ext.replace(/^\./u, "").toLowerCase(),
    ),
  );
  const excludePatterns = parseCommaList(resolveEnvValue(["STATIC_EXCLUDE_PATTERNS"], ""));
  const tokens = collectTokens();

  const localGitInfo = await inferGitRepoInfo(sourceDir);
  const configuredOwner = resolveEnvValue(["VITE_GITHUB_REPO_OWNER", "GITHUB_REPO_OWNER"], "");
  const configuredRepo = resolveEnvValue(["VITE_GITHUB_REPO_NAME", "GITHUB_REPO_NAME"], "");
  const configuredDefaultBranch = resolveEnvValue(
    ["VITE_GITHUB_REPO_BRANCH", "GITHUB_REPO_BRANCH"],
    "",
  );

  const owner = configuredOwner !== "" ? configuredOwner : (localGitInfo?.owner ?? "");
  const repo = configuredRepo !== "" ? configuredRepo : (localGitInfo?.name ?? "");
  if (owner === "" || repo === "") {
    throw new Error(
      "[static-snapshot] Missing GITHUB_REPO_OWNER or GITHUB_REPO_NAME (and unable to infer from git origin).",
    );
  }

  const configuredBranches = parseCommaList(resolveEnvValue(["STATIC_BRANCHES"], ""));
  const hasGitDir = localGitInfo !== null;
  let targetSource: "local-git" | "local-dir" | "remote-tarball";

  if (sourceOption === "remote") {
    targetSource = "remote-tarball";
  } else if (sourceDirRaw !== "") {
    if (!fs.existsSync(sourceDir)) {
      throw new Error(`[static-snapshot] STATIC_SOURCE_DIR does not exist: ${sourceDir}`);
    }
    targetSource = hasGitDir && !useWorktree ? "local-git" : "local-dir";
  } else if (sourceOption === "local") {
    targetSource = hasGitDir && !useWorktree ? "local-git" : "local-dir";
  } else {
    const matchesOrigin =
      localGitInfo !== null &&
      localGitInfo.owner !== "" &&
      localGitInfo.name !== "" &&
      localGitInfo.owner.toLowerCase() === owner.toLowerCase() &&
      localGitInfo.name.toLowerCase() === repo.toLowerCase();

    targetSource =
      hasGitDir && (matchesOrigin || (configuredOwner === "" && configuredRepo === ""))
        ? useWorktree
          ? "local-dir"
          : "local-git"
        : "remote-tarball";
  }

  const defaultBranch =
    configuredDefaultBranch !== ""
      ? configuredDefaultBranch
      : targetSource === "remote-tarball"
        ? (configuredBranches[0] ?? (await readRemoteDefaultBranch(owner, repo, tokens)))
        : (targetSource === "local-dir" ? localGitInfo?.checkoutBranch : localGitInfo?.branch) ||
          "main";
  const branches = configuredBranches.length > 0 ? configuredBranches : [defaultBranch];
  if (
    targetSource === "local-dir" &&
    (branches.length !== 1 ||
      (localGitInfo !== null && branches[0] !== localGitInfo.checkoutBranch))
  ) {
    throw new Error(
      "[static-snapshot] The local directory source can package only its checked-out branch.",
    );
  }

  const stage = createStaticSnapshotStage(rootDir);
  try {
    if (targetSource === "local-dir") {
      const sourceRoot = await fs.promises.realpath(sourceDir);
      for (const generated of [...previousOutputs, stage]) {
        const relative = path.relative(sourceRoot, fs.realpathSync(generated));
        if (relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`)) {
          excludePatterns.push(relative.split(path.sep).join("/"));
        }
      }
    }

    const generatedAt = new Date().toISOString();
    const snapshotVersion = randomUUID();
    const branchEntries = new Map<string, StaticBranchManifestEntry>();
    const usedBranchKeys = new Set<string>();

    for (const branch of branches) {
      const branchKey = toSafeBranchKey(branch);
      if (usedBranchKeys.has(branchKey)) {
        throw new Error(`[static-snapshot] Output path conflict for branch "${branch}".`);
      }
      usedBranchKeys.add(branchKey);
      const filesOutputDir = path.join(stage, "files", snapshotVersion, branchKey);
      const branchTreeFile = path.join(stage, "branches", snapshotVersion, branchKey, "tree.json");
      const treeUrlPath = `${staticBasePath}/branches/${snapshotVersion}/${branchKey}/tree.json`;

      const readerOptions = {
        branch,
        owner,
        repo,
        filesUrlPath: `${staticBasePath}/files/${snapshotVersion}/${branchKey}`,
        maxFileSize,
        remoteExtensions,
        excludePatterns,
        remoteRefStrategy,
        filesOutputDir,
      };

      let buildResult: BranchSnapshotBuildResult;
      if (targetSource === "local-git") {
        buildResult = await readLocalGitBranch(sourceDir, readerOptions);
      } else if (targetSource === "local-dir") {
        buildResult = await readLocalDirectoryBranch(sourceDir, readerOptions);
      } else {
        buildResult = await readRemoteTarballBranch(readerOptions, tokens);
      }

      const entries = synthesizeDirectoryEntries(buildResult.entries, owner, repo, branch);
      const treePayload: StaticBranchTreePayload = {
        version: 1,
        generatedAt,
        branch,
        branchKey,
        ...(buildResult.commitSha !== undefined ? { commitSha: buildResult.commitSha } : {}),
        entries,
      };

      await fs.promises.mkdir(path.dirname(branchTreeFile), { recursive: true });
      await fs.promises.writeFile(branchTreeFile, serializeJson(treePayload), "utf8");

      branchEntries.set(branch, {
        branchKey,
        ...(buildResult.commitSha !== undefined ? { commitSha: buildResult.commitSha } : {}),
        treePath: treeUrlPath,
        fileCount: buildResult.fileCount,
        bundledCount: buildResult.bundledCount,
        remoteCount: buildResult.remoteCount,
        lfsCount: buildResult.lfsCount,
        bundledBytes: buildResult.bundledBytes,
      });

      console.log(
        `[static-snapshot] ${branch} (${buildResult.sourceKind}): ${buildResult.fileCount.toString()} files ` +
          `(${buildResult.bundledCount.toString()} bundled [${formatBytes(buildResult.bundledBytes)}], ` +
          `${buildResult.remoteCount.toString()} remote, ${buildResult.lfsCount.toString()} lfs)`,
      );
    }

    const effectiveDefaultBranch = branches.includes(defaultBranch)
      ? defaultBranch
      : (branches[0] ?? defaultBranch);

    const manifest: StaticRepoManifest = {
      version: 1,
      generatedAt,
      source: targetSource,
      maxFileSize,
      repo: {
        owner,
        name: repo,
        defaultBranch: effectiveDefaultBranch,
      },
      branches: Object.fromEntries(branchEntries),
    };

    await fs.promises.writeFile(path.join(stage, "manifest.json"), serializeJson(manifest), "utf8");
    const outputDir = publishStaticSnapshot(publicDir, staticBasePath, stage, previousOutputs);
    console.log(`[static-snapshot] Generated manifest for ${owner}/${repo} -> ${outputDir}`);
  } finally {
    await fs.promises.rm(stage, { recursive: true, force: true });
  }
}

run().catch((error: unknown) => {
  console.error("[static-snapshot] Generation failed:", error);
  process.exit(1);
});
