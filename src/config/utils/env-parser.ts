import {
  isValidTokenValue,
  normalizeEnvValue,
  parseByteSizeValue,
  parseDataMode,
  parseLogLevel,
  parseProxyUrls,
  parseRepoSpec,
  parseStringList,
  parseTokenList,
} from "@/shared/repoConfig";

interface ParseIntegerOptions {
  min?: number;
  max?: number;
}

const parseBoolean = (value: string | undefined): boolean => value === "true";

const parseInteger = (
  value: string | undefined,
  fallback: number,
  options: ParseIntegerOptions = {},
): number => {
  const normalized = normalizeEnvValue(value);
  if (normalized === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(normalized, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }

  const { min, max } = options;
  if (typeof min === "number" && parsed < min) {
    return min;
  }

  if (typeof max === "number" && parsed > max) {
    return max;
  }

  return parsed;
};

/**
 * 环境变量与配置解析器
 */
export const EnvParser = {
  parseBoolean,
  parseDataMode,
  parseLogLevel,
  parseByteSize: parseByteSizeValue,
  parseStringArray: parseStringList,
  parseProxyUrls,
  parseRepoSpec,
  parseTokenList,
  parseInteger,
  validateToken: isValidTokenValue,
} as const;
