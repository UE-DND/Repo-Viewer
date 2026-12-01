import { shouldLog } from "./filters";
import type { CoreLogLevel, Logger } from "./types";
import { configManager, getDeveloperConfig, type Config } from "@/config";

type DeveloperConfig = Config["developer"];

let developerConfig: DeveloperConfig = getDeveloperConfig();

const nativeConsole: Console | undefined =
  typeof globalThis.console === "object" ? globalThis.console : undefined;

const MAP: Record<CoreLogLevel, keyof Console> = {
  debug: "debug",
  info: "info",
  warn: "warn",
  error: "error",
};

function isConsoleEnabled(config: DeveloperConfig): boolean {
  return config.mode || config.consoleLogging;
}

/**
 * 保留占位导出，待后续重构移除全部事件上报调用后清理
 */
export function trackEvent(_name: string, _props: Record<string, AllowedPropertyValues>): void {}

type AllowedPropertyValues = string | number | boolean | null | undefined;

function emit(level: CoreLogLevel, args: unknown[]): void {
  if (!isConsoleEnabled(developerConfig)) {
    return;
  }

  if (!shouldLog(level, developerConfig)) {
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
  developerConfig = next.developer;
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
