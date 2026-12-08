import type { Config } from "../types";
import { ConfigLoader } from "./ConfigLoader";

class ConfigManager {
  private readonly loader = new ConfigLoader();
  private config: Config | undefined;

  getConfig(): Config {
    this.config ??= this.loader.loadConfig();
    return this.config;
  }
}

export const configManager = new ConfigManager();
