export type SupportedLocale = "zh-CN" | "en-US" | "ja-JP";

export function getLanguageCode(locale: string): string {
  return locale.split(/[-_]/)[0]?.toLowerCase() ?? "";
}

export function normalizeLocale(locale: string): SupportedLocale {
  switch (getLanguageCode(locale)) {
    case "zh":
      return "zh-CN";
    case "ja":
      return "ja-JP";
    default:
      return "en-US";
  }
}

export function getBrowserLocale(): SupportedLocale {
  return normalizeLocale(navigator.language || (navigator.languages[0] ?? "zh-CN"));
}
