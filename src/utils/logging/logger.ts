import { getLoggingConfig, type LogLevel } from "@/config";

type CoreLogLevel = "debug" | "info" | "warn" | "error";

const PRIORITY: Record<CoreLogLevel | LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

const configuredPriority = PRIORITY[getLoggingConfig().level];
const nativeConsole = globalThis.console;

function emit(level: CoreLogLevel, args: unknown[]): void {
  if (PRIORITY[level] > configuredPriority) {
    return;
  }
  const [first, ...rest] = args;
  if (typeof first === "string") {
    nativeConsole[level](`[App] ${first}`, ...rest);
  } else {
    nativeConsole[level]("[App]", ...args);
  }
}

export const logger = {
  debug: (...args: unknown[]) => emit("debug", args),
  info: (...args: unknown[]) => emit("info", args),
  warn: (...args: unknown[]) => emit("warn", args),
  error: (...args: unknown[]) => emit("error", args),
};
