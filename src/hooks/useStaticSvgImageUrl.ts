import { useEffect, useState } from "react";
import { isBundledStaticAssetUrl } from "@/services/github/providers/staticAssetUrl";

function readSvgDataUrl(svg: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Unable to decode SVG image"));
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read SVG image"));
    // A data URL can render as an image without giving the SVG the app's origin.
    reader.readAsDataURL(svg.slice(0, svg.size, "image/svg+xml"));
  });
}

export function useStaticSvgImageUrl(url: string | undefined) {
  const svgUrl =
    url !== undefined && /\.svg\.txt(?:[?#]|$)/iu.test(url) && isBundledStaticAssetUrl(url)
      ? url
      : undefined;
  const [result, setResult] = useState<{ url: string; src: string | null }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (svgUrl === undefined) {
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(svgUrl, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const src = await readSvgDataUrl(await res.blob());
        if (!controller.signal.aborted) {
          setResult({ url: svgUrl, src });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ url: svgUrl, src: null });
        }
      }
    })();
    return () => controller.abort();
  }, [svgUrl, attempt]);

  const svgSrc = svgUrl !== undefined && result?.url === svgUrl ? result.src : undefined;
  return {
    src: svgUrl === undefined ? url : (svgSrc ?? undefined),
    isStaticSvg: svgUrl !== undefined,
    failed: svgSrc === null,
    retry: () => {
      setResult(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
