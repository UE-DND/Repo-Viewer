import { resetFailedProxyServices } from "../proxy/ProxyService";
import { clearBranchTreeCache } from "../core/search/trees";
import { clearFallbackCache } from "../core/content/cacheState";
import { clearStaticDataProviderCache } from "../providers";
import { CacheManager } from "./CacheManager";

/**
 * 清除所有缓存并重置网络/代理状态
 */
export async function clearCaches(): Promise<void> {
  await CacheManager.clearAllCaches();
  clearFallbackCache();
  clearBranchTreeCache();
  clearStaticDataProviderCache();
  resetFailedProxyServices();
}
