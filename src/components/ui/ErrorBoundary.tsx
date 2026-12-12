import React from "react";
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
  showDetails: boolean;
  retryCount: number;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; level: ErrorBoundaryLevel; componentName: string },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = {
    error: null,
    errorInfo: null,
    showDetails: false,
    retryCount: 0,
  };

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
    this.setState({ error: null, errorInfo: null, showDetails: false });
  };

  toggleDetails = (): void => {
    this.setState((s) => ({ showDetails: !s.showDetails }));
  };

  override render(): React.ReactNode {
    const { error, errorInfo, showDetails, retryCount } = this.state;
    return error === null ? (
      this.props.children
    ) : (
      <ErrorFallback
        error={error}
        errorInfo={errorInfo}
        resetError={this.resetError}
        retryCount={retryCount}
        level={this.props.level}
        toggleDetails={this.toggleDetails}
        showDetails={showDetails}
      />
    );
  }
}

function StackTraceAlert({
  title,
  content,
  mt = 0,
}: {
  title: string;
  content: string;
  mt?: number;
}) {
  return (
    <Alert severity="info" sx={mt > 0 ? { mt } : undefined}>
      <AlertTitle>{title}</AlertTitle>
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
        {content}
      </Box>
    </Alert>
  );
}

function ErrorFallback({
  error,
  errorInfo,
  resetError,
  retryCount,
  level,
  toggleDetails,
  showDetails,
}: {
  error: Error;
  errorInfo: React.ErrorInfo | null;
  resetError: () => void;
  retryCount: number;
  level: ErrorBoundaryLevel;
  toggleDetails: () => void;
  showDetails: boolean;
}) {
  const isPage = level === "page";
  const { t } = useI18n();
  const message =
    retryCount > 3
      ? t("error.boundary.retryExceeded")
      : error.message || t("error.boundary.unknownError");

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
                  onClick={toggleDetails}
                  size="small"
                  endIcon={<BugReport />}
                >
                  {showDetails ? "隐藏" : "显示"}堆栈详情
                </Button>
                <Collapse in={showDetails}>
                  <Box sx={{ mt: 2 }}>
                    <StackTraceAlert title="错误堆栈" content={error.stack ?? ""} />
                    {errorInfo?.componentStack && (
                      <StackTraceAlert title="组件堆栈" content={errorInfo.componentStack} mt={1} />
                    )}
                  </Box>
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
