import React, { useEffect, useRef, useState, type RefObject } from "react";

const DEFAULT_ASPECT_RATIO = 16 / 9;
const MAX_RATIO_HISTORY = 6;
const bucketKey = (value: number): number => Number(value.toFixed(2));

export function useAspectRatioTracker({
  imageUrl,
  imgRef,
  onLoad,
  initialAspectRatio,
  onAspectRatioChange,
}: {
  imageUrl: string;
  imgRef: RefObject<HTMLImageElement | null>;
  onLoad: () => void;
  initialAspectRatio: number | null;
  onAspectRatioChange: (ratio: number) => void;
}) {
  const initial =
    initialAspectRatio !== null && initialAspectRatio > 0
      ? initialAspectRatio
      : DEFAULT_ASPECT_RATIO;
  const samplesRef = useRef<number[]>([initial]);
  const lastProcessedRef = useRef<string | null>(null);
  const lastNotifiedRef = useRef(initial);
  const [dominantAspectRatio, setDominantAspectRatio] = useState(initial);

  const processAspectRatioFromImage = React.useCallback((img: HTMLImageElement): void => {
    const src = img.currentSrc || img.src;
    if (
      src === "" ||
      (lastProcessedRef.current === src && img.dataset["rvAspectProcessed"] === "true") ||
      img.naturalWidth <= 0 ||
      img.naturalHeight <= 0
    ) {
      return;
    }

    const normalized = Number((img.naturalWidth / img.naturalHeight).toFixed(4));
    const samples = [...samplesRef.current, normalized].slice(-MAX_RATIO_HISTORY);
    samplesRef.current = samples;

    const targetBucket = bucketKey(normalized);
    const counts = new Map<number, number>();
    for (const s of samples) {
      const k = bucketKey(s);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }

    let dominantBucket = targetBucket;
    let dominantCount = counts.get(targetBucket) ?? 0;
    for (const [k, count] of counts) {
      if (
        count > dominantCount ||
        (count === dominantCount &&
          Math.abs(k - targetBucket) < Math.abs(dominantBucket - targetBucket))
      ) {
        dominantBucket = k;
        dominantCount = count;
      }
    }

    const matching = samples.filter((s) => bucketKey(s) === dominantBucket);
    const avg = matching.reduce((sum, s) => sum + s, 0) / matching.length;
    if (avg > 0) {
      setDominantAspectRatio((prev) => (Math.abs(prev - avg) < 0.0001 ? prev : avg));
    }

    lastProcessedRef.current = src;
    img.dataset["rvAspectProcessed"] = "true";
  }, []);

  // Keep ref callback identity stable to avoid extra ref detach/reattach on image switch.
  const handleImageRef = React.useCallback(
    (img: HTMLImageElement | null): void => {
      imgRef.current = img;
      if (img !== null) {
        delete img.dataset["rvAspectProcessed"];
        if (img.complete && img.naturalHeight !== 0) {
          processAspectRatioFromImage(img);
          onLoad();
        }
      }
    },
    [imgRef, onLoad, processAspectRatioFromImage],
  );

  useEffect(() => {
    lastProcessedRef.current = null;
    if (imgRef.current !== null) {
      delete imgRef.current.dataset["rvAspectProcessed"];
    }
  }, [imageUrl, imgRef]);

  useEffect(() => {
    if (Math.abs(lastNotifiedRef.current - dominantAspectRatio) >= 0.0001) {
      lastNotifiedRef.current = dominantAspectRatio;
      onAspectRatioChange(dominantAspectRatio);
    }
  }, [dominantAspectRatio, onAspectRatioChange]);

  return { dominantAspectRatio, processAspectRatioFromImage, handleImageRef };
}
