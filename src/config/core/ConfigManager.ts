/**
 * 配置管理器核心类
 * 单例模式的配置管理
 */

import type { Config, ConfigChangeListener, ConfigDebugInfo } from "../types";
import { ConfigLoader } from "./ConfigLoader";
import { ConfigValidator } from "./ConfigValidator";

/**
 * 配置管理器 - 单例模式
 */
export class ConfigManager {
  private static instance: ConfigManager | null = null;
  private config: Config | null = null;
  private listeners: Set<ConfigChangeListener>;
  private hotReloadEnabled = false;
  private hotReloadHandler: (() => void) | null = null;

  private loader: ConfigLoader;
  private validator: ConfigValidator;

  private constructor() {
    this.listeners = new Set<ConfigChangeListener>();
    this.loader = new ConfigLoader();
    this.validator = new ConfigValidator();
  }

  static getInstance(): ConfigManager {
    this.instance ??= new ConfigManager();
    return this.instance;
  }

  getConfig(): Config {
    this.config ??= this.loadConfig();
    return this.config;
  }

  reloadConfig(): Config {
    const oldConfig = this.config;
    this.config = this.loadConfig();

    if (oldConfig !== null) {
      this.notifyConfigChange(this.config, oldConfig);
    }

    return this.config;
  }

  onConfigChange(listener: ConfigChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  enableHotReload(): void {
    if (this.hotReloadEnabled || typeof window === "undefined") {
      return;
    }

    this.hotReloadHandler = () => {
      const config = this.getConfig();
      if (config.logging.level === "debug") {
        // oxlint-disable-next-line no-console
        console.log("[ConfigManager] 检测到配置重载事件，重新加载配置...");
      }
      this.reloadConfig();
    };

    window.addEventListener("config:reload", this.hotReloadHandler);
    this.hotReloadEnabled = true;

    const config = this.getConfig();
    if (config.logging.level === "debug") {
      // oxlint-disable-next-line no-console
      console.log(
        '[ConfigManager] 配置热更新已启用。使用 window.dispatchEvent(new CustomEvent("config:reload")) 触发重载。',
      );
    }
  }

  private notifyConfigChange(newConfig: Config, oldConfig: Config): void {
    this.listeners.forEach((listener) => {
      try {
        listener(newConfig, oldConfig);
      } catch (error) {
        if (this.getConfig().logging.level !== "silent") {
          console.error("配置变更监听器执行失败:", error);
        }
      }
    });
  }

  private loadConfig(): Config {
    const config = this.loader.loadConfig();
    this.validator.validateConfig(config);
    return config;
  }

  getDebugInfo(): ConfigDebugInfo {
    const config = this.getConfig();

    return {
      loadedAt: new Date().toISOString(),
      environment: config.runtime.isDev ? "development" : "production",
      configSummary: {
        siteTitle: config.site.title,
        repoOwner: config.github.repoOwner,
        repoName: config.github.repoName,
        repoBranch: config.github.repoBranch,
        dataMode: config.data.mode,
        logLevel: config.logging.level,
      },
    };
  }
}

export const configManager = ConfigManager.getInstance();

if (typeof window !== "undefined") {
  window.setTimeout(() => {
    const config = configManager.getConfig();
    if (config.runtime.isDev && config.logging.level === "debug") {
      configManager.enableHotReload();
    }
  }, 0);
}
