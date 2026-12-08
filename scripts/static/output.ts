import fs from "node:fs";
import path from "node:path";

const SNAPSHOT_MARKER = ".repo-viewer-static-snapshot";
const MARKER_CONTENT = "repo-viewer-static-snapshot-v1\n";
const RESERVED_PATHS = new Set(["api", "assets", "initial-content", "pwa"]);

export function resolveStaticOutputPath(raw: string): string {
  const trimmed = raw.trim();
  const mount =
    trimmed === "" || trimmed === "/" ? "static-repo" : trimmed.replace(/^\/|\/$/gu, "");
  const segments = mount.split("/");
  if (
    segments.some(
      (segment) => !/^[A-Za-z0-9_-](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?$/u.test(segment),
    ) ||
    RESERVED_PATHS.has(segments[0]?.toLowerCase() ?? "")
  ) {
    throw new Error(`Invalid STATIC_BASE_PATH: ${raw}. Select a dedicated URL path for snapshots.`);
  }
  return `/${mount}`;
}

function ensureDirectory(dir: string): void {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (stat !== undefined && !stat.isDirectory()) {
    throw new Error(`Snapshot directory must be a physical directory: ${dir}`);
  }
  if (stat === undefined) {
    fs.mkdirSync(dir);
  }
}

function isDirectory(dir: string): boolean {
  return fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;
}

function isFile(file: string): boolean {
  return fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() === true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLegacySnapshotDirectory(dir: string, mount: string): boolean {
  const entries = fs.readdirSync(dir);
  if (entries.some((name) => !["manifest.json", "branches", "files"].includes(name))) {
    return false;
  }
  const manifestPath = path.join(dir, "manifest.json");
  if (!isFile(manifestPath) || !isDirectory(path.join(dir, "branches"))) {
    return false;
  }
  try {
    const manifest: unknown = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (
      !isRecord(manifest) ||
      manifest["version"] !== 1 ||
      typeof manifest["generatedAt"] !== "string" ||
      !["local-git", "local-dir", "remote-tarball"].includes(String(manifest["source"])) ||
      !isRecord(manifest["repo"]) ||
      !isRecord(manifest["branches"])
    ) {
      return false;
    }
    const branches = Object.entries(manifest["branches"]);
    return (
      branches.length > 0 &&
      branches.every(([branch, entry]) => {
        if (!isRecord(entry) || typeof entry["branchKey"] !== "string") {
          return false;
        }
        const key = entry["branchKey"];
        if (
          !/^[A-Za-z0-9._-]+$/u.test(key) ||
          key === "." ||
          key === ".." ||
          entry["treePath"] !== `${mount}/branches/${key}/tree.json`
        ) {
          return false;
        }
        const branchDir = path.join(dir, "branches", key);
        const treePath = path.join(branchDir, "tree.json");
        if (!isDirectory(branchDir) || !isFile(treePath)) {
          return false;
        }
        const tree: unknown = JSON.parse(fs.readFileSync(treePath, "utf8"));
        return (
          isRecord(tree) &&
          tree["version"] === 1 &&
          tree["branch"] === branch &&
          tree["branchKey"] === key &&
          tree["generatedAt"] === manifest["generatedAt"] &&
          Array.isArray(tree["entries"])
        );
      })
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      return false;
    }
    throw error;
  }
}

export function findStaticSnapshotOutputs(publicDir: string): string[] {
  if (fs.lstatSync(publicDir, { throwIfNoEntry: false }) === undefined) {
    return [];
  }
  ensureDirectory(publicDir);
  const outputs: string[] = [];
  function visit(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }
      const child = path.join(dir, entry.name);
      const marker = path.join(child, SNAPSHOT_MARKER);
      const mount = `/${path.relative(publicDir, child).split(path.sep).join("/")}`;
      if (
        (isFile(marker) && fs.readFileSync(marker, "utf8") === MARKER_CONTENT) ||
        isLegacySnapshotDirectory(child, mount)
      ) {
        outputs.push(child);
      } else {
        visit(child);
      }
    }
  }
  visit(publicDir);
  return outputs;
}

export function publishStaticSnapshot(
  publicDir: string,
  mount: string,
  stage: string,
  previousOutputs: readonly string[],
): string {
  const segments = resolveStaticOutputPath(mount).slice(1).split("/");
  const outputDir = path.join(publicDir, ...segments);
  ensureDirectory(publicDir);
  let current = publicDir;
  for (const segment of segments) {
    current = path.join(current, segment);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (
      stat !== undefined &&
      (!stat.isDirectory() || (current === outputDir && !previousOutputs.includes(current)))
    ) {
      throw new Error(`Snapshot output would overwrite an existing path: ${outputDir}`);
    }
  }
  for (const previous of previousOutputs) {
    fs.rmSync(previous, { recursive: true });
  }
  current = publicDir;
  for (const segment of segments.slice(0, -1)) {
    current = path.join(current, segment);
    ensureDirectory(current);
  }
  fs.writeFileSync(path.join(stage, SNAPSHOT_MARKER), MARKER_CONTENT);
  fs.renameSync(stage, outputDir);
  return outputDir;
}

export function createStaticSnapshotStage(rootDir: string): string {
  const stageRoot = path.join(rootDir, ".vite");
  ensureDirectory(stageRoot);
  return fs.mkdtempSync(path.join(stageRoot, "static-snapshot-"));
}
