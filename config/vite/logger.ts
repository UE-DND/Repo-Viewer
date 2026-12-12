import type { LogLevel } from "../../src/shared/repoConfig";

export const viteLogColors = {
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

const prefix = (color: string) =>
  `${viteLogColors.dim}${new Date().toLocaleTimeString("zh-CN", { hour12: false })}${viteLogColors.reset} ${viteLogColors.bright}${color}[vite]${viteLogColors.reset}`;

export const createViteLogger = (logLevel: LogLevel): ViteLogger => ({
  log: (...args) => {
    if (logLevel === "debug") {
      // oxlint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by LOG_LEVEL=debug
      console.log(prefix(viteLogColors.cyan), ...args);
    }
  },
  warn: (...args) => {
    if (logLevel === "debug" || logLevel === "warn") {
      console.warn(prefix(viteLogColors.yellow), ...args);
    }
  },
  error: (...args) => {
    if (logLevel !== "silent") {
      console.error(prefix(viteLogColors.red), ...args);
    }
  },
  info: (...args) => {
    if (logLevel === "debug") {
      // oxlint-disable-next-line no-console -- Dev-only Vite CLI diagnostics gated by LOG_LEVEL=debug
      console.info(prefix(viteLogColors.blue), ...args);
    }
  },
});
