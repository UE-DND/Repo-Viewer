import React from "react";
import { Box } from "@mui/material";
import { useI18n } from "@/contexts/I18nContext";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { logger } from "../../logging/logger";

export class PreviewImportError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

export class LazyLoadErrorBoundary extends React.Component<
  { children: React.ReactNode },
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

  override render(): React.ReactNode {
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
          "&:hover": {
            backgroundColor: "primary.dark",
          },
        }}
      >
        {t(needsReload ? "ui.preview.reloadPage" : "ui.preview.retry")}
      </Box>
    </Box>
  );
}
