import {
  resolvePublicAppConfig,
  type DataMode,
  type LogLevel,
  type PublicAppConfig,
  type RepoViewerFileConfig,
} from "@/shared/repoConfig";

export type { DataMode, LogLevel, PublicAppConfig, RepoViewerFileConfig };

export interface Config extends PublicAppConfig {
  runtime: { isDev: boolean; isProd: boolean };
}

type EnvSource = Record<string, string | boolean | null | undefined>;

function loadConfig(): Config {
  const globalProcess = (globalThis as { process?: { env?: unknown } }).process;
  const env: EnvSource =
    typeof window !== "undefined"
      ? (import.meta.env as unknown as EnvSource)
      : globalProcess !== undefined &&
          typeof globalProcess.env === "object" &&
          globalProcess.env !== null
        ? (globalProcess.env as EnvSource)
        : {};

  const boolFlag = (key: string): boolean => {
    const v = env[key];
    return v === true || (typeof v === "string" && v.trim().toLowerCase() === "true");
  };
  const runtime = { isDev: boolFlag("DEV"), isProd: boolFlag("PROD") };

  if (typeof __REPO_VIEWER_CONFIG__ !== "undefined") {
    return { ...__REPO_VIEWER_CONFIG__, runtime };
  }

  const stringEnv: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === "string") {
      stringEnv[k] = v;
    }
  }
  return { ...resolvePublicAppConfig({ env: stringEnv, fileConfig: null }), runtime };
}

const config: Config = loadConfig();

export const getSiteConfig = (): Config["site"] => config.site;
export const getGithubConfig = (): Config["github"] => config.github;
export const getFeaturesConfig = (): Config["features"] => config.features;
export const getDataConfig = (): Config["data"] => config.data;
export const isStaticDataMode = (): boolean => config.data.mode === "static";
export const getProxyConfig = (): Config["proxy"] => config.proxy;
export const getLoggingConfig = (): Config["logging"] => config.logging;
export const isDebugMode = (): boolean => config.logging.level === "debug";
