import { spawn } from "child_process";
import { existsSync, rmSync, writeFileSync } from "fs";
import type * as http from "http";
import * as path from "path";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { Connect, Plugin } from "vite";
import { loadEnv } from "vite-plus";
import { findStaticSnapshotOutputs } from "../../scripts/static/output";
import { REPO_VIEWER_CONFIG_FILENAME } from "../../src/shared/repoConfig";
import { generate404Html } from "../../src/shared/spaRedirect";
import { viteLogColors, type ViteLogger } from "./logger";

export interface HtmlMetadataOptions {
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const createHtmlMetadataPlugin = ({
  siteTitle,
  siteDescription,
  siteKeywords,
}: HtmlMetadataOptions): Plugin => ({
  name: "inject-html-metadata",
  transformIndexHtml: {
    order: "pre",
    handler(html: string) {
      return html
        .replaceAll("__SITE_TITLE__", escapeHtml(siteTitle))
        .replaceAll("__SITE_DESCRIPTION__", escapeHtml(siteDescription))
        .replaceAll("__SITE_KEYWORDS__", escapeHtml(siteKeywords));
    },
  },
});

const runNodeCommand = (
  rootDir: string,
  args: string[],
  label: string,
  env: NodeJS.ProcessEnv,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: rootDir,
      env,
      stdio: "inherit",
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${label} exited with code ${String(code ?? "unknown")}`));
    });
  });

const generateBuildArtifacts = async (
  rootDir: string,
  logger: ViteLogger,
  dataMode: "api" | "static",
  env: NodeJS.ProcessEnv,
): Promise<void> => {
  logger.info(`Generating build-time artifacts (dataMode=${dataMode})`);
  rmSync(path.join(rootDir, "public", "pwa"), { recursive: true, force: true });

  if (dataMode === "static") {
    rmSync(path.join(rootDir, "public", "initial-content"), { recursive: true, force: true });
    await runNodeCommand(
      rootDir,
      [path.resolve(rootDir, "scripts/generateStaticSnapshot.ts"), "--vite-env"],
      "generateStaticSnapshot",
      env,
    );
    return;
  }

  for (const output of findStaticSnapshotOutputs(path.join(rootDir, "public"))) {
    rmSync(output, { recursive: true, force: true });
  }
  await runNodeCommand(
    rootDir,
    [path.resolve(rootDir, "scripts/generateInitialContent.ts"), "--vite-env"],
    "generateInitialContent",
    env,
  );
};

/** Generate data artifacts once per server/build lifecycle. */
export const createBuildArtifactsPlugin = (
  rootDir: string,
  logger: ViteLogger,
  dataMode: "api" | "static",
): Plugin => {
  let artifactTask: Promise<void> | null = null;
  let buildEnv = process.env;

  const ensureBuildArtifacts = (): Promise<void> => {
    if (process.env.VITEST === "true") {
      return Promise.resolve();
    }

    artifactTask ??= generateBuildArtifacts(rootDir, logger, dataMode, buildEnv);
    return artifactTask;
  };

  return {
    name: "repo-build-artifacts",
    configResolved(config) {
      buildEnv = { ...process.env, ...loadEnv(config.mode, config.envDir, "") };
    },
    async buildStart() {
      await ensureBuildArtifacts();
    },
    async configureServer() {
      await ensureBuildArtifacts();
    },
  };
};

/** Emit `404.html` SPA fallback and `.nojekyll` for pure static hosting (e.g. GitHub Pages). */
export const createStaticHostingPlugin = (
  rootDir: string,
  baseUrl: string,
  siteTitle: string,
): Plugin => {
  let outDir = path.resolve(rootDir, "dist");

  return {
    name: "static-hosting-artifacts",
    apply: "build",
    configResolved(resolvedConfig) {
      outDir = path.resolve(rootDir, resolvedConfig.build.outDir);
    },
    closeBundle() {
      if (!existsSync(outDir)) {
        return;
      }

      writeFileSync(path.join(outDir, "404.html"), generate404Html(baseUrl, siteTitle), "utf-8");
      writeFileSync(path.join(outDir, ".nojekyll"), "", "utf-8");
    },
  };
};

const parseQueryParams = (rawUrl: string): Record<string, string | string[]> => {
  const queryIndex = rawUrl.indexOf("?");
  if (queryIndex === -1) {
    return {};
  }

  const query: Record<string, string | string[]> = {};
  const params = new URLSearchParams(rawUrl.slice(queryIndex + 1));
  params.forEach((value, key) => {
    const existing = query[key];
    if (existing !== undefined) {
      query[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
    } else {
      query[key] = value;
    }
  });
  return query;
};

interface VercelApiShim {
  status: (code: number) => VercelApiShim;
  json: (data: unknown) => VercelApiShim;
  send: (data: unknown) => VercelApiShim;
  setHeader: (name: string, value: string | number) => VercelApiShim;
}

const createVercelResponseShim = (res: http.ServerResponse): VercelResponse => {
  const shim: VercelApiShim = {
    status: (code) => {
      res.statusCode = code;
      return shim;
    },
    json: (data) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
      return shim;
    },
    send: (data) => {
      if (Buffer.isBuffer(data) || typeof data === "string") {
        res.end(data);
      } else {
        res.end(String(data));
      }
      return shim;
    },
    setHeader: (name, value) => {
      res.setHeader(name, value);
      return shim;
    },
  };

  return shim as unknown as VercelResponse;
};

const createGithubApiMiddleware =
  (logger: ViteLogger): Connect.NextHandleFunction =>
  async (req, res, next) => {
    const requestUrl = req.url;
    if (!requestUrl?.startsWith("/api/github")) {
      next();
      return;
    }

    try {
      logger.log(
        `${viteLogColors.brightWhite}Processing API request:${viteLogColors.reset}`,
        `${viteLogColors.gray}${decodeURIComponent(requestUrl)}${viteLogColors.reset}`,
      );

      const module = (await import("../../api/github")) as {
        default: (req: VercelRequest, res: VercelResponse) => Promise<void>;
      };

      const vercelReq = {
        query: parseQueryParams(requestUrl),
        body: undefined,
        headers: req.headers,
        method: req.method,
      } as unknown as VercelRequest;

      await module.default(vercelReq, createVercelResponseShim(res));
      logger.log(`${viteLogColors.green}API request completed${viteLogColors.reset}`);
    } catch (error) {
      logger.error(`${viteLogColors.red}API handler error:${viteLogColors.reset}`, error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            error: "Internal server error",
            message: error instanceof Error ? error.message : "Unknown error",
          }),
        );
      }
    }
  };

/** Restart Vite dev server when `repo-viewer.config.json` changes. */
export const createConfigWatchPlugin = (rootDir: string, logger: ViteLogger): Plugin => {
  const configPath = path.resolve(rootDir, REPO_VIEWER_CONFIG_FILENAME);

  return {
    name: "repo-viewer-config-watch",
    configureServer(server) {
      server.watcher.add(configPath);
      const handleConfigChange = (changedPath: string): void => {
        if (path.resolve(changedPath) === configPath) {
          logger.info(`${REPO_VIEWER_CONFIG_FILENAME} changed, restarting Vite server...`);
          void server.restart();
        }
      };
      server.watcher.on("change", handleConfigChange);
      server.watcher.on("add", handleConfigChange);
      server.watcher.on("unlink", handleConfigChange);
    },
  };
};

/** Mount the `/api/github` Vercel handler in Vite dev and preview servers. */
export const createVercelApiHandlerPlugin = (logger: ViteLogger): Plugin => {
  const middleware = createGithubApiMiddleware(logger);

  return {
    name: "vercel-api-handler",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
};
