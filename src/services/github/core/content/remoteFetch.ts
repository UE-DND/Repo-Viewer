import { logger } from "@/utils/logging/logger";
import { createAbortError, isAbortError } from "@/utils/network/abort";

import { isBundledStaticAssetUrl } from "../../providers";
import {
  getAvailableProxyServices,
  markProxyServiceFailed,
  markProxyServiceSucceeded,
} from "../../proxy/ProxyService";
import { ProxyUrlTransformer } from "../../proxy/ProxyUrlTransformer";

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted === true) {
    throw createAbortError("Request aborted");
  }
}

/**
 * 静态/混合模式下的文件拉取策略：
 * - 同源静态打包文件直接 fetch（不走代理，允许离线 SW 命中）
 * - 远端大文件优先按配置尝试健康代理，失败后自动降级至访客本机 IP 直连 raw.githubusercontent.com
 * - 绝不回退到 /api/github
 */
export async function fetchResponseWithStaticHybridFallback(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  throwIfAborted(signal);

  if (isBundledStaticAssetUrl(url)) {
    const response = await fetch(url, signal !== undefined ? { signal } : undefined);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status.toString()} ${response.statusText}`);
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
      const response = await fetch(proxiedUrl, signal !== undefined ? { signal } : undefined);
      if (response.ok) {
        markProxyServiceSucceeded(proxyService);
        return response;
      }
      logger.warn(
        `代理请求返回异常状态 (${response.status.toString()})，尝试下一个节点: ${proxiedUrl}`,
      );
      markProxyServiceFailed(proxyService);
    } catch (error) {
      if (isAbortError(error)) {
        throw createAbortError("Request aborted");
      }
      logger.warn(`代理请求失败，准备回退: ${proxiedUrl}`);
      markProxyServiceFailed(proxyService);
    }
  }

  throwIfAborted(signal);
  const directResponse = await fetch(url, signal !== undefined ? { signal } : undefined);
  if (!directResponse.ok) {
    throw new Error(`HTTP ${directResponse.status.toString()} ${directResponse.statusText}`);
  }
  return directResponse;
}

export async function fetchTextWithStaticHybridFallback(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetchResponseWithStaticHybridFallback(url, signal);
  return response.text();
}
