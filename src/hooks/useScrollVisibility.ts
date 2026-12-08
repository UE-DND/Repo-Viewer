import { useState, useEffect } from "react";

/**
 * 监听滚动位置以控制元素可见性，使用 requestAnimationFrame 与 passive 监听同步刷新率。
 */
export function useScrollVisibility(threshold = 100): boolean {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let rafId: number | null = null;
    let lastScrollY = window.scrollY;

    const handleScroll = (): void => {
      if (rafId !== null) {
        return;
      }

      rafId = requestAnimationFrame(() => {
        const currentScrollY = window.scrollY;
        const shouldShow = currentScrollY > threshold;
        const wasShowing = lastScrollY > threshold;

        if (shouldShow !== wasShowing) {
          setIsVisible(shouldShow);
        }

        lastScrollY = currentScrollY;
        rafId = null;
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [threshold]);

  return isVisible;
}
