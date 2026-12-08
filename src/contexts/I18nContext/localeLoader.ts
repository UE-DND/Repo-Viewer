import type { ILocaleJSON } from "@/utils/i18n/types";
import type { SupportedLocale } from "@/utils/i18n/locale";
import { logger } from "@/utils/logging/logger";

export type LocaleLoaders = Record<SupportedLocale, () => Promise<{ default: ILocaleJSON }>>;

const FALLBACK_LOCALE: SupportedLocale = "zh-CN";

export const defaultLocaleLoaders: LocaleLoaders = {
  "zh-CN": () => import("@/locales/zh-CN/translations.json"),
  "en-US": () => import("@/locales/en-US/translations.json"),
  "ja-JP": () => import("@/locales/ja-JP/translations.json"),
};

/**
 * 加载指定语言词典；非默认语言加载失败时回退到 zh-CN，全部失败时返回空词典以免整页卸载白屏。
 */
export async function resolveLocaleTranslations(
  requestedLocale: SupportedLocale,
  loaders: LocaleLoaders = defaultLocaleLoaders,
): Promise<{ locale: SupportedLocale; translations: ILocaleJSON }> {
  try {
    const mod = await loaders[requestedLocale]();
    return { locale: requestedLocale, translations: mod.default };
  } catch (error) {
    if (requestedLocale !== FALLBACK_LOCALE) {
      logger.warn(
        `Failed to load translations for locale ${requestedLocale}, falling back to ${FALLBACK_LOCALE}`,
        error,
      );
      try {
        const fallbackMod = await loaders[FALLBACK_LOCALE]();
        return { locale: FALLBACK_LOCALE, translations: fallbackMod.default };
      } catch (fallbackError) {
        logger.error("Failed to load fallback locale translations", fallbackError);
        return { locale: requestedLocale, translations: {} };
      }
    }

    logger.error(`Failed to load locale translations: ${requestedLocale}`, error);
    return { locale: requestedLocale, translations: {} };
  }
}
