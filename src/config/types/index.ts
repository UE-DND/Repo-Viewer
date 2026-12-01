import type {
  DataMode,
  LogLevel,
  PublicAppConfig,
  RepoViewerFileConfig,
} from "@/shared/repoConfig";

export type { DataMode, LogLevel, PublicAppConfig, RepoViewerFileConfig };

/**
 * 完整运行时应用配置接口
 */
export interface Config extends PublicAppConfig {
  runtime: {
    isDev: boolean;
    isProd: boolean;
  };
}

/**
 * 配置变更监听器类型
 */
export type ConfigChangeListener = (newConfig: Config, oldConfig: Config) => void;

/**
 * 配置调试信息接口
 */
export interface ConfigDebugInfo {
  loadedAt: string;
  environment: "development" | "production";
  configSummary: {
    siteTitle: string;
    repoOwner: string;
    repoName: string;
    repoBranch: string;
    dataMode: DataMode;
    logLevel: LogLevel;
  };
}
