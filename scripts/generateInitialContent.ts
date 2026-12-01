import fs from "fs";
import path from "path";
import { CONFIG_DEFAULTS, resolveConfiguredRepoSpec } from "../src/shared/repoConfig.ts";
import { resolveRepoRoot } from "./utils/paths.ts";
import { collectTokens, loadEnvFiles, loadRepoViewerConfigFile } from "./utils/env.ts";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface InitialContentHydrationPayload {
  version: number;
  generatedAt: string;
  branch: string;
  repo: {
    owner: string;
    name: string;
  };
  directories: Array<{
    path: string;
    contents: JsonValue[];
  }>;
  files: Array<{
    path: string;
    downloadUrl?: string | null;
    sha?: string;
    content: string;
    encoding?: "utf-8" | "base64";
  }>;
  metadata?: Record<string, JsonValue>;
}

interface InitialContentManifest {
  version: number;
  generatedAt: string;
  repo: {
    owner: string;
    name: string;
  };
  branches: Record<
    string,
    {
      payloadPath: string;
    }
  >;
}

const rootDir = resolveRepoRoot(import.meta.url);
const outputDir = path.join(rootDir, "public", "initial-content");
const manifestOutputPath = path.join(outputDir, "manifest.json");

if (process.argv[2] !== "--vite-env") {
  loadEnvFiles(rootDir);
}

const fileConfig = loadRepoViewerConfigFile(rootDir);
const configuredRepo = resolveConfiguredRepoSpec(process.env, fileConfig);
const owner = configuredRepo?.owner ?? "";
const repo = configuredRepo?.name ?? "";
const branch = configuredRepo?.branch ?? CONFIG_DEFAULTS.OMITTED_BRANCH_FALLBACK;
const tokens = collectTokens();

const buildHeaders = (token: string, accept: string): Record<string, string> => {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "Repo-Viewer",
  };

  if (token.length > 0) {
    headers.Authorization = `token ${token}`;
  }

  return headers;
};

const fetchWithTokens = async (url: string, accept: string): Promise<Response> => {
  const candidates = tokens.length > 0 ? tokens : [""];
  let lastResponse: Response | null = null;

  for (const token of candidates) {
    const response = await fetch(url, {
      method: "GET",
      headers: buildHeaders(token, accept),
    });
    lastResponse = response;

    if (response.status !== 401 && response.status !== 403) {
      return response;
    }
  }

  if (lastResponse === null) {
    throw new Error("No response received");
  }

  return lastResponse;
};

const fetchJson = async <T>(url: string): Promise<T> => {
  const response = await fetchWithTokens(url, "application/vnd.github.v3+json");
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
};

const fetchText = async (url: string): Promise<string> => {
  const response = await fetchWithTokens(url, "application/vnd.github.v3.raw");
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }
  return response.text();
};

const encodePathSegments = (input: string): string =>
  input
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const readString = (record: Record<string, unknown>, key: string): string => {
  const value = record[key];
  return typeof value === "string" ? value : "";
};

const readOptionalString = (record: Record<string, unknown>, key: string): string | null => {
  const value = record[key];
  return typeof value === "string" ? value : null;
};

const serializeJson = (
  value: JsonValue | InitialContentHydrationPayload | InitialContentManifest,
): string =>
  `${JSON.stringify(value, null, 2)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")}\n`;

const buildManifest = (
  repoOwner: string,
  repoName: string,
  generatedAt: string,
  branchEntries: InitialContentManifest["branches"],
): InitialContentManifest => ({
  version: 1,
  generatedAt,
  repo: {
    owner: repoOwner,
    name: repoName,
  },
  branches: branchEntries,
});

const writeOutput = async (payload: InitialContentHydrationPayload | null): Promise<void> => {
  await fs.promises.rm(outputDir, { recursive: true, force: true });
  await fs.promises.mkdir(outputDir, { recursive: true });

  const generatedAt = new Date().toISOString();
  const manifest = buildManifest(owner, repo, generatedAt, {});

  if (payload !== null) {
    const payloadFileName = `${encodeURIComponent(payload.branch)}.json`;
    const payloadPath = path.join(outputDir, payloadFileName);
    const payloadUrlPath = `/initial-content/${payloadFileName}`;

    payload.generatedAt = generatedAt;
    manifest.generatedAt = generatedAt;
    manifest.branches[payload.branch] = {
      payloadPath: payloadUrlPath,
    };

    await fs.promises.writeFile(payloadPath, serializeJson(payload), "utf8");
  }

  await fs.promises.writeFile(manifestOutputPath, serializeJson(manifest), "utf8");
};

const run = async (): Promise<void> => {
  if (owner.length === 0 || repo.length === 0) {
    console.warn("[hydration] Missing GITHUB_REPO, writing null payload.");
    await writeOutput(null);
    return;
  }

  try {
    const contentsUrl = `https://api.github.com/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(branch)}`;
    const contents = await fetchJson<unknown>(contentsUrl);

    if (!Array.isArray(contents)) {
      console.warn("[hydration] Unexpected contents response, writing null payload.");
      await writeOutput(null);
      return;
    }

    const contentItems = contents.filter(isRecord);
    const readmeItem = contentItems.find((item) => {
      const type = readString(item, "type");
      const name = readString(item, "name");
      if (type !== "file" || name.length === 0) {
        return false;
      }
      const lower = name.toLowerCase();
      return lower.includes("readme") && lower.endsWith(".md");
    });

    let readmeContent: string | null = null;
    let readmePath = "";
    let readmeSha = "";
    let readmeDownloadUrl: string | null = null;

    if (readmeItem) {
      readmePath = readString(readmeItem, "path");
      readmeSha = readString(readmeItem, "sha");
      readmeDownloadUrl = readOptionalString(readmeItem, "download_url");

      if (readmePath.length > 0) {
        const readmeApiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodePathSegments(readmePath)}?ref=${encodeURIComponent(branch)}`;
        try {
          readmeContent = await fetchText(readmeApiUrl);
        } catch (error) {
          console.warn("[hydration] README fetch failed, skipping.", error);
        }
      }
    }

    const payload: InitialContentHydrationPayload = {
      version: 1,
      generatedAt: "",
      branch,
      repo: {
        owner,
        name: repo,
      },
      directories: [
        {
          path: "",
          contents: contents as JsonValue[],
        },
      ],
      files:
        readmeContent && readmePath.length > 0
          ? [
              {
                path: readmePath,
                downloadUrl: readmeDownloadUrl,
                sha: readmeSha,
                content: readmeContent,
                encoding: "utf-8",
              },
            ]
          : [],
      metadata: {
        allowReadmeHydration: true,
        readmePath,
        readmeSha,
      },
    };

    await writeOutput(payload);
    console.log("[hydration] Initial content generated.");
  } catch (error) {
    console.warn("[hydration] Generation failed, writing null payload.", error);
    await writeOutput(null);
  }
};

void run();
