import { resetFailedProxyServices } from "../proxy/ProxyHealthManager";
import { clearBranchTreeCache } from "../core/search/trees";
import { clearFallbackCache } from "../core/content/cacheState";
import { clearStaticDataProviderCache } from "../providers";
import { CacheManager } from "./CacheManager";

export async function clearCaches(): Promise<void> {
  await CacheManager.clearAllCaches();
  clearFallbackCache();
  clearBranchTreeCache();
  clearStaticDataProviderCache();
  resetFailedProxyServices();
}
