import { proxyHealthManager } from "./ProxyHealthManager";
import { ProxyUrlTransformer } from "./ProxyUrlTransformer";

/**
 * 获取代理URL（同步版本）
 */
export function getProxiedUrlSync(url: string): string {
  if (url === "") {
    return "";
  }

  const bestProxy = proxyHealthManager.getBestProxy();
  if (bestProxy === "") {
    return url;
  }

  return ProxyUrlTransformer.applyProxyToUrl(url, bestProxy);
}

/**
 * 标记代理服务失败
 */
export function markProxyServiceFailed(proxyUrl: string): void {
  if (proxyUrl !== "") {
    proxyHealthManager.recordFailure(proxyUrl);
  }
}

/**
 * 标记代理服务恢复成功
 */
export function markProxyServiceSucceeded(proxyUrl: string): void {
  if (proxyUrl !== "") {
    proxyHealthManager.recordSuccess(proxyUrl);
  }
}

/**
 * 获取当前代理服务
 */
export function getCurrentProxyService(): string {
  return proxyHealthManager.getBestProxy();
}

export function getAvailableProxyServices(): string[] {
  return proxyHealthManager.getAvailableProxies();
}

/**
 * 重置失败的代理服务记录
 */
export function resetFailedProxyServices(): void {
  proxyHealthManager.reset();
}

/**
 * 转换图片URL
 */
export function transformImageUrl(
  src: string | undefined,
  markdownFilePath: string,
  branch?: string,
): string | undefined {
  return ProxyUrlTransformer.transformImageUrl(src, markdownFilePath, getProxiedUrlSync, branch);
}
