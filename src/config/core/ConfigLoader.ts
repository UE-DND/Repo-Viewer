import type { Config, PublicAppConfig, RepoViewerFileConfig } from "../types";
import { parseProxyUrls, resolvePublicAppConfig } from "@/shared/repoConfig";

type EnvSourceValue = string | boolean | null | undefined;
type EnvSource = Record<string, EnvSourceValue>;
type EnvStringRecord = Record<string, string | undefined>;

export { parseProxyUrls };

/**
 * 配置加载器
 *
 * 在浏览器构建产物中直接读取 Vite 注入的 `__REPO_VIEWER_CONFIG__`（已合并
 * `env > repo-viewer.config.json > defaults` 且绝不包含服务端密钥）；
 * 在 Node / Vitest 环境中从环境变量与可选文件配置动态解析。
 */
export class ConfigLoader {
  public loadConfig(fileConfig?: RepoViewerFileConfig | null): Config {
    const env = this.getEnvSource();
    const runtime = {
      isDev: this.getBooleanFlag(env, "DEV"),
      isProd: this.getBooleanFlag(env, "PROD"),
    };

    const injected = this.getInjectedConfig();
    if (injected !== undefined && fileConfig === undefined) {
      return {
        ...injected,
        runtime,
      };
    }

    const stringEnv = this.getStringEnvRecord(env);
    const resolved = resolvePublicAppConfig({
      env: stringEnv,
      fileConfig: fileConfig ?? null,
    });

    return {
      ...resolved,
      runtime,
    };
  }

  public getInjectedConfig(): PublicAppConfig | undefined {
    return typeof __REPO_VIEWER_CONFIG__ !== "undefined" ? __REPO_VIEWER_CONFIG__ : undefined;
  }

  public getEnvSource(): EnvSource {
    if (typeof window !== "undefined") {
      return import.meta.env as unknown as EnvSource;
    }
    const processEnv = this.getProcessEnv();
    if (processEnv !== undefined) {
      return processEnv;
    }
    return {};
  }

  public getProcessEnv(): EnvSource | undefined {
    const globalProcess = (globalThis as { process?: { env?: unknown } }).process;
    if (
      globalProcess !== undefined &&
      typeof globalProcess.env === "object" &&
      globalProcess.env !== null
    ) {
      return globalProcess.env as EnvSource;
    }
    return undefined;
  }

  public getStringEnvRecord(env: EnvSource): EnvStringRecord {
    const result: EnvStringRecord = {};
    Object.keys(env).forEach((key) => {
      const value = env[key];
      if (typeof value === "string") {
        result[key] = value;
      }
    });
    return result;
  }

  public getBooleanFlag(env: EnvSource, key: string): boolean {
    const value = env[key];
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true") {
        return true;
      }
      if (normalized === "false") {
        return false;
      }
    }
    return false;
  }
}
