import { readFileSync } from "fs";
import * as path from "path";
import { ENV_MAPPING } from "../../src/config/constants/index";

const MAX_PAT_NUMBER = 10;

export const normalizeEnvValue = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const normalizeBaseUrl = (value: string | undefined): string => {
  const trimmed = value?.trim() ?? "";

  if (trimmed === "" || trimmed === "/") {
    return "/";
  }

  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith("/") ? withLeadingSlash : `${withLeadingSlash}/`;
};

/**
 * Sync plain environment keys to their `VITE_` counterparts for Vite client exposure.
 * Skips syncing `GITHUB_PAT*` -> `VITE_GITHUB_PAT*` in production-like builds so server
 * tokens are never embedded into client bundles.
 */
export const applyEnvMappingForVite = (
  env: Record<string, string | undefined>,
  isProdLike: boolean,
): void => {
  const syncKey = (plainKey: string, viteKey: string) => {
    const plainValue = normalizeEnvValue(env[plainKey] ?? process.env[plainKey]);
    const viteValue = normalizeEnvValue(env[viteKey] ?? process.env[viteKey]);
    if (viteValue === undefined && plainValue !== undefined) {
      env[viteKey] = plainValue;
      process.env[viteKey] = plainValue;
    }
  };

  Object.entries(ENV_MAPPING).forEach(([plainKey, viteKey]) => {
    syncKey(plainKey, viteKey);
  });

  if (isProdLike) {
    return;
  }

  syncKey("GITHUB_PAT", "VITE_GITHUB_PAT");
  for (let index = 1; index <= MAX_PAT_NUMBER; index += 1) {
    syncKey(`GITHUB_PAT${index}`, `VITE_GITHUB_PAT${index}`);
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
