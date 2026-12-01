import { shouldLog } from "./filters";
import type { CoreLogLevel, Logger } from "./types";
import { configManager, getLoggingConfig, type LogLevel } from "@/config";

let configuredLevel: LogLevel = getLoggingConfig().level;

const nativeConsole: Console | undefined =
  typeof globalThis.console === "object" ? globalThis.console : undefined;

const MAP: Record<CoreLogLevel, keyof Console> = {
  debug: "debug",
  info: "info",
  warn: "warn",
  error: "error",
};

function emit(level: CoreLogLevel, args: unknown[]): void {
  if (!shouldLog(level, configuredLevel)) {
    return;
  }

  if (nativeConsole !== undefined) {
    const logFn = nativeConsole[MAP[level]];
    if (typeof logFn === "function") {
      const invoke = logFn as (...consoleArgs: unknown[]) => void;
      if (args.length === 0) {
        invoke.call(nativeConsole, "[App]");
      } else {
        const [first, ...rest] = args;
        if (typeof first === "string") {
          invoke.call(nativeConsole, `[App] ${first}`, ...rest);
        } else {
          invoke.call(nativeConsole, "[App]", ...args);
        }
      }
    }
  }
}

configManager.onConfigChange((next) => {
  configuredLevel = next.logging.level;
});

export const logger: Logger = {
  debug: (...args) => {
    emit("debug", args);
  },
  info: (...args) => {
    emit("info", args);
  },
  warn: (...args) => {
    emit("warn", args);
  },
  error: (...args) => {
    emit("error", args);
  },
};
