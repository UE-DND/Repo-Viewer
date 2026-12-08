import type {
  Locale,
  ILocaleJSON,
  InterpolationOptions,
  TranslatorOptions,
  ITranslator,
} from "./types";
import { getLanguageCode } from "./locale";

const DEFAULT_MISSING_FN: (key: string) => string = (key: string): string => `**${key}**`;
const DEFAULT_INTERPOLATION_REGEX = /@@(.*?)@@/g;

/**
 * 字符串插值函数
 *
 * @param key - 翻译键
 * @param phrase - 待插值的字符串，如 "hello my name is @@name@@"
 * @param options - 插值选项，如 { name: "Joe" }
 * @param onMissingInterpolationFn - 缺失插值时的回调
 * @param locale - 语言代码
 * @returns 插值后的字符串，如 "hello my name is Joe"
 */
function interpolateString(
  key: string,
  phrase: string,
  options: InterpolationOptions,
  onMissingInterpolationFn: ((key: string, interpolation: string) => void) | null,
  locale: Locale,
): string {
  const normalizedLocale = locale.replace(/_/g, "-");

  return phrase.replace(DEFAULT_INTERPOLATION_REGEX, (expression: string, argument: string) => {
    const value = Object.hasOwn(options, argument) ? options[argument] : undefined;
    if (value === undefined) {
      onMissingInterpolationFn?.(key, expression);
      return expression;
    }

    return argument === "count" && typeof value === "number"
      ? value.toLocaleString([normalizedLocale, "en-US"])
      : String(value);
  });
}

/**
 * 获取复数形式的键
 * 简化版：只支持 'one' 和 'other' 两种形式
 *
 * @param count - 数量
 * @param key - 基础键
 * @param locale - 语言代码
 * @returns 复数形式的键，如 "item.one" 或 "item.other"
 */
const getPlural = (count: number, key: string, locale: Locale): string => {
  if (getLanguageCode(locale) === "en") {
    return count === 1 ? `${key}.one` : `${key}.other`;
  }

  return key;
};

/**
 * 翻译器类
 * 管理翻译、复数规则和插值
 */
class Translator implements ITranslator {
  private readonly translationMap: Map<string, string>;
  private readonly locale: Locale;
  private readonly onMissingKeyFn: (key: string) => string;
  private readonly onMissingInterpolationFn: ((key: string, interpolation: string) => void) | null;

  constructor(locale: Locale, phrases: ILocaleJSON, options: TranslatorOptions = {}) {
    const { onMissingKeyFn = DEFAULT_MISSING_FN, onMissingInterpolationFn = null } = options;

    this.locale = locale;

    // 将嵌套对象扁平化为 Map
    this.translationMap = new Map();
    this.flattenTranslations(phrases, "");

    this.onMissingKeyFn = onMissingKeyFn;
    this.onMissingInterpolationFn = onMissingInterpolationFn;
  }

  /**
   * 将嵌套的翻译对象扁平化
   */
  private flattenTranslations(obj: ILocaleJSON, prefix: string): void {
    for (const [key, value] of Object.entries(obj)) {
      const fullKey = prefix !== "" ? `${prefix}.${key}` : key;

      if (typeof value === "string") {
        this.translationMap.set(fullKey, value);
      } else {
        this.flattenTranslations(value, fullKey);
      }
    }
  }

  /**
   * 翻译字符串
   * 支持插值和复数形式
   */
  translate(key: string, options: InterpolationOptions = {}): string {
    const { count } = options;

    if (count !== undefined && !Number.isNaN(count)) {
      const pluralKey = getPlural(count, key, this.locale);
      const pluralValue =
        this.translationMap.get(pluralKey) ??
        (pluralKey !== key ? this.translationMap.get(key) : undefined) ??
        this.translationMap.get(`${key}.other`);

      return pluralValue !== undefined
        ? interpolateString(key, pluralValue, options, this.onMissingInterpolationFn, this.locale)
        : this.onMissingKeyFn(pluralKey);
    }

    const keyValue = this.translationMap.get(key);
    return keyValue !== undefined
      ? interpolateString(key, keyValue, options, this.onMissingInterpolationFn, this.locale)
      : this.onMissingKeyFn(key);
  }
}

export default Translator;
