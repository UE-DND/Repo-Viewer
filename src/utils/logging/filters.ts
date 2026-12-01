import type { LogLevel } from "@/config";
import type { CoreLogLevel } from "./types";

const LEVEL_PRIORITY: Record<CoreLogLevel, number> = {
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

const CONFIG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  debug: 4,
};

/** Single-app logger: level gate based on `LOG_LEVEL`. */
export const shouldLog = (level: CoreLogLevel, configuredLevel: LogLevel): boolean =>
  LEVEL_PRIORITY[level] <= CONFIG_LEVEL_PRIORITY[configuredLevel];
