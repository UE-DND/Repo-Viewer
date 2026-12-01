/**
 * 数据源模式：api（动态服务端/API）或 static（构建期静态快照 + 大文件混合读取）
 */
export type DataMode = "api" | "static";

/**
 * 应用配置接口
 */
export interface Config {
  site: {
    title: string;
    description: string;
    keywords: string;
    ogImage: string;
  };
  github: {
    repoOwner: string;
    repoName: string;
    repoBranch: string;
  };
  features: {
    homepageFilter: {
      enabled: boolean;
      allowedFolders: string[];
      allowedFileTypes: string[];
    };
    hideDownload: {
      enabled: boolean;
      hiddenFolders: string[];
    };
    footer: {
      leftText: string;
    };
  };
  data: {
    mode: DataMode;
    staticBasePath: string;
    maxTextPreviewBytes: number;
  };
  proxy: {
    urls: string[];
    recoveryTime: number;
  };
  access: {
    useTokenMode: boolean;
  };
  developer: {
    mode: boolean;
    consoleLogging: boolean;
  };
  runtime: {
    isDev: boolean;
    isProd: boolean;
  };
  tokens: {
    githubPATs: string[];
    totalCount: number;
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
    dataMode: DataMode;
    developerMode: boolean;
    tokenMode: boolean;
    tokenCount: number;
  };
  envVarStatus: Record<string, boolean>;
  tokenSources: { key: string; hasValue: boolean; isValid: boolean }[];
}
