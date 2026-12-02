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

配置按 `环境变量 > repo-viewer.config.json > 内置默认值` 合并，完整字段与按场景示例见 [配置指南](docs/configuration.md)：

- **[repo-viewer.config.json](repo-viewer.config.json)**：站点展示、首页过滤、预览与静态打包等非敏感配置（可提交至 Git，含 Schema 校验）。
- **环境变量**（模板见 [.env.example](.env.example)）：`GITHUB_REPO`、`GITHUB_TOKEN`、`DATA_MODE`、`BASE_PATH` 等环境差异与密钥配置。

## 部署指南

公开资料站推荐**静态模式**，需要实时同步仓库内容可使用 **Vercel API 模式**。

### 静态模式（GitHub Pages / Cloudflare Pages / 自托管）

- **GitHub Pages**：发布标为 Latest 的正式 Release（`v*` 标签）时，[部署工作流](.github/workflows/deploy-pages.yml) 会自动构建并发布到 [ue-dnd.github.io/Repo-Viewer/](https://ue-dnd.github.io/Repo-Viewer/)。
- **自行构建**：构建产物位于 `dist/`，可直接部署至任意静态托管平台：

```bash
DATA_MODE=static vp build
```

### API 实时模式（Vercel）

1. 导入仓库至 Vercel，在 `Environment Variables` 中配置：
   - `GITHUB_REPO`：目标仓库，如 `owner/repo` 或 `owner/repo@branch`
   - `GITHUB_TOKEN`：GitHub Personal Access Token（可选，推荐仅授予 `Contents: Read-only` 权限，支持多令牌轮换）
2. 点击 **Deploy** 即可完成部署。

本地开发与更多参数说明见 [配置指南](docs/configuration.md)。

## 许可证

本项目基于 [AGPL-3.0](/LICENSE) 许可开源
