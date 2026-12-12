import { useEffect, useState } from "react";

export function useScrollVisibility(threshold = 100): boolean {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let rafId: number | null = null;
    const handleScroll = (): void => {
      rafId ??= requestAnimationFrame(() => {
        setIsVisible(window.scrollY > threshold);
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
