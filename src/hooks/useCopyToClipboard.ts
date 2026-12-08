import { useEffect, useRef, useState } from "react";
import { logger } from "@/utils/logging/logger";

const COPY_RESET_DELAY = 2000;

export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);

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
