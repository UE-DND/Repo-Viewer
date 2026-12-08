import type { Locale } from "./types";

export type SupportedLocale = "zh-CN" | "en-US" | "ja-JP";

/**
 * RTL 语言代码列表
 * 从右到左书写的语言
 */
const RTL_LANG_CODES = [
  "ar", // arabic
  "he", // hebrew
  "ku", // kurdish
  "ur", // urdu
  "ps", // pashto
  "yi", // yiddish
];

/**
 * 从 locale 提取主语言代码（忽略地区）
 */
export function getLanguageCode(locale: string): string {
  const parts = locale.split(/[-_]/);
  return parts[0]?.toLowerCase() ?? "";
}

/**
 * 确定页面的文本方向
 *
 * @param localeCode - 语言代码，如 'zh-CN', 'en-US'
 * @returns 'rtl' 或 'ltr'
 */
function getPageDir(localeCode: string): "rtl" | "ltr" {
  const isRTLLang = RTL_LANG_CODES.includes(getLanguageCode(localeCode));
  return isRTLLang ? "rtl" : "ltr";
}

/**
 * 获取 HTML 语言属性
 *
 * @param locale - 语言代码
 * @returns HTML lang 和 dir 属性值
 */
export function getLocAttributes(locale: string): {
  dir: "rtl" | "ltr";
  lang: string;
} {
  const pageDir = getPageDir(locale);

  // 标准化语言代码为 BCP47 格式
  // 例如: 'zh-CN' -> 'zh-CN', 'en' -> 'en'
  const normalizedLang = locale.toLowerCase().replace(/_/g, "-");

  return {
    dir: pageDir,
    lang: normalizedLang,
  };
}

/**
 * 标准化语言代码
 *
 * @param locale - 原始语言代码
 * @returns 标准化后的语言代码
 */
export function normalizeLocale(locale: Locale): SupportedLocale {
  switch (getLanguageCode(locale)) {
    case "zh":
      return "zh-CN";
    case "ja":
      return "ja-JP";
    default:
      return "en-US";
  }
}

/**
 * 从浏览器获取用户语言
 *
 * @returns 标准化的语言代码
 */
export function getBrowserLocale(): SupportedLocale {
  return normalizeLocale(navigator.language || (navigator.languages[0] ?? "zh-CN"));
}
