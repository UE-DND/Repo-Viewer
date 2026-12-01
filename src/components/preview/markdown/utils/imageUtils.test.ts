import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createImageLoadingState,
  handleImageError,
  handleImageLoad,
  tryDirectImageLoad,
} from "./imageUtils";

const markProxyServiceFailedMock = vi.fn();
const getCurrentProxyServiceMock = vi.fn();

vi.mock("@/services/github", () => ({
  GitHub: {
    Proxy: {
      markProxyServiceFailed: (...args: unknown[]) => markProxyServiceFailedMock(...args),
      getCurrentProxyService: () => getCurrentProxyServiceMock(),
    },
  },
}));

const RAW_SRC = "https://raw.githubusercontent.com/o/r/feature/docs/docs/img%23.png";
const PROXIED_SRC = `https://gh-proxy.com/${RAW_SRC}`;

beforeEach(() => {
  markProxyServiceFailedMock.mockReset();
  getCurrentProxyServiceMock.mockReset();
  vi.stubGlobal("window", {
    setTimeout: (fn: () => void) => setTimeout(fn, 0) as unknown as number,
    clearTimeout: (id: number) => clearTimeout(id as unknown as NodeJS.Timeout),
    location: { href: "https://app.example.com/view" },
  });
});

describe("tryDirectImageLoad", () => {
  it("preserves the requested repository, slash branch, and encoded path", () => {
    expect(tryDirectImageLoad(PROXIED_SRC)).toBe(RAW_SRC);
    expect(tryDirectImageLoad(`https://gh-proxy.com/${RAW_SRC.slice("https://".length)}`)).toBe(
      RAW_SRC,
    );
    expect(tryDirectImageLoad(RAW_SRC)).toBeNull();
  });

  it("preserves a static asset's pinned commit from the proxy query", () => {
    const pinned = `https://raw.githubusercontent.com/o/r/${"c".repeat(40)}/docs/img.png`;
    const proxied = `/api/github?action=getGitHubAsset&url=${encodeURIComponent(pinned)}`;
    expect(tryDirectImageLoad(proxied)).toBe(pinned);
  });
});

describe("handleImageError", () => {
  it("marks the failed proxy and returns null when a different proxy is available", () => {
    getCurrentProxyServiceMock.mockReturnValue("https://proxy-b.com");
    const imageState = createImageLoadingState();
    const setIsImageFailed = vi.fn();

    const result = handleImageError(PROXIED_SRC, PROXIED_SRC, imageState, setIsImageFailed);

    expect(markProxyServiceFailedMock).toHaveBeenCalledWith("https://gh-proxy.com");
    expect(setIsImageFailed).toHaveBeenCalledWith(false);
    expect(result).toBeNull();
  });

  it("falls back to the original raw URL when no other proxy is available", () => {
    getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
    const imageState = createImageLoadingState();
    const setIsImageFailed = vi.fn();

    const result = handleImageError(PROXIED_SRC, PROXIED_SRC, imageState, setIsImageFailed);

    expect(markProxyServiceFailedMock).toHaveBeenCalledWith("https://gh-proxy.com");
    expect(result).toBe(RAW_SRC);
  });

  it("tries the original source after a transformed URL fails", () => {
    getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
    const imageState = createImageLoadingState();
    const setIsImageFailed = vi.fn();

    const result = handleImageError(
      "https://proxy.example.com/x.png",
      "https://raw.example.com/img.png",
      imageState,
      setIsImageFailed,
    );

    expect(result).toBe("https://raw.example.com/img.png");
  });

  it("resolves a relative original source against the page URL before returning it", () => {
    getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
    const imageState = createImageLoadingState();
    const setIsImageFailed = vi.fn();

    const result = handleImageError(
      "https://proxy.example.com/x.png",
      "img.png",
      imageState,
      setIsImageFailed,
    );

    expect(result).toBe("https://app.example.com/img.png");
  });

  describe("fallback load that succeeds", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("window", {
        setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms ?? 0) as unknown as number,
        clearTimeout: (id: number) => clearTimeout(id as unknown as NodeJS.Timeout),
        location: { href: "https://app.example.com/view" },
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("does not mark failure when the direct fallback loads", () => {
      getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
      const imageState = createImageLoadingState();
      const setIsImageFailed = vi.fn();

      const directSrc = handleImageError(PROXIED_SRC, PROXIED_SRC, imageState, setIsImageFailed);
      expect(directSrc).toBe(RAW_SRC);

      // The <img> fires onLoad with the URL actually loaded (the fallback)
      handleImageLoad(directSrc as string, imageState, vi.fn());

      vi.advanceTimersByTime(16_000);

      expect(setIsImageFailed).not.toHaveBeenCalledWith(true);
      expect(imageState.failedImages.has(PROXIED_SRC)).toBe(false);
    });

    it("does not mark failure when the original src fallback loads", () => {
      getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
      const imageState = createImageLoadingState();
      const setIsImageFailed = vi.fn();

      const originalSrc = "https://raw.example.com/img.png";
      const result = handleImageError(
        "https://proxy.example.com/x.png",
        originalSrc,
        imageState,
        setIsImageFailed,
      );
      expect(result).toBe(originalSrc);

      // The <img> fires onLoad with the URL actually loaded (the fallback)
      handleImageLoad(result as string, imageState, vi.fn());

      vi.advanceTimersByTime(16_000);

      expect(setIsImageFailed).not.toHaveBeenCalledWith(true);
      expect(imageState.failedImages.has("https://proxy.example.com/x.png")).toBe(false);
    });

    it("clears the pending fallback timer once the fallback URL loads", () => {
      getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
      const imageState = createImageLoadingState();
      const setIsImageFailed = vi.fn();

      const directSrc = handleImageError(PROXIED_SRC, PROXIED_SRC, imageState, setIsImageFailed);
      expect(directSrc).toBe(RAW_SRC);
      expect(imageState.imageTimers.size).toBe(1);

      handleImageLoad(directSrc as string, imageState, vi.fn());

      expect(imageState.imageTimers.size).toBe(0);
    });

    it("still marks failure when the fallback never loads", () => {
      getCurrentProxyServiceMock.mockReturnValue("https://gh-proxy.com");
      const imageState = createImageLoadingState();
      const setIsImageFailed = vi.fn();

      handleImageError(PROXIED_SRC, PROXIED_SRC, imageState, setIsImageFailed);

      vi.advanceTimersByTime(16_000);

      expect(setIsImageFailed).toHaveBeenCalledWith(true);
      expect(imageState.failedImages.has(PROXIED_SRC)).toBe(true);
    });
  });
});
