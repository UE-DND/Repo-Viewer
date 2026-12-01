import { readFileSync } from "fs";
import * as path from "path";
import {
  REPO_VIEWER_CONFIG_FILENAME,
  validateRepoViewerFileConfig,
  type RepoViewerFileConfig,
} from "../../src/shared/repoConfig";

/**
 * Loads and validates optional `repo-viewer.config.json` from the repository root.
 * Returns `null` when the file does not exist; throws on invalid JSON or schema errors.
 */
export const loadRepoViewerConfigFile = (rootDir: string): RepoViewerFileConfig | null => {
  const configPath = path.resolve(rootDir, REPO_VIEWER_CONFIG_FILENAME);
  let rawText: string;
  try {
    rawText = readFileSync(configPath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`[config] Failed to parse ${REPO_VIEWER_CONFIG_FILENAME}: ${message}`);
  }

  return validateRepoViewerFileConfig(parsed);
};

/**
 * Populates Node `process.env` from loaded `.env` entries for local dev/preview
 * middleware (`/api/github`) without overriding explicit shell variables and
 * without exposing any keys to client `import.meta.env`.
 */
export const applyDevServerProcessEnv = (env: Record<string, string | undefined>): void => {
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined && value !== undefined) {
      process.env[key] = value;
    }
  }
};

export const getPackageVersion = (rootDir: string): string => {
  try {
    const packagePath = path.resolve(rootDir, "package.json");
    const packageJson = JSON.parse(readFileSync(packagePath, "utf-8")) as { version?: unknown };
    return typeof packageJson.version === "string" ? packageJson.version : "1.0.0";
  } catch (error) {
    console.warn("Failed to read package.json version:", error);
    return "1.0.0";
  }
};
