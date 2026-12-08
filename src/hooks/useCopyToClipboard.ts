import { useEffect, useRef, useState } from "react";
import { logger } from "@/utils/logging/logger";

const COPY_RESET_DELAY = 2000;

export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const copy = async (text: string): Promise<void> => {
    try {
      const clipboard: Clipboard | undefined = navigator.clipboard;
      if (typeof clipboard?.writeText !== "function") {
        logger.warn("当前环境不支持 Clipboard API 自动复制");
        return;
      }

      await clipboard.writeText(text);

      setCopied(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = undefined;
      }, COPY_RESET_DELAY);
    } catch (error) {
      logger.error("复制失败:", error);
    }
  };

  return { copied, copy };
}
