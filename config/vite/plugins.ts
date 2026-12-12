import { spawn } from "child_process";
import { rmSync, writeFileSync } from "fs";
import type * as http from "http";
import * as path from "path";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { Connect, Plugin } from "vite";
import { loadEnv } from "vite-plus";
import { findStaticSnapshotOutputs } from "../../scripts/static/output";
import { REPO_VIEWER_CONFIG_FILENAME } from "../../src/shared/repoConfig";
import { generate404Html } from "../../src/shared/spaRedirect";
import { viteLogColors, type ViteLogger } from "./logger";

const escapeHtml = (v: string): string =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const createHtmlMetadataPlugin = ({
  siteTitle,
  siteDescription,
  siteKeywords,
}: {
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
}): Plugin => ({
  name: "inject-html-metadata",
  transformIndexHtml: {
    order: "pre",
    handler: (html) =>
      html
        .replaceAll("__SITE_TITLE__", escapeHtml(siteTitle))
        .replaceAll("__SITE_DESCRIPTION__", escapeHtml(siteDescription))
        .replaceAll("__SITE_KEYWORDS__", escapeHtml(siteKeywords)),
  },
});

const runNodeScript = (
  rootDir: string,
  scriptPath: string,
  label: string,
  env: NodeJS.ProcessEnv,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.resolve(rootDir, scriptPath), "--vite-env"], {
      cwd: rootDir,
      env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${label} exited with code ${code ?? "unknown"}`)),
    );
  });

export const createBuildArtifactsPlugin = (
  rootDir: string,
  logger: ViteLogger,
  dataMode: "api" | "static",
): Plugin => {
  let task: Promise<void> | null = null;
  let buildEnv = process.env;

  const ensure = (): Promise<void> =>
    (task ??= (async () => {
      logger.info(`Generating build-time artifacts (dataMode=${dataMode})`);
      rmSync(path.join(rootDir, "public", "pwa"), { recursive: true, force: true });
      if (dataMode === "static") {
        rmSync(path.join(rootDir, "public", "initial-content"), { recursive: true, force: true });
        await runNodeScript(
          rootDir,
          "scripts/generateStaticSnapshot.ts",
          "generateStaticSnapshot",
          buildEnv,
        );
        return;
      }
      for (const output of findStaticSnapshotOutputs(path.join(rootDir, "public"))) {
        rmSync(output, { recursive: true, force: true });
      }
      await runNodeScript(
        rootDir,
        "scripts/generateInitialContent.ts",
        "generateInitialContent",
        buildEnv,
      );
    })());

  return {
    name: "repo-build-artifacts",
    configResolved(config) {
      buildEnv = { ...process.env, ...loadEnv(config.mode, config.envDir, "") };
    },
    buildStart: ensure,
    configureServer: ensure,
  };
};

export const createStaticHostingPlugin = (
  rootDir: string,
  baseUrl: string,
  siteTitle: string,
): Plugin => {
  let outDir: string;
  return {
    name: "static-hosting-artifacts",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(rootDir, config.build.outDir);
    },
    writeBundle() {
      writeFileSync(path.join(outDir, "404.html"), generate404Html(baseUrl, siteTitle), "utf-8");
      writeFileSync(path.join(outDir, ".nojekyll"), "", "utf-8");
    },
  };
};

function parseQueryParams(rawUrl: string): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of new URL(rawUrl, "http://localhost").searchParams) {
    const prev = query[key];
    query[key] =
      prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  }
  return query;
}

function createVercelResponseShim(res: http.ServerResponse): VercelResponse {
  const shim = {
    status(code: number) {
      res.statusCode = code;
      return shim;
    },
    json(data: unknown) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
      return shim;
    },
    send(data: unknown) {
      res.end(Buffer.isBuffer(data) || typeof data === "string" ? data : String(data));
      return shim;
    },
    setHeader(name: string, value: string | number) {
      res.setHeader(name, value);
      return shim;
    },
  };
  return shim as unknown as VercelResponse;
}

export const createConfigWatchPlugin = (rootDir: string, logger: ViteLogger): Plugin => {
  const configPath = path.resolve(rootDir, REPO_VIEWER_CONFIG_FILENAME);
  return {
    name: "repo-viewer-config-watch",
    configureServer(server) {
      server.watcher.add(configPath);
      const onChange = (changedPath: string) => {
        if (path.resolve(changedPath) === configPath) {
          logger.info(`${REPO_VIEWER_CONFIG_FILENAME} changed, restarting Vite server...`);
          void server.restart();
        }
      };
      for (const evt of ["change", "add", "unlink"] as const) {
        server.watcher.on(evt, onChange);
      }
    },
  };
};

export const createVercelApiHandlerPlugin = (logger: ViteLogger): Plugin => {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const requestUrl = req.url;
    if (!requestUrl?.startsWith("/api/github")) {
      next();
      return;
    }
    void (async () => {
      try {
        logger.log(
          `${viteLogColors.brightWhite}Processing API request:${viteLogColors.reset}`,
          `${viteLogColors.gray}${decodeURIComponent(requestUrl)}${viteLogColors.reset}`,
        );
        const { default: handler } = await import("../../api/github");
        const vercelReq = {
          query: parseQueryParams(requestUrl),
          body: undefined,
          headers: req.headers,
          method: req.method,
        } as unknown as VercelRequest;
        await handler(vercelReq, createVercelResponseShim(res));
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
    })();
  };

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
