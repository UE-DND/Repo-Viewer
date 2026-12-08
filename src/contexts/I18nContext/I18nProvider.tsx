import { useEffect, useState, useMemo, type ReactNode } from "react";
import I18N from "@/utils/i18n/i18n";
import type { ILocaleJSON } from "@/utils/i18n/types";
import { getBrowserLocale, getLocAttributes, type SupportedLocale } from "@/utils/i18n/locale";
import { I18nContext, type I18nContextValue } from "./context";
import { resolveLocaleTranslations } from "./localeLoader";

interface I18nProviderProps {
  children: ReactNode;
}

export function I18nProvider({ children }: I18nProviderProps) {
  const [requestedLocale] = useState(getBrowserLocale);
  const [state, setState] = useState<{
    locale: SupportedLocale;
    translations: ILocaleJSON | null;
  }>(() => ({
    locale: requestedLocale,
    translations: null,
  }));

  useEffect(() => {
    let active = true;

    async function loadLocaleTranslations(): Promise<void> {
      const loaded = await resolveLocaleTranslations(requestedLocale);
      if (active) {
        setState(loaded);
      }
    }

    void loadLocaleTranslations();

    return () => {
      active = false;
    };
  }, [requestedLocale]);

  useEffect(() => {
    const { lang, dir } = getLocAttributes(state.locale);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [state.locale]);

  const contextValue = useMemo((): I18nContextValue => {
    const i18n = new I18N(state.locale, state.translations ?? {}, state.translations === null);
    return { i18n, t: i18n.t, locale: state.locale };
  }, [state.locale, state.translations]);

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
}
