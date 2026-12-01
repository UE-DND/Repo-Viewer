import type { ProxyOptions } from "vite";
import { attachProxyLogging, type ViteLogger } from "./logger";

interface ProxyTargetSpec {
  route: string;
  target: string;
  stripPrefix: boolean;
}

const DEV_PROXY_ROUTES: readonly ProxyTargetSpec[] = [
  { route: "/github-api", target: "https://api.github.com", stripPrefix: true },
  { route: "/github-raw", target: "https://raw.githubusercontent.com", stripPrefix: true },
  { route: "/github-proxy", target: "https://mirror.ghproxy.com", stripPrefix: true },
  { route: "/static-data", target: "https://raw.githubusercontent.com", stripPrefix: false },
];

/** Build Vite dev-server proxy rules with shared request/response logging. */
export const createProxyConfig = (logger: ViteLogger): Record<string, ProxyOptions> => {
  const entries = DEV_PROXY_ROUTES.map(({ route, target, stripPrefix }): [string, ProxyOptions] => [
    route,
    {
      target,
      changeOrigin: true,
      ...(stripPrefix
        ? {
            rewrite: (proxyPath: string) =>
              proxyPath.startsWith(route) ? proxyPath.slice(route.length) : proxyPath,
          }
        : {}),
      configure: (proxy) => {
        attachProxyLogging(proxy, logger);
      },
    },
  ]);

  return Object.fromEntries(entries);
};
