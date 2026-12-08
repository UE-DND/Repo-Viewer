import { pinyin } from "pinyin-pro";
import type { GitHubContent } from "@/types";

/**
 * 获取文件名的排序键
 *
 * 对于中文文件名，转换为拼音进行排序；
 * 对于英文和其他字符，保持原样。
 *
 * @param name - 文件名
 * @returns 用于排序的键
 */
export function getSortKey(name: string): string {
  if (/[\u4e00-\u9fa5]/u.test(name)) {
    return pinyin(name, { toneType: "none", type: "array" }).join("").toLowerCase();
  }

  return name.toLowerCase();
}

/**
 * 对 GitHub 内容进行排序
 *
 * 排序规则：
 * 1. 目录优先于文件
 * 2. 同类型按拼音字母顺序排序（中文转拼音）
 * 3. 支持数字的自然排序
 *
 * @param contents - 待排序的内容数组
 * @returns 排序后的新数组
 */
export function sortContentsByPinyin(contents: GitHubContent[]): GitHubContent[] {
  return contents.toSorted((a, b) => {
    // 目录优先
    if (a.type !== b.type) {
      return a.type === "dir" ? -1 : 1;
    }

    // 获取排序键
    const aKey = getSortKey(a.name);
    const bKey = getSortKey(b.name);

    // 按拼音字母顺序排序，支持数字自然排序
    return aKey.localeCompare(bKey, "en", {
      numeric: true,
      sensitivity: "base",
    });
  });
}
