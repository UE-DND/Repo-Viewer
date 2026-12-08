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
