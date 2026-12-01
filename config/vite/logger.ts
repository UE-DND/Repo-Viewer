import type { LogLevel } from "../../src/shared/repoConfig";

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

/** Create a conditional terminal logger for Vite dev/build hooks governed by `LOG_LEVEL`. */
export const createViteLogger = (logLevel: LogLevel): ViteLogger => ({
  log: (...args) => {
    if (logLevel === "debug") {
      // oxlint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by LOG_LEVEL=debug
      console.log(formatPrefix(colors.cyan), ...args);
    }
  },
  warn: (...args) => {
    if (logLevel === "debug" || logLevel === "warn") {
      console.warn(formatPrefix(colors.yellow), ...args);
    }
  },
  error: (...args) => {
    if (logLevel !== "silent") {
      console.error(formatPrefix(colors.red), ...args);
    }
  },
  info: (...args) => {
    if (logLevel === "debug") {
      // oxlint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by LOG_LEVEL=debug
      console.info(formatPrefix(colors.blue), ...args);
    }
  },
});

export const viteLogColors = colors;
