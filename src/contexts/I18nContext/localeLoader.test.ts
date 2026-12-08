import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { logger } from "@/utils/logging/logger";
import { resolveLocaleTranslations, type LocaleLoaders } from "./localeLoader";

describe("resolveLocaleTranslations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to zh-CN when a non-default locale fails to load", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const loaders: LocaleLoaders = {
      "zh-CN": vi.fn(async () => ({ default: { app: { title: "Repo-Viewer" } } })),
      "en-US": vi.fn(async () => {
        throw new Error("404 Not Found");
      }),
      "ja-JP": vi.fn(async () => ({ default: {} })),
    };

    const result = await resolveLocaleTranslations("en-US", loaders);

    expect(result).toEqual({
      locale: "zh-CN",
      translations: { app: { title: "Repo-Viewer" } },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("returns empty translations without throwing when both requested and fallback locales fail", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    const loaders: LocaleLoaders = {
      "zh-CN": vi.fn(async () => {
        throw new Error("500 Server Error");
      }),
      "en-US": vi.fn(async () => {
        throw new Error("404 Not Found");
      }),
      "ja-JP": vi.fn(async () => ({ default: {} })),
    };

    const enResult = await resolveLocaleTranslations("en-US", loaders);
    const zhResult = await resolveLocaleTranslations("zh-CN", loaders);

    expect(enResult).toEqual({ locale: "en-US", translations: {} });
    expect(zhResult).toEqual({ locale: "zh-CN", translations: {} });
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
