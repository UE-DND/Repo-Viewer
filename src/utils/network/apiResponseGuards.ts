export function assertGitHubContentsPayload(data: unknown): void {
  if (typeof data === "string") {
    if (/^\s*(?:<!doctype|<html)/iu.test(data)) {
      throw new Error("服务端返回了 HTML 页面而非 API 数据");
    }
    throw new Error("服务端返回了非 JSON 数据");
  }
  if (data === null || typeof data !== "object") {
    throw new Error("服务端返回了空的或无效的响应");
  }
  if (Array.isArray(data)) {
    return;
  }
  if ("error" in data) {
    const record = data as Record<string, unknown>;
    const message =
      typeof record["message"] === "string"
        ? record["message"]
        : typeof record["error"] === "string"
          ? record["error"]
          : "API 请求失败";
    throw new Error(message);
  }
}

export const isOfflineEnvironment = (): boolean => navigator.onLine === false;

export const createOfflineContentError = (action: string): Error =>
  new Error(`${action}：当前处于离线状态，无法获取新内容。`);

const MISROUTED_API_RE = /api响应格式错误|html 页面而非 api 数据|非 json 数据|无效的响应/iu;
const NETWORK_FAILURE_RE = /network error|failed to fetch|network request failed/iu;

export function getNetworkAwareErrorMessage(error: unknown, action: string): string {
  if (isOfflineEnvironment()) {
    return `${action}：当前处于离线状态，请检查网络连接后重试。`;
  }
  if (error instanceof Error) {
    if (
      error.name === "AxiosError" ||
      NETWORK_FAILURE_RE.test(error.message) ||
      MISROUTED_API_RE.test(error.message)
    ) {
      return `${action}：网络或服务响应异常，请检查连接后重试。`;
    }
    return `${action}: ${error.message}`;
  }
  return `${action}: 未知错误`;
}
