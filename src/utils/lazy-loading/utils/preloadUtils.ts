import { logger } from "../../logging/logger";

export const preloadPreviewComponents = (): void => {
  const preload = (): void => {
    import("../../../components/preview/markdown").catch((error: unknown) => {
      logger.debug("预加载 Markdown 预览组件失败", error);
    });

    import("../../../components/preview/image").catch((error: unknown) => {
      logger.debug("预加载图片预览组件失败", error);
    });

    import("../../../components/preview/text").catch((error: unknown) => {
      logger.debug("预加载文本预览组件失败", error);
    });
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(preload);
  } else {
    window.setTimeout(preload, 1);
  }
};
