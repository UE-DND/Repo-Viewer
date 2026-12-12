import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  createTranslator,
  type ILocaleJSON,
  type InterpolationOptions,
} from "@/utils/i18n/translator";
import { getBrowserLocale, type SupportedLocale } from "@/utils/i18n/locale";
import { logger } from "@/utils/logging/logger";

export interface I18nContextValue {
  t: (key: string, options?: number | InterpolationOptions) => string;
  locale: SupportedLocale;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const FALLBACK_LOCALE: SupportedLocale = "zh-CN";
const LOCALE_LOADERS: Record<SupportedLocale, () => Promise<{ default: ILocaleJSON }>> = {
  "zh-CN": () => import("@/locales/zh-CN/translations.json"),
  "en-US": () => import("@/locales/en-US/translations.json"),
  "ja-JP": () => import("@/locales/ja-JP/translations.json"),
};

/** Falls back to zh-CN, then an empty dictionary, so a failed chunk never blanks the page. */
async function resolveLocaleTranslations(
  requestedLocale: SupportedLocale,
): Promise<{ locale: SupportedLocale; translations: ILocaleJSON }> {
  try {
    return {
      locale: requestedLocale,
      translations: (await LOCALE_LOADERS[requestedLocale]()).default,
    };
  } catch (error) {
    if (requestedLocale !== FALLBACK_LOCALE) {
      logger.warn(
        `Failed to load translations for locale ${requestedLocale}, falling back to ${FALLBACK_LOCALE}`,
        error,
      );
      try {
        return {
          locale: FALLBACK_LOCALE,
          translations: (await LOCALE_LOADERS[FALLBACK_LOCALE]()).default,
        };
      } catch (fallbackError) {
        logger.error("Failed to load fallback locale translations", fallbackError);
        return { locale: requestedLocale, translations: {} };
      }
    }
    logger.error(`Failed to load locale translations: ${requestedLocale}`, error);
    return { locale: requestedLocale, translations: {} };
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [requestedLocale] = useState(getBrowserLocale);
  const [state, setState] = useState<{
    locale: SupportedLocale;
    translations: ILocaleJSON | null;
  }>(() => ({ locale: requestedLocale, translations: null }));

  useEffect(() => {
    let active = true;
    void resolveLocaleTranslations(requestedLocale).then((loaded) => {
      if (active) {
        setState(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, [requestedLocale]);

  useEffect(() => {
    document.documentElement.lang = state.locale.toLowerCase().replace(/_/g, "-");
    document.documentElement.dir = "ltr";
  }, [state.locale]);

  const t = createTranslator(state.locale, state.translations ?? {}, state.translations === null);

  return (
    <I18nContext.Provider value={{ t, locale: state.locale }}>{children}</I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (context === null) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return context;
}
