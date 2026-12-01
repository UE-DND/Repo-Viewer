/**
 * 静态模式下文件存储位置分类
 * - bundled: 已随静态构建产物打包，同源路径直接读取
 * - remote: 超出体积或扩展名阈值，运行时按本机 IP 直连 raw.githubusercontent.com
 * - lfs: Git LFS 指针文件，外链跳转至 GitHub Raw
 */
export type StaticFileStorage = "bundled" | "remote" | "lfs";

/**
 * GitHub仓库内容项接口
 */
export interface GitHubContent {
  name: string;
  path: string;
  type: "file" | "dir";
  sha: string;
  size?: number;
  download_url: string | null;
  staticStorage?: StaticFileStorage;
  url?: string;
  html_url?: string;
  git_url?: string;
  _links?: {
    self: string;
    git: string;
    html: string;
  };
}

/**
 * 静态快照分支清单条目
 */
export interface StaticBranchManifestEntry {
  branchKey: string;
  commitSha?: string;
  treePath: string;
  fileCount: number;
  bundledCount: number;
  remoteCount: number;
  lfsCount: number;
  bundledBytes: number;
}

/**
 * 静态快照全局清单（manifest.json）
 */
export interface StaticRepoManifest {
  version: number;
  generatedAt: string;
  source: "local-git" | "local-dir" | "remote-tarball";
  maxFileSize: number;
  repo: {
    owner: string;
    name: string;
    defaultBranch: string;
  };
  branches: Record<string, StaticBranchManifestEntry>;
}

/**
 * 静态分支树条目
 */
export interface StaticTreeEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  sha: string;
  size?: number;
  storage?: StaticFileStorage;
  downloadPath?: string;
  remoteUrl?: string;
  htmlUrl?: string;
}

/**
 * 静态分支树载荷（branches/<key>/tree.json）
 */
export interface StaticBranchTreePayload {
  version: number;
  generatedAt: string;
  branch: string;
  branchKey: string;
  commitSha?: string;
  entries: StaticTreeEntry[];
}

/**
 * 面包屑导航段接口
 */
export interface BreadcrumbSegment {
  /** 显示名称 */
  name: string;
  /** 路径 */
  path: string;
}

/**
 * 首屏注水的目录条目
 */
export interface InitialContentDirectoryEntry {
  /** 目录路径，根目录使用空字符串 */
  path: string;
  /** 目录下的内容列表 */
  contents: GitHubContent[];
}

/**
 * 首屏注水的文件条目
 */
export interface InitialContentFileEntry {
  /** 文件在仓库中的路径 */
  path: string;
  /** 文件对应的下载地址 */
  downloadUrl?: string | null;
  /** Git 对象的 SHA */
  sha?: string;
  /** 文件内容（UTF-8 文本或 Base64） */
  content: string;
  /** 内容编码类型，默认为 utf-8 */
  encoding?: "utf-8" | "base64";
}

/**
 * 构建期注入的首屏内容载荷
 */
export interface InitialContentHydrationPayload {
  /** 载荷版本，便于后续演进 */
  version: number;
  /** 生成时间戳（ISO 字符串） */
  generatedAt: string;
  /** 对应的分支名称 */
  branch: string;
  /** 仓库信息 */
  repo: {
    owner: string;
    name: string;
  };
  /** 目录数据列表 */
  directories: InitialContentDirectoryEntry[];
  /** 文件内容列表 */
  files: InitialContentFileEntry[];
  /** 额外元数据（可选） */
  metadata?: Record<string, unknown>;
}
