<div align="center">

# Repo-Viewer

基于 Material 设计风格的 GitHub 仓库浏览应用

**[Ask DeepWiki](https://deepwiki.com/UE-DND/Repo-Viewer)**

![Preview Dark](.github/assets/dark.png)

</div>

## 主要功能

- 📁 **仓库浏览**：目录和分支导航，可配置首页展示的文件夹和文件类型
- 🔎 **文件搜索**：在当前分支按文件名和路径搜索，可限定当前目录及扩展名。实时模式在 GitHub 默认分支额外检索正文
- 📄 **文件预览**：可分享的 Markdown、文本、图片和 PDF 链接。PDF 由浏览器或 GitHub 查看器打开
- ⬇️ **文件下载**：支持单文件下载。目录操作菜单可将该版本中站点可见的文件打包成 ZIP，出错时提示失败。固定资料包可在发布时提前生成 ZIP

## 部署指南

公开资料站建议使用静态快照部署。需要实时读取 GitHub 内容的站点可使用 Vercel API 模式。

### 环境变量配置

详见 [.env.example](.env.example)。其中包括必须配置的变量，以及可忽略的变量。

### 使用 Vercel 部署

1. **在GitHub上创建个人访问令牌（PAT）**:
   - 访问 [GitHub设置 → 开发者设置 → 个人访问令牌](https://github.com/settings/personal-access-tokens)
   - 创建一个或多个具有 `Content` 权限的令牌
   - 保存这些令牌，你将在下一步中使用它们

2. **在Vercel上导入你的仓库**:
   - 登录 [Vercel](https://vercel.com)
   - 点击 `Import Project`
   - 选择 `Import Git Repository` 并连接你的GitHub账号
   - 选择本项目

3. **配置环境变量**:
   - 在部署设置页面，找到 `Environment Variables` 部分
   - 添加必要的环境变量

4. **部署应用**:
   - 点击 `Deploy` 按钮
   - Vercel 将自动构建和部署你的应用

### 使用纯静态 / 混合模式部署（GitHub Pages / Cloudflare Pages）

无需 GitHub PAT 与 Vercel Serverless，即可像 MkDocs 一样构建为可托管在任意静态平台的仓库浏览器：

```bash
# 本地 Git 仓库直接构建纯静态产物（默认 2MB 以上大文件自动由访客本机 IP 直连 raw.githubusercontent.com）
DATA_MODE=static vp build

# 可选：打包多个分支、子路径部署并自定义阈值
DATA_MODE=static STATIC_BRANCHES=master,dev STATIC_MAX_FILE_SIZE=2MB VITE_BASE_PATH=/Repo-Viewer/ vp build
```

- 构建产物位于 `dist/`，自动附带 `404.html`（SPA 深链恢复）与 `.nojekyll`，可直接部署至 GitHub Pages（仓库内已提供 [deploy-pages.yml](.github/workflows/deploy-pages.yml) 工作流模板）、Cloudflare Pages 或 Nginx。
- 若仅需从本地普通目录或远端公开仓库 Tarball 构建，可通过 `STATIC_SOURCE=local|remote` 与 `STATIC_SOURCE_DIR` 控制（详见 [.env.example](.env.example)）。

## 许可证

本项目基于 [AGPL-3.0](/LICENSE) 许可开源
