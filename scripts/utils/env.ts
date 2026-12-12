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
  const configPath = path.resolve(rootDir, REPO_VIEWER_CONFIG_FILENAME);
  let rawText: string;
  try {
    rawText = fs.readFileSync(configPath, "utf8");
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
    throw new Error(
      `[config] Failed to parse ${REPO_VIEWER_CONFIG_FILENAME}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return validateRepoViewerFileConfig(parsed);
};

export const collectTokens = (env: NodeJS.ProcessEnv = process.env): string[] =>
  parseTokenList(env["GITHUB_TOKEN"]);

export const encodePathSegments = (input: string): string =>
  input.split("/").map(encodeURIComponent).join("/");

export const serializeJson = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)
    .replace(/\u2028/gu, "\\u2028")
    .replace(/\u2029/gu, "\\u2029")}\n`;
