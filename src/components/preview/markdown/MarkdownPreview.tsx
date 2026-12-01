import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { remarkAlert } from "remark-github-blockquote-alert";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import { Box, Paper, CircularProgress, useTheme } from "@mui/material";
import type { MarkdownPreviewProps } from "./types";
import { katexOptions } from "./config/katex";
import { loadKatexStyles } from "@/utils/lazy-loading";
import { markdownGlobalStyles } from "./styles/globalStyles";
import { createMarkdownStyles } from "./styles/markdownStyles";
import { createImageLoadingState } from "./utils/imageUtils";
import type { ImageLoadingState } from "./utils/imageUtils";
import { checkLatexCount, createLatexCodeHandler } from "./utils/latexUtils";
import { MarkdownImage } from "./components/MarkdownImage";
import { MarkdownLink } from "./components/MarkdownLink";
import { MarkdownTable } from "./components/MarkdownTable";
import { logger } from "@/utils/logging/logger";
import { MarkdownPreviewSkeleton } from "@/components/ui/skeletons";
import { useContentContext } from "@/contexts/unified";
import { headingId, rehypeHeadingIds } from "./utils/linkNavigation";

const MarkdownPreview = ({
  readmeContent,
  loadingReadme,
  isSmallScreen,
  previewingItem,
  lazyLoad = true,
  currentBranch,
  withTopMargin = true,
}: MarkdownPreviewProps) => {
  const theme = useTheme();
  const { route } = useContentContext();

  // 懒加载状态
  const [shouldRender, setShouldRender] = useState<boolean>(!lazyLoad);
  const markdownRef = useRef<HTMLDivElement>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);

  // 图片加载状态
  const imageStateRef = useRef<ImageLoadingState>(createImageLoadingState());

  // LaTeX公式数量
  const [latexCount, setLatexCount] = useState<number>(0);
  // 检测LaTeX公式数量的回调
  const handleLatexCheck = React.useCallback(() => {
    checkLatexCount(markdownRef, setLatexCount);
  }, []);

  const isLazyLoadEnabled = lazyLoad;
  const hasReadmeContent = typeof readmeContent === "string" && readmeContent.length > 0;
  // 动态加载 katex 样式
  useEffect(() => {
    if (
      shouldRender &&
      typeof readmeContent === "string" &&
      readmeContent.length > 0 &&
      latexCount > 0
    ) {
      loadKatexStyles().catch((error: unknown) => {
        logger.error("加载 KaTeX 样式失败:", error);
      });
    }
  }, [shouldRender, readmeContent, latexCount]);

  // 设置IntersectionObserver监听markdown容器
  useEffect(() => {
    if (!isLazyLoadEnabled || shouldRender) {
      return;
    }

    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting === true) {
          setShouldRender(true);
          // 一旦内容开始加载，就停止观察
          if (observerRef.current !== null && markdownRef.current !== null) {
            observerRef.current.unobserve(markdownRef.current);
          }
        }
      },
      {
        root: null,
        rootMargin: "200px", // 提前200px开始加载
        threshold: 0,
      },
    );

    // 开始观察
    if (markdownRef.current !== null) {
      observerRef.current.observe(markdownRef.current);
    }

    return () => {
      if (observerRef.current !== null) {
        observerRef.current.disconnect();
      }
    };
  }, [isLazyLoadEnabled, shouldRender, hasReadmeContent]);

  // 初始检测LaTeX公式数量
  useEffect(() => {
    if (shouldRender && hasReadmeContent) {
      handleLatexCheck();
    }
  }, [shouldRender, hasReadmeContent, handleLatexCheck]);

  // 清理图片加载计时器
  useEffect(() => {
    const imageState = imageStateRef.current;
    return () => {
      // 组件卸载时清理所有计时器
      imageState.imageTimers.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, []);

  // 创建LaTeX代码处理器
  const latexCodeHandler = createLatexCodeHandler();

  useEffect(() => {
    if (
      route.anchor === undefined ||
      !shouldRender ||
      loadingReadme ||
      markdownRef.current === null
    ) {
      return;
    }
    const id = headingId(route.anchor);
    const heading = Array.from(markdownRef.current.querySelectorAll<HTMLElement>("[id]")).find(
      (element) => element.id === id || element.id === route.anchor,
    );
    heading?.scrollIntoView({ block: "start" });
  }, [
    route.anchor,
    route.path,
    route.preview,
    route.branch,
    shouldRender,
    loadingReadme,
    readmeContent,
  ]);

  if (loadingReadme) {
    return <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} withTopMargin={withTopMargin} />;
  }

  if (!hasReadmeContent) {
    return null;
  }

  return (
    <Box sx={{ position: "relative", width: "100%", height: "100%" }} ref={markdownRef}>
      {/* 添加全局样式组件 */}
      {markdownGlobalStyles}

      <Paper
        square
        elevation={0}
        sx={createMarkdownStyles(theme, latexCount, isSmallScreen, withTopMargin)}
      >
        {shouldRender && (
          <Box
            key={readmeContent}
            className="markdown-body markdown-fade-in"
            data-color-mode={theme.palette.mode}
            data-light-theme="light"
            data-dark-theme="dark"
          >
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkAlert, remarkMath]}
              rehypePlugins={[rehypeRaw, rehypeHeadingIds, [rehypeKatex, katexOptions]]}
              components={{
                a: ({ href, children, node: _node, ...props }) => {
                  if (typeof href !== "string" || href.trim().length === 0) {
                    return <>{children}</>;
                  }

                  return (
                    <MarkdownLink
                      href={href}
                      sourcePath={
                        previewingItem?.path ??
                        (route.path === "" ? "README.md" : `${route.path}/README.md`)
                      }
                      {...props}
                    >
                      {children}
                    </MarkdownLink>
                  );
                },
                img: ({ src, alt, style: imageStyle, ...props }) => {
                  if (typeof src !== "string" || src.trim().length === 0) {
                    return null;
                  }

                  return (
                    <MarkdownImage
                      src={src}
                      alt={alt ?? ""}
                      style={imageStyle}
                      previewingItem={previewingItem ?? null}
                      imageState={imageStateRef.current}
                      currentBranch={currentBranch}
                      {...props}
                    />
                  );
                },
                code: latexCodeHandler,
                table: (props) => <MarkdownTable {...props} />,
              }}
            >
              {readmeContent}
            </ReactMarkdown>
          </Box>
        )}

        {!shouldRender && (
          <Box
            sx={{
              height: "200px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.7,
            }}
          >
            <CircularProgress size={30} />
          </Box>
        )}
      </Paper>
    </Box>
  );
};

export default MarkdownPreview;
