import { useEffect, useState, useMemo, type ReactNode } from "react";
import I18N from "@/utils/i18n/i18n";
import type { Locale, ILocaleJSON } from "@/utils/i18n/types";
import {
  getBrowserLocale,
  getLocAttributes,
  normalizeLocale,
  type SupportedLocale,
} from "@/utils/i18n/locale";
import { I18nContext, type I18nContextValue } from "./context";
import { logger } from "@/utils/logging/logger";

interface I18nProviderProps {
  children: ReactNode;
  initialLocale?: Locale;
}

const localeLoaders: Record<SupportedLocale, () => Promise<{ default: ILocaleJSON }>> = {
  "zh-CN": () => import("@/locales/zh-CN/translations.json"),
  "en-US": () => import("@/locales/en-US/translations.json"),
  "ja-JP": () => import("@/locales/ja-JP/translations.json"),
};

async function loadTranslations(locale: SupportedLocale): Promise<ILocaleJSON> {
  try {
    return (await localeLoaders[locale]()).default;
  } catch (error) {
    if (locale === "zh-CN") {
      throw error;
    }

    logger.warn(`Failed to load translations for locale: ${locale}`, error);
    return (await localeLoaders["zh-CN"]()).default;
  }
}

export function I18nProvider({ children, initialLocale }: I18nProviderProps) {
  const [locale] = useState(() =>
    initialLocale !== undefined ? normalizeLocale(initialLocale) : getBrowserLocale(),
  );
  const [translations, setTranslations] = useState<ILocaleJSON | null>(null);

  useEffect(() => {
    let active = true;

    async function loadLocaleTranslations(): Promise<void> {
      const loadedTranslations = await loadTranslations(locale).catch((error: unknown) => {
        logger.error("Failed to load locale translations", error);
        return {};
      });
      if (active) {
        setTranslations(loadedTranslations);
      }
    }

    void loadLocaleTranslations();

    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    const { lang, dir } = getLocAttributes(locale);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [locale]);

  const contextValue = useMemo((): I18nContextValue => {
    const i18n = new I18N(locale, translations ?? {}, translations === null);
    return { i18n, t: i18n.t, locale };
  }, [locale, translations]);

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
}
