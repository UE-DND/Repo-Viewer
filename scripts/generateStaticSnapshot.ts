import { createHash, randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import { resolveStaticBuildConfig } from "../src/shared/repoConfig.ts";
import { toSafeBranchKey } from "../src/shared/staticSnapshot.ts";
import type {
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
} from "./static/sources.ts";
import {
  createStaticSnapshotStage,
  findStaticSnapshotOutputs,
  publishStaticSnapshot,
  resolveStaticOutputPath,
} from "./static/output.ts";
import { collectTokens, loadEnvFiles, loadRepoViewerConfigFile } from "./utils/env.ts";
import { resolveRepoRoot } from "./utils/paths.ts";

const rootDir = resolveRepoRoot(import.meta.url);
if (process.argv[2] !== "--vite-env") {
  loadEnvFiles(rootDir);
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
  const fileConfig = loadRepoViewerConfigFile(rootDir);
  const buildConfig = resolveStaticBuildConfig({ env: process.env, fileConfig });

  const staticBasePath = resolveStaticOutputPath(buildConfig.staticBasePath);
  const publicDir = path.join(rootDir, "public");
  const previousOutputs = findStaticSnapshotOutputs(publicDir);

  const sourceSpec = buildConfig.source;
  const sourceDirRaw = sourceSpec.mode === "local" ? (sourceSpec.dir ?? "") : "";
  const sourceDir = sourceDirRaw !== "" ? path.resolve(rootDir, sourceDirRaw) : rootDir;
  const useWorktree = sourceSpec.mode === "local" && sourceSpec.worktree;
  const maxFileSize = buildConfig.maxFileSize;
  const remoteRefStrategy = buildConfig.remoteRefStrategy;
  const remoteExtensions = new Set(buildConfig.remoteExtensions);
  const excludePatterns = [...buildConfig.excludePatterns];
  const tokens = collectTokens();

  const localGitInfo = await inferGitRepoInfo(sourceDir);
  const configuredRepo = buildConfig.repo;

  const owner = configuredRepo?.owner ?? localGitInfo?.owner ?? "";
  const repo = configuredRepo?.name ?? localGitInfo?.name ?? "";
  if (owner === "" || repo === "") {
    throw new Error(
      "[static-snapshot] Missing GITHUB_REPO (and unable to infer from git origin). Set GITHUB_REPO=owner/repo or repo in repo-viewer.config.json.",
    );
  }

  const hasGitDir = localGitInfo !== null;
  let targetSource: "local-git" | "local-dir" | "remote-tarball";

  if (sourceSpec.mode === "remote") {
    targetSource = "remote-tarball";
  } else if (sourceSpec.mode === "local") {
    if (sourceDirRaw !== "" && !fs.existsSync(sourceDir)) {
      throw new Error(`[static-snapshot] STATIC_SOURCE directory does not exist: ${sourceDir}`);
    }
    targetSource = hasGitDir && !useWorktree ? "local-git" : "local-dir";
  } else {
    const matchesOrigin =
      localGitInfo !== null &&
      localGitInfo.owner !== "" &&
      localGitInfo.name !== "" &&
      localGitInfo.owner.toLowerCase() === owner.toLowerCase() &&
      localGitInfo.name.toLowerCase() === repo.toLowerCase();

    targetSource =
      hasGitDir && (matchesOrigin || configuredRepo === null) ? "local-git" : "remote-tarball";
  }

  const configuredBranch = configuredRepo?.branch ?? "";
  const branch =
    configuredBranch !== ""
      ? configuredBranch
      : targetSource === "remote-tarball"
        ? await readRemoteDefaultBranch(owner, repo, tokens)
        : (targetSource === "local-dir" ? localGitInfo?.checkoutBranch : localGitInfo?.branch) ||
          "main";
  if (
    targetSource === "local-dir" &&
    localGitInfo !== null &&
    branch !== localGitInfo.checkoutBranch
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
    const branchKey = toSafeBranchKey(branch);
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
    const commitMetadata =
      buildResult.commitSha !== undefined ? { commitSha: buildResult.commitSha } : {};
    const treePayload: StaticBranchTreePayload = {
      version: 1,
      generatedAt,
      branch,
      branchKey,
      ...commitMetadata,
      entries,
    };

    await fs.promises.mkdir(path.dirname(branchTreeFile), { recursive: true });
    await fs.promises.writeFile(branchTreeFile, serializeJson(treePayload), "utf8");

    console.log(
      `[static-snapshot] ${branch} (${buildResult.sourceKind}): ${buildResult.fileCount.toString()} files ` +
        `(${buildResult.bundledCount.toString()} bundled [${formatBytes(buildResult.bundledBytes)}], ` +
        `${buildResult.remoteCount.toString()} remote, ${buildResult.lfsCount.toString()} lfs)`,
    );

    const manifest: StaticRepoManifest = {
      version: 1,
      generatedAt,
      source: targetSource,
      maxFileSize,
      repo: {
        owner,
        name: repo,
        defaultBranch: branch,
      },
      branches: {
        [branch]: {
          branchKey,
          ...commitMetadata,
          treePath: treeUrlPath,
          fileCount: buildResult.fileCount,
          bundledCount: buildResult.bundledCount,
          remoteCount: buildResult.remoteCount,
          lfsCount: buildResult.lfsCount,
          bundledBytes: buildResult.bundledBytes,
        },
      },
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
