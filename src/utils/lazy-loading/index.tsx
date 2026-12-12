import React, { Suspense, lazy, type ComponentType, type ReactNode } from "react";
import { Box, CircularProgress } from "@mui/material";
import { useI18n } from "@/contexts/I18nContext";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { logger } from "@/utils/logging/logger";
import type { MarkdownPreviewProps } from "@/components/preview/markdown/types";
import type { ImagePreviewProps } from "@/components/preview/image/types";
import type { TextPreviewProps } from "@/components/preview/text/types";
import { MarkdownPreviewSkeleton } from "@/components/ui/skeletons";

const KATEX_CDN_URL = "https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css";
let katexStyles: Promise<void> | undefined;

function loadStylesheet(href: string, crossOrigin?: "anonymous"): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    if (crossOrigin !== undefined) {
      link.crossOrigin = crossOrigin;
    }
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`Failed to load stylesheet: ${href}`));
    };
    document.head.append(link);
  });
}

export function loadKatexStyles(): Promise<void> {
  katexStyles ??= loadStylesheet(KATEX_CDN_URL, "anonymous")
    .catch(async () => {
      const { default: href } = await import("katex/dist/katex.min.css?url");
      await loadStylesheet(href);
    })
    .catch((error: unknown) => {
      katexStyles = undefined;
      throw error;
    });
  return katexStyles;
}

class PreviewImportError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

class LazyLoadErrorBoundary extends React.Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(reason: unknown) {
    return { error: reason instanceof Error ? reason : new Error(String(reason)) };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logger.error("懒加载组件错误:", error, errorInfo);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    return error === null ? (
      this.props.children
    ) : (
      <PreviewLoadError error={error} onRetry={this.reset} />
    );
  }
}

function PreviewLoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useI18n();
  // React.lazy caches a rejected import for the lifetime of the page.
  const needsReload = error instanceof PreviewImportError;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "300px",
        gap: 2,
        p: 4,
        textAlign: "center",
      }}
    >
      <Box sx={{ color: "error.main", fontWeight: 600 }}>{t("ui.preview.loadFailed")}</Box>
      <Box sx={{ color: "text.secondary", fontSize: "0.875rem" }}>{error.message}</Box>
      <Box
        component="button"
        type="button"
        onClick={needsReload ? () => window.location.reload() : onRetry}
        sx={{
          mt: 2,
          px: 3,
          py: 1.5,
          backgroundColor: "primary.main",
          color: "primary.contrastText",
          border: "none",
          borderRadius: g3BorderRadius(G3_PRESETS.button),
          cursor: "pointer",
          fontSize: "0.875rem",
          fontWeight: 500,
          "&:hover": { backgroundColor: "primary.dark" },
        }}
      >
        {t(needsReload ? "ui.preview.reloadPage" : "ui.preview.retry")}
      </Box>
    </Box>
  );
}

const DEFAULT_FALLBACK = (
  <Box
    sx={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "300px",
      py: 4,
    }}
  >
    <CircularProgress size={40} />
  </Box>
);

function createLazyPreviewComponent<P extends object>(
  importFn: () => Promise<{ default: ComponentType<P> }>,
  renderFallback?: (props: P) => ReactNode,
) {
  const LazyComponent = lazy(() =>
    importFn().catch((error: unknown) => {
      throw new PreviewImportError(error);
    }),
  );

  return function LazyPreview(props: P) {
    return (
      <LazyLoadErrorBoundary>
        <Suspense fallback={renderFallback?.(props) ?? DEFAULT_FALLBACK}>
          <LazyComponent {...props} />
        </Suspense>
      </LazyLoadErrorBoundary>
    );
  };
}

const loadMarkdownPreview = () => import("@/components/preview/markdown");
const loadImagePreview = () => import("@/components/preview/image");
const loadTextPreview = () => import("@/components/preview/text");

export const LazyMarkdownPreview = createLazyPreviewComponent<MarkdownPreviewProps>(
  loadMarkdownPreview,
  ({ isSmallScreen }) => <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} />,
);

export const LazyImagePreview = createLazyPreviewComponent<ImagePreviewProps>(loadImagePreview);

export const LazyTextPreview = createLazyPreviewComponent<TextPreviewProps>(
  loadTextPreview,
  ({ isSmallScreen }) => <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} />,
);

export const preloadPreviewComponents = (): void => {
  const preload = (): void => {
    for (const [name, loader] of [
      ["Markdown", loadMarkdownPreview],
      ["图片", loadImagePreview],
      ["文本", loadTextPreview],
    ] as const) {
      loader().catch((error: unknown) => {
        logger.debug(`预加载 ${name} 预览组件失败`, error);
      });
    }
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(preload);
  } else {
    window.setTimeout(preload, 1);
  }
};
