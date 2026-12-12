import { getGithubConfig } from "@/config";
import type { InitialContentHydrationPayload } from "@/types";
import { logger } from "@/utils/logging/logger";
import { buildAbsoluteAppUrl } from "@/utils/routing/basePath";

interface InitialContentManifest {
  version: number;
  generatedAt: string;
  repo: { owner: string; name: string };
  branches: Record<string, { payloadPath: string }>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const hasValidRepoHeader = (v: Record<string, unknown>): boolean =>
  typeof v["version"] === "number" &&
  typeof v["generatedAt"] === "string" &&
  isRecord(v["repo"]) &&
  typeof v["repo"]["owner"] === "string" &&
  typeof v["repo"]["name"] === "string";

const isInitialContentManifest = (v: unknown): v is InitialContentManifest =>
  isRecord(v) &&
  hasValidRepoHeader(v) &&
  isRecord(v["branches"]) &&
  Object.values(v["branches"]).every((e) => isRecord(e) && typeof e["payloadPath"] === "string");

const isInitialContentPayload = (v: unknown): v is InitialContentHydrationPayload =>
  isRecord(v) &&
  hasValidRepoHeader(v) &&
  typeof v["branch"] === "string" &&
  Array.isArray(v["directories"]) &&
  Array.isArray(v["files"]) &&
  v["directories"].every(
    (d) => isRecord(d) && typeof d["path"] === "string" && Array.isArray(d["contents"]),
  );

async function fetchValidatedJson<T>(
  path: string,
  guard: (v: unknown) => v is T,
  label: string,
  signal?: AbortSignal,
): Promise<T | null> {
  try {
    const response = await fetch(buildAbsoluteAppUrl(path), {
      method: "GET",
      signal: signal ?? null,
    });
    if (response.status === 404) {
      logger.debug(`[InitialContent] ${label} not found, skipping preload.`);
      return null;
    }
    if (!response.ok) {
      logger.warn(`[InitialContent] Failed to fetch ${label}: ${response.status}`);
      return null;
    }
    const data: unknown = await response.json();
    if (!guard(data)) {
      logger.warn(`[InitialContent] ${label} validation failed.`);
      return null;
    }
    return data;
  } catch (error) {
    logger.warn(
      `[InitialContent] ${label} fetch failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

export async function loadInitialContentPayload(
  signal?: AbortSignal,
): Promise<InitialContentHydrationPayload | null> {
  const { repoOwner, repoName, repoBranch } = getGithubConfig();
  const matchesRepo = (repo: { owner: string; name: string }): boolean =>
    repo.owner.toLowerCase() === repoOwner.toLowerCase() &&
    repo.name.toLowerCase() === repoName.toLowerCase();

  const manifest = await fetchValidatedJson(
    "/initial-content/manifest.json",
    isInitialContentManifest,
    "Manifest",
    signal,
  );
  if (manifest === null) {
    return null;
  }
  if (!matchesRepo(manifest.repo)) {
    logger.warn("[InitialContent] Manifest repo mismatch, skipping preload.");
    return null;
  }

  const entry = manifest.branches[repoBranch];
  if (entry === undefined) {
    return null;
  }

  const payload = await fetchValidatedJson(
    entry.payloadPath,
    isInitialContentPayload,
    "Payload",
    signal,
  );
  if (payload === null) {
    return null;
  }
  if (payload.branch !== repoBranch || !matchesRepo(payload.repo)) {
    logger.warn("[InitialContent] Payload repo or branch mismatch, skipping preload.");
    return null;
  }
  return payload;
}
