import React from "react";
import ReactDOM from "react-dom/client";
import App from "@/App";
import "@/index.css";
import "github-markdown-css/github-markdown.css";
import ThemeProvider from "@/providers/ThemeProvider";
import { ResponsiveSnackbarProvider } from "@/components/ui/ResponsiveSnackbarProvider";
import { getGithubConfig, isStaticDataMode } from "@/config";
import { ErrorManager, setupGlobalErrorHandlers } from "@/utils/error";
import { prepareInitialContent } from "@/services/github/core/content/hydrationStore";
import { readRepoRoute } from "@/utils/routing/urlManager";

// 设置全局错误处理器
setupGlobalErrorHandlers(ErrorManager);

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error('找不到根元素：请确保 HTML 中存在 id="root" 的元素');
}

if (!isStaticDataMode()) {
  const route = readRepoRoute();
  if (route.path === "" && route.preview === undefined && route.entry === undefined) {
    prepareInitialContent(getGithubConfig().repoBranch);
  }
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <ResponsiveSnackbarProvider>
        <App />
      </ResponsiveSnackbarProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
