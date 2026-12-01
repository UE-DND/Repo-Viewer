/**
 * GitHub 相关 Hooks 类型定义
 *
 * 定义路径管理、分支管理、内容加载等 Hook 的返回类型接口。
 *
 * @module hooks/github/types
 */

import type { GitHubContent } from "@/types";

/**
 * 内容加载 Hook 的返回类型
 *
 * 提供目录内容加载和管理功能。
 */
export interface ContentLoadingState {
  /** 目录内容列表 */
  contents: GitHubContent[];
  allContents: GitHubContent[];
  /** 加载状态 */
  loading: boolean;
  /** 错误信息 */
  error: string | null;
  /** 刷新内容 */
  refresh: () => void;
}

/**
 * README 内容 Hook 的返回类型
 *
 * 提供 README 文件内容加载和管理功能。
 */
export interface ReadmeContentState {
  /** README 内容 */
  readmeContent: string | null;
  /** README 加载状态 */
  loadingReadme: boolean;
  /** README 是否已加载 */
  readmeLoaded: boolean;
}
