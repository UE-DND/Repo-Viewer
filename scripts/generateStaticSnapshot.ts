import { createHash, randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import { resolveStaticBuildConfig } from "../src/shared/repoConfig.ts";
import { toSafeBranchKey } from "../src/shared/staticSnapshot.ts";
import type { StaticRepoManifest, StaticTreeEntry } from "../src/types/github.ts";
import { formatFileSize } from "../src/utils/format/formatters.ts";
import {
  inferGitRepoInfo,
  readLocalDirectoryBranch,
  readLocalGitBranch,
  readRemoteDefaultBranch,
  readRemoteTarballBranch,
} from "./static/sources.ts";
import {
  createStaticSnapshotStage,
  findStaticSnapshotOutputs,
  publishStaticSnapshot,
  resolveStaticOutputPath,
} from "./static/output.ts";
import {
  collectTokens,
  encodePathSegments,
  loadEnvFiles,
  loadRepoViewerConfigFile,
  serializeJson,
} from "./utils/env.ts";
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
  for (const entry of fileEntries) {
    const segments = entry.path.split("/");
    for (let i = 1; i < segments.length; i += 1) {
      dirSet.add(segments.slice(0, i).join("/"));
    }
  }
  const encodedBranch = encodePathSegments(branch);
  const dirEntries: StaticTreeEntry[] = Array.from(dirSet, (dirPath) => ({
    name: dirPath.slice(dirPath.lastIndexOf("/") + 1),
    path: dirPath,
    type: "dir",
    sha: createHash("sha1").update(`dir:${dirPath}`).digest("hex"),
    htmlUrl: `https://github.com/${owner}/${repo}/tree/${encodedBranch}/${encodePathSegments(dirPath)}`,
  }));
  return [...dirEntries, ...fileEntries].sort((a, b) => a.path.localeCompare(b.path));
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

  let targetSource: "local-git" | "local-dir" | "remote-tarball";
  if (sourceSpec.mode === "remote") {
    targetSource = "remote-tarball";
  } else if (sourceSpec.mode === "local") {
    if (sourceDirRaw !== "" && !fs.existsSync(sourceDir)) {
      throw new Error(`[static-snapshot] STATIC_SOURCE directory does not exist: ${sourceDir}`);
    }
    targetSource = localGitInfo !== null && !sourceSpec.worktree ? "local-git" : "local-dir";
  } else {
    const matchesOrigin =
      localGitInfo !== null &&
      localGitInfo.owner.toLowerCase() === owner.toLowerCase() &&
      localGitInfo.name.toLowerCase() === repo.toLowerCase();
    targetSource =
      localGitInfo !== null && (matchesOrigin || configuredRepo === null)
        ? "local-git"
        : "remote-tarball";
  }

  const branch =
    configuredRepo?.branch ??
    (targetSource === "remote-tarball"
      ? await readRemoteDefaultBranch(owner, repo, tokens)
      : (targetSource === "local-dir" ? localGitInfo?.checkoutBranch : localGitInfo?.branch) ||
        "main");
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
    const readerOptions = {
      branch,
      owner,
      repo,
      filesUrlPath: `${staticBasePath}/files/${snapshotVersion}/${branchKey}`,
      maxFileSize: buildConfig.maxFileSize,
      remoteExtensions: new Set(buildConfig.remoteExtensions),
      excludePatterns,
      remoteRefStrategy: buildConfig.remoteRefStrategy,
      filesOutputDir: path.join(stage, "files", snapshotVersion, branchKey),
    };

    const buildResult =
      targetSource === "local-git"
        ? await readLocalGitBranch(sourceDir, readerOptions)
        : targetSource === "local-dir"
          ? await readLocalDirectoryBranch(sourceDir, readerOptions)
          : await readRemoteTarballBranch(readerOptions, tokens);

    const commitMetadata =
      buildResult.commitSha !== undefined ? { commitSha: buildResult.commitSha } : {};
    const branchTreeFile = path.join(stage, "branches", snapshotVersion, branchKey, "tree.json");
    await fs.promises.mkdir(path.dirname(branchTreeFile), { recursive: true });
    await fs.promises.writeFile(
      branchTreeFile,
      serializeJson({
        version: 1,
        generatedAt,
        branch,
        branchKey,
        ...commitMetadata,
        entries: synthesizeDirectoryEntries(buildResult.entries, owner, repo, branch),
      }),
      "utf8",
    );

    console.log(
      `[static-snapshot] ${branch} (${buildResult.sourceKind}): ${buildResult.fileCount} files ` +
        `(${buildResult.bundledCount} bundled [${formatFileSize(buildResult.bundledBytes)}], ` +
        `${buildResult.remoteCount} remote, ${buildResult.lfsCount} lfs)`,
    );

    const manifest: StaticRepoManifest = {
      version: 1,
      generatedAt,
      source: targetSource,
      maxFileSize: buildConfig.maxFileSize,
      repo: { owner, name: repo, defaultBranch: branch },
      branches: {
        [branch]: {
          branchKey,
          ...commitMetadata,
          treePath: `${staticBasePath}/branches/${snapshotVersion}/${branchKey}/tree.json`,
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
