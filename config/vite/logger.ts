import type * as http from "http";
import type { ProxyOptions } from "vite";

type ViteProxyServer = Parameters<NonNullable<ProxyOptions["configure"]>>[0];

const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  blue: "\x1b[34m",
  brightWhite: "\x1b[97m",
  gray: "\x1b[90m",
} as const;

export interface ViteLogger {
  log: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
}

const getTimestamp = (): string => new Date().toLocaleTimeString("zh-CN", { hour12: false });

const formatPrefix = (accentColor: string): string =>
  `${colors.dim}${getTimestamp()}${colors.reset} ${colors.bright}${accentColor}[vite]${colors.reset}`;

/** Create a conditional terminal logger for Vite dev/build hooks. */
export const createViteLogger = (developerMode: boolean): ViteLogger => ({
  log: (...args) => {
    if (developerMode) {
      // eslint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by developerMode
      console.log(formatPrefix(colors.cyan), ...args);
    }
  },
  warn: (...args) => {
    if (developerMode) {
      console.warn(formatPrefix(colors.yellow), ...args);
    }
  },
  error: (...args) => {
    if (developerMode) {
      console.error(formatPrefix(colors.red), ...args);
    }
  },
  info: (...args) => {
    if (developerMode) {
      // eslint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by developerMode
      console.info(formatPrefix(colors.blue), ...args);
    }
  },
});

export const viteLogColors = colors;

const decodeUrl = (url: string | undefined): string => {
  if (!url) {
    return "";
  }
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};

/** Attach request/response logging listeners to a Vite HTTP proxy instance. */
export const attachProxyLogging = (proxy: ViteProxyServer, logger: ViteLogger): void => {
  proxy.on("error", (err: Error) => {
    logger.error("proxy error", err);
  });

  proxy.on("proxyReq", (_proxyReq: http.ClientRequest, req: http.IncomingMessage) => {
    const method = req.method ?? "UNKNOWN";
    const methodColor =
      method === "GET" ? colors.green : method === "POST" ? colors.blue : colors.cyan;
    logger.log(
      `${methodColor}${method}${colors.reset}`,
      `${colors.gray}${decodeUrl(req.url)}${colors.reset}`,
    );
  });

  proxy.on("proxyRes", (proxyRes: http.IncomingMessage, req: http.IncomingMessage) => {
    const statusCode = proxyRes.statusCode ?? 0;
    const statusColor =
      statusCode >= 400 ? colors.red : statusCode >= 300 ? colors.yellow : colors.green;
    logger.log(
      `${statusColor}${String(statusCode)}${colors.reset}`,
      `${colors.gray}${decodeUrl(req.url)}${colors.reset}`,
    );
  });
};
