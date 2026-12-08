export type { Config, DataMode, LogLevel, PublicAppConfig, RepoViewerFileConfig } from "./types";
export {
  getSiteConfig,
  getGithubConfig,
  getFeaturesConfig,
  getDataConfig,
  getDataMode,
  isStaticDataMode,
  getProxyConfig,
  getLoggingConfig,
  isDebugMode,
  getRuntimeConfig,
} from "./utils/config-accessors";
