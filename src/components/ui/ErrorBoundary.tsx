/**
 * 全局错误边界组件
 *
 * 捕获React组件树中的JavaScript错误并提供优雅的降级UI。
 * 支持页面级和功能级错误边界。
 *
 * @module ErrorBoundary
 * @see {@link ErrorManager} 错误管理器
 * @see {@link PageErrorBoundary} 页面级错误边界快捷组件
 * @see {@link FeatureErrorBoundary} 功能级错误边界快捷组件
 */

import React from "react";
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Stack,
  Alert,
  AlertTitle,
  Chip,
  Collapse,
} from "@mui/material";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import {
  ErrorOutline,
  Refresh,
  BugReport,
  Home,
  ExpandLess,
  ExpandMore,
} from "@mui/icons-material";
import { ErrorManager } from "@/utils/error";
import { isDebugMode } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { buildAppPath } from "@/utils/routing/basePath";

type ErrorBoundaryLevel = "page" | "feature";

interface ErrorBoundaryState {
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
  showDetails: boolean;
  retryCount: number;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  level: ErrorBoundaryLevel;
  componentName: string;
}

interface ErrorFallbackProps {
  error: Error;
  errorInfo: React.ErrorInfo | null;
  resetError: () => void;
  retryCount: number;
  level: ErrorBoundaryLevel;
  toggleDetails: () => void;
  showDetails: boolean;
  reloadPage: () => void;
  goHome: () => void;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      error: null,
      errorInfo: null,
      showDetails: false,
      retryCount: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const { componentName } = this.props;

    // 创建组件错误并交给ErrorManager处理
    const componentError = ErrorManager.createComponentError(
      componentName,
      error.message,
      undefined, // props在这里不容易获取
      {
        componentStack: errorInfo.componentStack,
        stack: error.stack,
        retryCount: this.state.retryCount,
      },
    );

    ErrorManager.captureError(componentError);

    // 更新状态
    this.setState((state) => ({
      errorInfo,
      retryCount: state.retryCount + 1,
    }));
  }

  resetError = (): void => {
    this.setState({
      error: null,
      errorInfo: null,
      showDetails: false,
    });
  };

  toggleDetails = (): void => {
    this.setState((prevState) => ({
      showDetails: !prevState.showDetails,
    }));
  };

  reloadPage = (): void => {
    window.location.reload();
  };

  goHome = (): void => {
    window.location.href = buildAppPath();
  };

  override render(): React.ReactNode {
    const { error, errorInfo, showDetails, retryCount } = this.state;
    const { children, level } = this.props;

    if (error === null) {
      return children;
    }

    return (
      <ErrorFallback
        error={error}
        errorInfo={errorInfo}
        resetError={this.resetError}
        retryCount={retryCount}
        level={level}
        toggleDetails={this.toggleDetails}
        showDetails={showDetails}
        reloadPage={this.reloadPage}
        goHome={this.goHome}
      />
    );
  }
}

const ErrorFallback: React.FC<ErrorFallbackProps> = ({
  error,
  errorInfo,
  resetError,
  retryCount,
  level,
  toggleDetails,
  showDetails,
  reloadPage,
  goHome,
}) => {
  const isPageLevel = level === "page";
  const isDev = isDebugMode();
  const { t } = useI18n();

  const title = t(isPageLevel ? "error.boundary.title.page" : "error.boundary.title.feature");

  const getErrorMessage = (): string => {
    if (retryCount > 3) {
      return t("error.boundary.retryExceeded");
    }
    if (error.message !== "") {
      return error.message;
    }
    return t("error.boundary.unknownError");
  };

  return (
    <Box
      sx={{
        p: isPageLevel ? 4 : 2,
        minHeight: isPageLevel ? "50vh" : "auto",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Card
        sx={{
          maxWidth: isPageLevel ? 600 : 400,
          width: "100%",
          boxShadow: isPageLevel ? 3 : 1,
        }}
      >
        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2} alignItems="center">
            {/* 错误图标和标题 */}
            <Box sx={{ textAlign: "center" }}>
              <ErrorOutline
                sx={{
                  fontSize: isPageLevel ? 64 : 48,
                  color: "error.main",
                  mb: 1,
                }}
              />
              <Typography variant={isPageLevel ? "h4" : "h6"} gutterBottom>
                {title}
              </Typography>
            </Box>

            {/* 错误信息 */}
            <Alert severity="error" sx={{ width: "100%" }}>
              <AlertTitle>{t("error.boundary.details")}</AlertTitle>
              {getErrorMessage()}
            </Alert>

            {/* 重试次数显示 */}
            {retryCount > 0 && (
              <Chip
                label={t("error.boundary.retryCount", { count: retryCount })}
                color="warning"
                size="small"
              />
            )}

            {/* 操作按钮 */}
            <Stack direction="row" spacing={2} sx={{ width: "100%" }} justifyContent="center">
              <Button
                variant="contained"
                startIcon={<Refresh />}
                onClick={resetError}
                disabled={retryCount > 5}
              >
                重试
              </Button>

              {isPageLevel && (
                <>
                  <Button variant="outlined" startIcon={<Home />} onClick={goHome}>
                    回到首页
                  </Button>
                  <Button variant="outlined" onClick={reloadPage}>
                    刷新页面
                  </Button>
                </>
              )}
            </Stack>

            {/* 开发模式下的详细信息 */}
            {isDev && (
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
                    <Alert severity="info">
                      <AlertTitle>错误堆栈</AlertTitle>
                      <Box
                        component="pre"
                        sx={{
                          fontSize: "0.75rem",
                          maxHeight: 200,
                          overflow: "auto",
                          backgroundColor: "grey.100",
                          p: 1,
                          borderRadius: g3BorderRadius(G3_PRESETS.card),
                          mt: 1,
                        }}
                      >
                        {error.stack}
                      </Box>
                    </Alert>

                    {errorInfo?.componentStack && (
                      <Alert severity="info" sx={{ mt: 1 }}>
                        <AlertTitle>组件堆栈</AlertTitle>
                        <Box
                          component="pre"
                          sx={{
                            fontSize: "0.75rem",
                            maxHeight: 200,
                            overflow: "auto",
                            backgroundColor: "grey.100",
                            p: 1,
                            borderRadius: g3BorderRadius(G3_PRESETS.card),
                            mt: 1,
                          }}
                        >
                          {errorInfo.componentStack}
                        </Box>
                      </Alert>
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
};

// 页面级错误边界
export const PageErrorBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ErrorBoundary level="page" componentName="PageLevel">
    {children}
  </ErrorBoundary>
);

// 功能模块级错误边界
export const FeatureErrorBoundary: React.FC<{
  children: React.ReactNode;
  featureName: string;
}> = ({ children, featureName }) => (
  <ErrorBoundary level="feature" componentName={featureName}>
    {children}
  </ErrorBoundary>
);
