import type { Config, DataMode } from "../types";
import { configManager } from "../core/ConfigManager";

export const getConfig = (): Config => configManager.getConfig();

export const getSiteConfig = (): Config["site"] => getConfig().site;

export const getGithubConfig = (): Config["github"] => getConfig().github;

export const getFeaturesConfig = (): Config["features"] => getConfig().features;

export const getDataConfig = (): Config["data"] => getConfig().data;

export const getDataMode = (): DataMode => getConfig().data.mode;

export const isStaticDataMode = (): boolean => getConfig().data.mode === "static";

export const getProxyConfig = (): Config["proxy"] => getConfig().proxy;

export const getLoggingConfig = (): Config["logging"] => getConfig().logging;

export const isDebugMode = (): boolean => getConfig().logging.level === "debug";

export const getRuntimeConfig = (): Config["runtime"] => getConfig().runtime;
