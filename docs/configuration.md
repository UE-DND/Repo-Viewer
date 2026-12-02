# 配置指南

Repo-Viewer 将配置分为两层，职责清晰、互不重复：

1. **`repo-viewer.config.json`（可选，建议进 Git）**：存放非敏感的站点展示、首页过滤、预览上限与静态快照策略，附带 [`repo-viewer.schema.json`](../repo-viewer.schema.json) 提供编辑器补全与构建期校验。Fork 仓库后修改一次即可在 GitHub Pages、Cloudflare Pages、Vercel 间一致生效。
2. **环境变量（`.env` / 平台 Environment Variables & Secrets）**：存放敏感凭据（`GITHUB_TOKEN`）与部署环境差异项（`DATA_MODE`、`BASE_PATH`、`DOWNLOAD_PROXY_URL`、`LOG_LEVEL`），也可按需覆盖配置文件中的任意字段。

**合并优先级**：`环境变量 > repo-viewer.config.json > 内置默认值`。

---

## 按场景最小配置

### 1. GitHub Pages 静态资料站（推荐公开站点）

- 在仓库 **Settings → Pages** 中将发布来源设为 **GitHub Actions**，自定义域名留空。在 `github-pages` 环境的部署规则中允许 `v*` 标签。
- 以 `v*` 标签发布正式 GitHub Release，并将它设为 Latest。[部署工作流](../.github/workflows/deploy-pages.yml) 将检出该标签，校验快照提交后发布到 [ue-dnd.github.io/Repo-Viewer/](https://ue-dnd.github.io/Repo-Viewer/)。
- 本地 Git 快照也支持在 `GITHUB_REPO` 中指定标签，例如 `GITHUB_REPO=UE-DND/Repo-Viewer@v3.0.0 STATIC_SOURCE=local DATA_MODE=static vp build`。构建前确保该标签已拉取到本地。
- 如需调整打包上限，可设置 Actions Variable `STATIC_MAX_FILE_SIZE`。发布失败时，可以在 Actions 中重跑该 Release 对应的任务。
- 按需编辑仓库根目录的 [`repo-viewer.config.json`](../repo-viewer.config.json) 定制站点标题、首页过滤与静态打包策略。
- 如需为访客提供远端大文件下载代理，可在仓库 Actions Variables 中设置 `DOWNLOAD_PROXY_URL`。

### 2. Vercel 实时 API 站点

在 Vercel 项目 `Environment Variables` 中只需配置 2 项：

- `GITHUB_REPO=owner/repo`（或 `owner/repo@branch`）
- `GITHUB_TOKEN=ghp_xxx`（可选，推荐仅授予 `Contents: Read-only` 权限；多 Token 用逗号或换行分隔，支持 5 分钟故障退避自动轮换）

### 3. 本地开发或本地构建静态包

- 本地开发（API 模式）：复制 [`.env.example`](../.env.example) 为 `.env`，修改 `GITHUB_REPO`（可选加 `GITHUB_TOKEN`），运行 `vp dev`。本地开发与生产环境均统一通过 `/api/github` 代理访问 GitHub，`GITHUB_TOKEN` 绝不会注入浏览器。
- 本地静态构建：`DATA_MODE=static vp build`（不配置 `GITHUB_REPO` 时自动从当前目录 Git 仓库推断目标仓库与分支）。产物输出至 `dist/`（自动附带 `404.html` 与 `.nojekyll`），可直接部署至 GitHub Pages、Cloudflare Pages 或 Nginx。

---

## `repo-viewer.config.json` 说明

```json
{
  "$schema": "./repo-viewer.schema.json",
  "repo": "owner/repo@main",
  "site": {
    "title": "Repo-Viewer",
    "description": "基于MD3设计语言的GitHub仓库浏览应用",
    "keywords": ["GitHub", "仓库", "浏览器", "代码", "查看器"],
    "ogImage": "/icon.svg",
    "footerLeftText": "[我的主页](https://example.com)"
  },
  "homepage": {
    "allowedFolders": ["docs", "src"],
    "allowedFileTypes": ["md", "pdf", "txt"]
  },
  "download": {
    "hideFolders": ["node_modules", "dist"]
  },
  "preview": {
    "maxTextSize": "10MB"
  },
  "static": {
    "maxFileSize": "2MB",
    "remoteExtensions": ["pdf", "mp4"],
    "exclude": ["drafts/**"],
    "remoteRefStrategy": "commit",
    "basePath": "/static-repo"
  }
}
```

- `homepage.allowedFolders` / `homepage.allowedFileTypes`：任一项非空即自动启用首页白名单过滤，均为空时展示全部内容。
- `download.hideFolders`：非空即隐藏对应顶级目录的下载按钮。
- `repo`：可省略；在静态模式下省略时会从本地 Git 自动推断。

---

## 环境变量完整参考

所有变量均使用无前缀名称（无需 `VITE_` 前缀）；Vite 构建期会将公开配置合并后静态注入前端，服务端密钥 `GITHUB_TOKEN` 仅留在 Node/Serverless 运行时与构建脚本中。

### 核心变量

| 变量           | 默认值                                                                                                        | 说明                                                                                                                                                                                       |
| :------------- | :------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_REPO`  | `repo-viewer.config.json` 中的 `repo`（API 前端回退 `CQUT-OpenProject/Repo-Viewer@master`，静态模式自动推断） | 目标仓库，格式 `owner/repo` 或 `owner/repo@branch`（支持含 `/` 的分支如 `owner/repo@release/v2`，也兼容完整 GitHub URL）。省略 `@branch` 时，API 模式默认 `main`，静态模式自动推断默认分支 |
| `GITHUB_TOKEN` | 无                                                                                                            | 仅服务端（`/api/github`）和构建脚本使用，绝不暴露给前端。支持单个 Token 或逗号/换行分隔的多个 Token 轮换                                                                                   |
| `DATA_MODE`    | `api`                                                                                                         | 数据源模式：`api`（实时 GitHub API + `/api/github` 代理）或 `static`（构建期静态快照 + 大文件远端混合读取）                                                                                |

### 站点、展示与网络覆盖

| 变量                         | 默认值                                    | 说明                                                                                   |
| :--------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------- |
| `BASE_PATH`                  | `/`                                       | 应用挂载子路径，例如 GitHub Pages 项目站 `/Repo-Viewer/`                               |
| `DOWNLOAD_PROXY_URL`         | `api` 模式内置代理列表；`static` 模式直连 | 下载/远端文件代理，支持单地址、逗号分隔多地址；设为 `direct` / `none` / `off` 显式直连 |
| `SITE_TITLE`                 | `Repo-Viewer`                             | 站点标题（导航栏与 HTML `<title>`）                                                    |
| `SITE_DESCRIPTION`           | 内置中文描述                              | SEO 描述                                                                               |
| `SITE_KEYWORDS`              | 内置关键词                                | SEO 关键词（逗号分隔）                                                                 |
| `SITE_OG_IMAGE`              | `/icon.svg`                               | Open Graph 分享图路径或完整 URL                                                        |
| `FOOTER_LEFT_TEXT`           | 空                                        | 页脚左侧自定义文案或 `[文本](链接)`                                                    |
| `HOMEPAGE_ALLOWED_FOLDERS`   | 空（不过滤）                              | 首页允许显示的顶级文件夹（逗号分隔，非空即生效）                                       |
| `HOMEPAGE_ALLOWED_FILETYPES` | 空（不过滤）                              | 首页允许显示的顶级文件扩展名（逗号分隔，不含点号，非空即生效）                         |
| `HIDE_DOWNLOAD_FOLDERS`      | 空（不隐藏）                              | 首页隐藏下载按钮的顶级文件夹（逗号分隔，非空即生效）                                   |
| `MAX_TEXT_PREVIEW_SIZE`      | `10MB`                                    | 前端文本 / Markdown 预览体积保护上限（`api` 与 `static` 模式均生效）                   |

### 静态构建与调试（高级）

| 变量                         | 默认值         | 说明                                                                                                                                                                                                                     |
| :--------------------------- | :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STATIC_MAX_FILE_SIZE`       | `2MB`          | 超过该大小的文件走远端读取，支持 `B`/`KB`/`MB`/`GB`，设为 `0` 时所有文件走远端                                                                                                                                           |
| `STATIC_REMOTE_EXTENSIONS`   | 空             | 强制走远端的扩展名列表（逗号分隔，如 `pdf,mp4,zip`）                                                                                                                                                                     |
| `STATIC_EXCLUDE_PATTERNS`    | 空             | 额外排除的路径前缀或 glob 规则（逗号分隔）                                                                                                                                                                               |
| `STATIC_SOURCE`              | `auto`         | 快照来源：`auto`（自动判断本地 Git 或远端 Tarball）、`remote`（强制远端 Tarball）、`local`（本地 Git 历史或目录）、`worktree`（本地工作区文件）、`<dir>` / `local:<dir>`（指定目录）、`worktree:<dir>`（指定目录工作区） |
| `STATIC_REMOTE_REF_STRATEGY` | `commit`       | 远端直连引用策略：`commit`（与快照提交一致）或 `branch`（跟踪分支最新）                                                                                                                                                  |
| `STATIC_BASE_PATH`           | `/static-repo` | 静态快照内部挂载路径（一般无需修改，注意勿与 `BASE_PATH` 混淆）                                                                                                                                                          |
| `LOG_LEVEL`                  | `error`        | 统一日志与调试级别（前端、`/api/github`、Vite CLI 共用）：`silent`（静默）、`error`（仅错误）、`warn`（警告+错误）、`debug`（全量调试日志 + 错误堆栈 + 开发热重载）                                                      |
