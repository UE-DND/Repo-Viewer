import fs from "fs";
import path from "path";
import * as dotenv from "dotenv";
import {
  parseTokenList,
  REPO_VIEWER_CONFIG_FILENAME,
  validateRepoViewerFileConfig,
  type RepoViewerFileConfig,
} from "../../src/shared/repoConfig.ts";

const DEFAULT_ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"];

export const loadEnvFiles = (rootDir: string, files: string[] = DEFAULT_ENV_FILES): void => {
  const fileEnv: Record<string, string> = {};
  for (const fileName of files) {
    const fullPath = path.join(rootDir, fileName);
    if (fs.existsSync(fullPath)) {
      Object.assign(fileEnv, dotenv.parse(fs.readFileSync(fullPath)));
    }
  }
  for (const [key, value] of Object.entries(fileEnv)) {
    process.env[key] ??= value;
  }
};

export const loadRepoViewerConfigFile = (rootDir: string): RepoViewerFileConfig | null => {
  const configPath = path.join(rootDir, REPO_VIEWER_CONFIG_FILENAME);
  if (!fs.existsSync(configPath)) {
    return null;
  }

  const rawText = fs.readFileSync(configPath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`[config] Failed to parse ${REPO_VIEWER_CONFIG_FILENAME}: ${message}`);
  }

  return validateRepoViewerFileConfig(parsed);
};

export const collectTokens = (env: NodeJS.ProcessEnv = process.env): string[] =>
  parseTokenList(env["GITHUB_TOKEN"]);
