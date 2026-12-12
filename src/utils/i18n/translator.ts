import { logger } from "@/utils/logging/logger";
import { getLanguageCode } from "./locale";

export interface ILocaleJSON {
  [key: string]: string | ILocaleJSON;
}

export interface InterpolationOptions {
  [key: string]: string | number | undefined;
  count?: number;
}

export interface TranslatorOptions {
  onMissingKeyFn?: (key: string) => string;
  onMissingInterpolationFn?: (key: string, interpolation: string) => void;
}

const DEFAULT_MISSING_FN = (key: string): string => `**${key}**`;
const INTERPOLATION_REGEX = /@@(.*?)@@/g;

function interpolateString(
  key: string,
  phrase: string,
  options: InterpolationOptions,
  onMissingInterpolationFn: ((key: string, interpolation: string) => void) | null,
  locale: string,
): string {
  const normalizedLocale = locale.replace(/_/g, "-");
  return phrase.replace(INTERPOLATION_REGEX, (expression, argument: string) => {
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

class Translator {
  private readonly translationMap = new Map<string, string>();
  private readonly locale: string;
  private readonly onMissingKeyFn: (key: string) => string;
  private readonly onMissingInterpolationFn: ((key: string, interpolation: string) => void) | null;

  constructor(locale: string, phrases: ILocaleJSON, options: TranslatorOptions = {}) {
    this.locale = locale;
    this.flatten(phrases, "");
    this.onMissingKeyFn = options.onMissingKeyFn ?? DEFAULT_MISSING_FN;
    this.onMissingInterpolationFn = options.onMissingInterpolationFn ?? null;
  }

  private flatten(obj: ILocaleJSON, prefix: string): void {
    for (const [key, value] of Object.entries(obj)) {
      const fullKey = prefix !== "" ? `${prefix}.${key}` : key;
      if (typeof value === "string") {
        this.translationMap.set(fullKey, value);
      } else {
        this.flatten(value, fullKey);
      }
    }
  }

  translate(key: string, options: InterpolationOptions = {}): string {
    const { count } = options;
    if (count !== undefined && !Number.isNaN(count)) {
      const pluralKey =
        getLanguageCode(this.locale) === "en" ? (count === 1 ? `${key}.one` : `${key}.other`) : key;
      const value =
        this.translationMap.get(pluralKey) ??
        (pluralKey !== key ? this.translationMap.get(key) : undefined) ??
        this.translationMap.get(`${key}.other`);
      return value !== undefined
        ? interpolateString(key, value, options, this.onMissingInterpolationFn, this.locale)
        : this.onMissingKeyFn(pluralKey);
    }

    const value = this.translationMap.get(key);
    return value !== undefined
      ? interpolateString(key, value, options, this.onMissingInterpolationFn, this.locale)
      : this.onMissingKeyFn(key);
  }
}

export function createTranslator(
  locale = "zh-CN",
  translation: ILocaleJSON = {},
  isLoading = false,
): (key: string, options?: number | InterpolationOptions) => string {
  const translator = new Translator(locale, translation, {
    onMissingKeyFn: (key) => {
      if (!isLoading) {
        logger.warn("i18n: key missing:", key);
      }
      return `**${key}**`;
    },
    onMissingInterpolationFn: (key, interpolation) => {
      if (!isLoading) {
        logger.warn(`i18n: key ${key} missing interpolation:`, interpolation);
      }
    },
  });
  return (key, options = {}) =>
    translator.translate(key, typeof options === "number" ? { count: options } : options);
}

export default Translator;
