import { shouldLog } from "./filters";
import type { CoreLogLevel, Logger } from "./types";
import { getLoggingConfig } from "@/config";

const configuredLevel = getLoggingConfig().level;
const nativeConsole = globalThis.console;

function emit(level: CoreLogLevel, args: unknown[]): void {
  if (!shouldLog(level, configuredLevel)) {
    return;
  }

  const [first, ...rest] = args;
  if (typeof first === "string") {
    nativeConsole[level](`[App] ${first}`, ...rest);
  } else {
    nativeConsole[level]("[App]", ...args);
  }
}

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
