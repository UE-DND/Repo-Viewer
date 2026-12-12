import React, { useState } from "react";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Stack,
  Typography,
} from "@mui/material";
import {
  BugReport,
  ErrorOutline,
  ExpandLess,
  ExpandMore,
  Home,
  Refresh,
} from "@mui/icons-material";
import { isDebugMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { logger } from "@/utils/logging/logger";
import { buildAppPath } from "@/utils/routing/basePath";

type ErrorBoundaryLevel = "page" | "feature";

interface ErrorBoundaryState {
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
  retryCount: number;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; level: ErrorBoundaryLevel; componentName: string },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { error: null, errorInfo: null, retryCount: 0 };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logger.error(`[${this.props.componentName}] ${error.message}`, {
      error,
      componentStack: errorInfo.componentStack,
      retryCount: this.state.retryCount,
    });
    this.setState((s) => ({ errorInfo, retryCount: s.retryCount + 1 }));
  }

  resetError = (): void => {
    this.setState({ error: null, errorInfo: null });
  };

  override render(): React.ReactNode {
    const { error, errorInfo, retryCount } = this.state;
    return error === null ? (
      this.props.children
    ) : (
      <ErrorFallback
        error={error}
        errorInfo={errorInfo}
        resetError={this.resetError}
        retryCount={retryCount}
        level={this.props.level}
      />
    );
  }
}

function ErrorFallback({
  error,
  errorInfo,
  resetError,
  retryCount,
  level,
}: {
  error: Error;
  errorInfo: React.ErrorInfo | null;
  resetError: () => void;
  retryCount: number;
  level: ErrorBoundaryLevel;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const isPage = level === "page";
  const { t } = useI18n();
  const message =
    retryCount > 3
      ? t("error.boundary.retryExceeded")
      : error.message || t("error.boundary.unknownError");
  const traces = [
    { title: "错误堆栈", content: error.stack ?? "" },
    ...(errorInfo?.componentStack
      ? [{ title: "组件堆栈", content: errorInfo.componentStack }]
      : []),
  ];

  return (
    <Box
      sx={{
        p: isPage ? 4 : 2,
        minHeight: isPage ? "50vh" : "auto",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Card sx={{ maxWidth: isPage ? 600 : 400, width: "100%", boxShadow: isPage ? 3 : 1 }}>
        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2} alignItems="center">
            <Box sx={{ textAlign: "center" }}>
              <ErrorOutline sx={{ fontSize: isPage ? 64 : 48, color: "error.main", mb: 1 }} />
              <Typography variant={isPage ? "h4" : "h6"} gutterBottom>
                {t(isPage ? "error.boundary.title.page" : "error.boundary.title.feature")}
              </Typography>
            </Box>

            <Alert severity="error" sx={{ width: "100%" }}>
              <AlertTitle>{t("error.boundary.details")}</AlertTitle>
              {message}
            </Alert>

            {retryCount > 0 && (
              <Chip
                label={t("error.boundary.retryCount", { count: retryCount })}
                color="warning"
                size="small"
              />
            )}

            <Stack direction="row" spacing={2} sx={{ width: "100%" }} justifyContent="center">
              <Button
                variant="contained"
                startIcon={<Refresh />}
                onClick={resetError}
                disabled={retryCount > 5}
              >
                重试
              </Button>
              {isPage && (
                <>
                  <Button
                    variant="outlined"
                    startIcon={<Home />}
                    onClick={() => {
                      window.location.href = buildAppPath();
                    }}
                  >
                    回到首页
                  </Button>
                  <Button variant="outlined" onClick={() => window.location.reload()}>
                    刷新页面
                  </Button>
                </>
              )}
            </Stack>

            {isDebugMode() && (
              <Box sx={{ width: "100%" }}>
                <Button
                  startIcon={showDetails ? <ExpandLess /> : <ExpandMore />}
                  onClick={() => setShowDetails((prev) => !prev)}
                  size="small"
                  endIcon={<BugReport />}
                >
                  {showDetails ? "隐藏" : "显示"}堆栈详情
                </Button>
                <Collapse in={showDetails}>
                  <Stack spacing={1} sx={{ mt: 2 }}>
                    {traces.map((trace) => (
                      <Alert key={trace.title} severity="info">
                        <AlertTitle>{trace.title}</AlertTitle>
                        <Box
                          component="pre"
                          sx={{
                            fontSize: "0.75rem",
                            maxHeight: 200,
                            overflow: "auto",
                            bgcolor: "grey.100",
                            p: 1,
                            borderRadius: g3BorderRadius(G3_PRESETS.card),
                            mt: 1,
                          }}
                        >
                          {trace.content}
                        </Box>
                      </Alert>
                    ))}
                  </Stack>
                </Collapse>
              </Box>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}

export const PageErrorBoundary = ({ children }: { children: React.ReactNode }) => (
  <ErrorBoundary level="page" componentName="PageLevel">
    {children}
  </ErrorBoundary>
);

export const FeatureErrorBoundary = ({
  children,
  featureName,
}: {
  children: React.ReactNode;
  featureName: string;
}) => (
  <ErrorBoundary level="feature" componentName={featureName}>
    {children}
  </ErrorBoundary>
);
