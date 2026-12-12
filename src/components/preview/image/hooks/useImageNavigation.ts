import { useEffect, useRef, useState, type MouseEvent, type TouchEvent } from "react";

interface ImageNavigationOptions {
  isSmallScreen: boolean;
  currentScale: number;
  hasError: boolean;
  loading: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  imageUrl: string;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
}

export function useImageNavigation({
  isSmallScreen,
  currentScale,
  hasError,
  loading,
  hasPrevious,
  hasNext,
  imageUrl,
  onPrevious,
  onNext,
}: ImageNavigationOptions) {
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [activeNavSide, setActiveNavSide] = useState<"left" | "right" | null>(null);
  const touchEnabled = isSmallScreen && currentScale === 1 && !hasError && !loading;

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      touchStartRef.current = null;
      setDragOffset(0);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [imageUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (loading || hasError) {
        return;
      }
      if (e.key === "ArrowLeft" && hasPrevious && onPrevious !== undefined) {
        e.preventDefault();
        onPrevious();
      } else if (e.key === "ArrowRight" && hasNext && onNext !== undefined) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, hasError, hasPrevious, hasNext, onPrevious, onNext]);

  const handleTouchStart = (e: TouchEvent): void => {
    if (!touchEnabled) {
      return;
    }
    const touch = e.touches[0];
    if (touch !== undefined) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    }
  };

  const handleTouchMove = (e: TouchEvent): void => {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (start === null || !touchEnabled || touch === undefined) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
      const damped = (!hasPrevious && dx > 0) || (!hasNext && dx < 0);
      setDragOffset(damped ? dx * 0.3 : dx);
    }
  };

  const handleTouchEnd = (): void => {
    const start = touchStartRef.current;
    if (start !== null && touchEnabled) {
      const dist = Math.abs(dragOffset);
      const velocity = dist / Math.max(1, Date.now() - start.time);
      if (dist > 80 || (velocity > 0.5 && dist > 30)) {
        if (dragOffset > 0 && hasPrevious) {
          onPrevious?.();
        } else if (dragOffset < 0 && hasNext) {
          onNext?.();
        }
      }
    }
    touchStartRef.current = null;
    setDragOffset(0);
  };

  const handleContainerMouseMove = (e: MouseEvent<HTMLDivElement>): void => {
    if (isSmallScreen || hasError || loading) {
      setActiveNavSide(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    setActiveNavSide(
      hasPrevious && x < 150 ? "left" : hasNext && x > rect.width - 150 ? "right" : null,
    );
  };

  return {
    dragOffset,
    isDragging: dragOffset !== 0,
    activeNavSide,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleContainerMouseMove,
    handleContainerMouseLeave: () => setActiveNavSide(null),
  };
}
