import React, {
  useEffect,
  useRef,
  useState,
  type ClassAttributes,
  type HTMLAttributes,
  type PropsWithChildren,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { remarkAlert } from "remark-github-blockquote-alert";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import { Box, Paper, useTheme } from "@mui/material";
import { loadKatexStyles } from "@/utils/lazy-loading";
import { logger } from "@/utils/logging/logger";
import { MarkdownPreviewSkeleton } from "@/components/ui/skeletons";
import { useContentContext } from "@/contexts/unified";
import type { MarkdownPreviewProps } from "./types";
import { createMarkdownStyles } from "./styles/markdownStyles";
import { createImageLoadingState, type ImageLoadingState } from "./utils/imageUtils";
import { MarkdownCodeBlock, MarkdownTable } from "./components/CopyableBlock";
import { MarkdownImage } from "./components/MarkdownImage";
import { MarkdownLink } from "./components/MarkdownLink";
import { headingId, rehypeHeadingIds } from "./utils/linkNavigation";

const KATEX_OPTIONS = {
  throwOnError: false,
  strict: false,
  output: "html",
  trust: true,
  errorCallback: (message: string) => logger.warn("[KaTeX] 公式渲染错误:", message),
  macros: {
    "\\R": "\\mathbb{R}",
    "\\N": "\\mathbb{N}",
    "\\Z": "\\mathbb{Z}",
    "\\C": "\\mathbb{C}",
    "\\Q": "\\mathbb{Q}",
  },
  fleqn: false,
  leqno: false,
  colorIsTextColor: true,
} as const;

type MarkdownCodeProps = PropsWithChildren<
  ClassAttributes<HTMLElement> &
    HTMLAttributes<HTMLElement> & { inline?: boolean; className?: string | undefined }
>;

function MarkdownCode({ inline = false, className, children, ...rest }: MarkdownCodeProps) {
  const normalizedClassName = className ?? "";
  const language = /language-(\w+)/.exec(normalizedClassName)?.[1]?.toLowerCase();
  const isLatexBlock =
    !inline && language !== undefined && ["math", "latex", "tex"].includes(language);
  const content = React.Children.toArray(children)
    .map((c) => (typeof c === "string" ? c : ""))
    .join("")
    .replace(/\n$/, "");
  const codeClassName = normalizedClassName || undefined;

  if (isLatexBlock) {
    return (
      <div className="math math-display" style={{ overflowX: "auto", padding: "0.5em 0" }}>
        {content}
      </div>
    );
  }
  if (!inline && (language !== undefined || content.includes("\n"))) {
    return (
      <MarkdownCodeBlock
        className={codeClassName}
        language={language}
        content={content}
        codeProps={rest}
      />
    );
  }
  return (
    <code className={codeClassName} {...rest}>
      {children}
    </code>
  );
}

export default function MarkdownPreview({
  readmeContent,
  loadingReadme,
  isSmallScreen,
  previewingItem,
}: MarkdownPreviewProps) {
  const theme = useTheme();
  const { route, repoBranch } = useContentContext();
  const markdownRef = useRef<HTMLDivElement>(null);
  const imageStateRef = useRef<ImageLoadingState>(createImageLoadingState());
  const [latexCount, setLatexCount] = useState(0);
  const hasReadmeContent = readmeContent !== null && readmeContent.length > 0;

  useEffect(() => {
    if (hasReadmeContent && latexCount > 0) {
      loadKatexStyles().catch((error: unknown) => logger.error("加载 KaTeX 样式失败:", error));
    }
  }, [hasReadmeContent, latexCount]);

  useEffect(() => {
    if (!hasReadmeContent) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (markdownRef.current === null) {
        return;
      }
      const count = document.querySelectorAll(
        ".katex-display, .katex:not(.katex-display .katex)",
      ).length;
      setLatexCount(count);
      if (count > 50) {
        logger.warn(`检测到${count}个LaTeX公式，已启用性能优化模式`);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hasReadmeContent, readmeContent]);

  useEffect(() => {
    const timers = imageStateRef.current.imageTimers;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    if (route.anchor === undefined || loadingReadme || markdownRef.current === null) {
      return;
    }
    const id = headingId(route.anchor);
    const heading = Array.from(markdownRef.current.querySelectorAll<HTMLElement>("[id]")).find(
      (el) => el.id === id || el.id === route.anchor,
    );
    heading?.scrollIntoView({ block: "start" });
  }, [route.anchor, route.path, route.preview, loadingReadme, readmeContent]);

  if (loadingReadme) {
    return <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} />;
  }
  if (!hasReadmeContent) {
    return null;
  }

  return (
    <Box sx={{ position: "relative", width: "100%", height: "100%" }} ref={markdownRef}>
      <Paper square elevation={0} sx={createMarkdownStyles(theme, latexCount, isSmallScreen)}>
        <Box
          key={readmeContent}
          className="markdown-body markdown-fade-in"
          data-color-mode={theme.palette.mode}
          data-light-theme="light"
          data-dark-theme="dark"
        >
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkAlert, remarkMath]}
            rehypePlugins={[rehypeRaw, rehypeHeadingIds, [rehypeKatex, KATEX_OPTIONS]]}
            components={{
              a: ({ href, children, node: _node, ...props }) =>
                href === undefined || href.trim().length === 0 ? (
                  <>{children}</>
                ) : (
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
                ),
              img: ({ src, alt, style: imageStyle, ...props }) =>
                typeof src !== "string" || src.trim().length === 0 ? null : (
                  <MarkdownImage
                    src={src}
                    alt={alt ?? ""}
                    style={imageStyle}
                    previewingItem={previewingItem ?? null}
                    imageState={imageStateRef.current}
                    repoBranch={repoBranch}
                    {...props}
                  />
                ),
              code: MarkdownCode,
              table: (props) => <MarkdownTable {...props} />,
            }}
          >
            {readmeContent}
          </ReactMarkdown>
        </Box>
      </Paper>
    </Box>
  );
}
