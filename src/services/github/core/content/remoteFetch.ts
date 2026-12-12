import { logger } from "@/utils/logging/logger";
import { isAbortError, throwIfAborted } from "@/utils/network/abort";
import { isBundledStaticAssetUrl } from "../../providers";
import {
  getAvailableProxyServices,
  markProxyServiceFailed,
  markProxyServiceSucceeded,
} from "../../proxy/ProxyHealthManager";
import { ProxyUrlTransformer } from "../../proxy/ProxyUrlTransformer";

/**
 * 静态/混合模式拉取策略：同源静态文件直连（允许 SW 命中），远端大文件先尝试健康代理，
 * 失败后降级至浏览器直连 raw.githubusercontent.com，绝不回退到 /api/github。
 */
export async function fetchResponseWithStaticHybridFallback(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  throwIfAborted(signal);
  const fetchInit = signal !== undefined ? { signal } : undefined;

  if (isBundledStaticAssetUrl(url)) {
    const response = await fetch(url, fetchInit);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return response;
  }

  for (const proxyService of getAvailableProxyServices()) {
    throwIfAborted(signal);
    const proxiedUrl = ProxyUrlTransformer.applyProxyToUrl(url, proxyService);
    if (proxiedUrl === url) {
      continue;
    }

    try {
      const response = await fetch(proxiedUrl, fetchInit);
      if (response.ok) {
        markProxyServiceSucceeded(proxyService);
        return response;
      }
      logger.warn(`代理请求返回异常状态 (${response.status})，尝试下一个节点: ${proxiedUrl}`);
      markProxyServiceFailed(proxyService);
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
      logger.warn(`代理请求失败，准备回退: ${proxiedUrl}`);
      markProxyServiceFailed(proxyService);
    }
  }

  throwIfAborted(signal);
  const directResponse = await fetch(url, fetchInit);
  if (!directResponse.ok) {
    throw new Error(`HTTP ${directResponse.status} ${directResponse.statusText}`);
  }
  return directResponse;
}

export async function fetchTextWithStaticHybridFallback(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  return (await fetchResponseWithStaticHybridFallback(url, signal)).text();
}
