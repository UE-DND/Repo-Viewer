import { useEffect, useRef, useState } from "react";

interface ScrollSpeedOptions {
  maxSamples?: number;
  scrollEndDelay?: number;
}

export function useOptimizedScroll({
  maxSamples = 5,
  scrollEndDelay = 150,
}: ScrollSpeedOptions = {}) {
  const [isScrolling, setIsScrolling] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(0);
  const dataRef = useRef<{
    positions: Array<{ offset: number; time: number }>;
    timer: ReturnType<typeof setTimeout> | null;
    rafId: number | null;
    isScrolling: boolean;
    speed: number;
  }>({ positions: [], timer: null, rafId: null, isScrolling: false, speed: 0 });

  const handleScroll = (scrollOffset: number): void => {
    const data = dataRef.current;
    data.positions.push({ offset: scrollOffset, time: Date.now() });
    if (data.positions.length > maxSamples) {
      data.positions.shift();
    }

    if (!data.isScrolling) {
      data.isScrolling = true;
      setIsScrolling(true);
    }

    data.rafId ??= requestAnimationFrame(() => {
      data.rafId = null;
      const first = data.positions[0];
      const last = data.positions.at(-1);
      const dt = first && last ? last.time - first.time : 0;
      const speed = dt > 0 && first && last ? Math.abs(last.offset - first.offset) / dt : 0;
      if (Math.abs(speed - data.speed) >= 0.001) {
        data.speed = speed;
        setScrollSpeed(speed);
      }
    });

    if (data.timer !== null) {
      clearTimeout(data.timer);
    }
    data.timer = setTimeout(() => {
      data.isScrolling = false;
      if (data.speed !== 0) {
        data.speed = 0;
        setScrollSpeed(0);
      }
      setIsScrolling(false);
      data.positions = [];
    }, scrollEndDelay);
  };

  useEffect(() => {
    const data = dataRef.current;
    return () => {
      if (data.timer !== null) {
        clearTimeout(data.timer);
      }
      if (data.rafId !== null) {
        cancelAnimationFrame(data.rafId);
      }
    };
  }, []);

  return { isScrolling, scrollSpeed, handleScroll };
}
