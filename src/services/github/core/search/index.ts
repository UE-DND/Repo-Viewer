/**
 * GitHub搜索服务模块
 *
 * 提供 Trees API 多分支搜索。
 */

export { searchBranchWithTreesApi, searchMultipleBranchesWithTreesApi } from "./treesSearch";
export { searchCodeWithApi } from "./codeSearch";
export type { CodeSearchOptions, CodeSearchResultItem } from "./codeSearch";
