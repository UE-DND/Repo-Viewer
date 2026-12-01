<div align="center">

# Repo-Viewer

基于 Material 设计风格的 GitHub 仓库浏览应用

**[Ask DeepWiki](https://deepwiki.com/UE-DND/Repo-Viewer)**

![Preview Dark](.github/assets/dark.png)

</div>

## 主要功能

- 📁 **仓库浏览**：浏览部署时选定的分支，可配置首页展示的文件夹和文件类型
- 🔎 **文件搜索**：按文件名和路径搜索，可限定当前目录及扩展名。部署分支是 GitHub 默认分支时，实时模式额外检索正文
- 📄 **文件预览**：可分享的 Markdown、文本、图片和 PDF 链接。PDF 由浏览器或 GitHub 查看器打开
- ⬇️ **文件下载**：支持单文件下载。目录操作菜单可将该版本中站点可见的文件打包成 ZIP，出错时提示失败。固定资料包可在发布时提前生成 ZIP

## 配置方式

Repo-Viewer 将配置分为两层（优先级：`环境变量 > repo-viewer.config.json > 内置默认值`）：

- **[repo-viewer.config.json](repo-viewer.config.json)**（可选，提交到 Git）：站点标题、描述、页脚、首页过滤、隐藏下载目录、静态打包策略等非敏感配置，附带 JSON Schema 校验。
- **环境变量**（详见 [.env.example](.env.example) 与 [配置指南](docs/configuration.md)）：`GITHUB_REPO`、`GITHUB_TOKEN`、`DATA_MODE`、`BASE_PATH` 等环境与密钥配置。

## 部署指南

公开资料站建议使用静态快照部署。需要实时读取 GitHub 内容的站点可使用 Vercel API 模式。

### 使用纯静态 / 混合模式部署（GitHub Pages / Cloudflare Pages）

- **GitHub Pages**：推送到 `master` 后，[部署工作流](.github/workflows/deploy-pages.yml) 自动构建该提交的静态快照，并发布到 [ue-dnd.github.io/Repo-Viewer/](https://ue-dnd.github.io/Repo-Viewer/)。也可在 Actions 中选择 `master` 手动重跑并指定文件打包上限。
- **本地 / 自定义 CI 构建**：使用 `DATA_MODE=static` 构建静态站点，目录索引与小文件随站点发布，默认超过 `2MB` 的文件由浏览器从 GitHub 读取：

```bash
# 从当前 Git 仓库自动推断 owner/repo 与分支并构建
DATA_MODE=static vp build

# 指定远端仓库、分支、打包上限与下载代理
DATA_MODE=static GITHUB_REPO=owner/repo@main STATIC_MAX_FILE_SIZE=5MB \
  STATIC_REMOTE_EXTENSIONS=pdf,mp4 DOWNLOAD_PROXY_URL='https://proxy.example.com/?url=' vp build
```

- 每次只打包一个分支。构建产物位于 `dist/`，自动附带 `404.html`（SPA 深链恢复）与 `.nojekyll`，可直接部署至 GitHub Pages、Cloudflare Pages 或 Nginx；子路径部署配置 `BASE_PATH`（例如 `/Repo-Viewer/`）。
- 远端 PDF 的「打开 PDF」链接使用 GitHub 查看器，普通远端 PDF 可通过下载按钮使用代理，Git LFS 文件使用 GitHub 链接。
- 如需从本地普通目录、工作区或远端 Tarball 构建，可通过 `STATIC_SOURCE` 控制（详见 [配置指南](docs/configuration.md)）。

### 使用 Vercel 部署（API 实时模式）

1. **创建 GitHub Personal Access Token（可选，强烈建议）**：
   - 访问 [GitHub 设置 → 开发者设置 → 个人访问令牌](https://github.com/settings/personal-access-tokens) 创建具有 `Contents: Read-only` 权限的令牌。
2. **在 Vercel 导入仓库并配置环境变量**：
   - `GITHUB_REPO`：目标仓库，格式为 `owner/repo` 或 `owner/repo@branch`（如 `UE-DND/Repo-Viewer@master`）
   - `GITHUB_TOKEN`：单个令牌，或用逗号/换行分隔的多个令牌（服务端自动轮换）
3. **点击 Deploy** 完成构建与部署。站点标题、过滤等个性化选项既可直接写在 `repo-viewer.config.json` 中，也可用环境变量覆盖。

## 许可证

本项目基于 [AGPL-3.0](/LICENSE) 许可开源
