import { AppBar, Toolbar, Typography, Box, useTheme, Collapse } from "@mui/material";
import { LazyMotion, domAnimation } from "framer-motion";
import { AppContextProvider, useContentContext } from "@/contexts/unified";
import MainContent from "@/components/layout/MainContent";
import ToolbarButtons from "@/components/layout/ToolbarButtons";
import { getSiteConfig } from "@/config";
import { isPlainLinkClick } from "@/utils/routing/urlManager";
import { useScrollVisibility } from "@/hooks/useScrollVisibility";
import Footer from "@/components/layout/Footer";
import { PageErrorBoundary, FeatureErrorBoundary } from "@/components/ui/ErrorBoundary";
import { OfflineStatusBanner } from "@/components/ui/OfflineStatusBanner";

/**
 * 应用主组件
 *
 * 应用的根组件，包含顶部导航栏、主内容区和页脚。
 */
const App = () => {
  const theme = useTheme();

  // 使用自定义 Hook 监听滚动位置
  const showBreadcrumbInToolbar = useScrollVisibility(100);

  return (
    <>
      <OfflineStatusBanner />

      <PageErrorBoundary>
        <LazyMotion features={domAnimation}>
          <AppContextProvider>
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                minHeight: "100vh",
              }}
            >
              <AppBar
                position="fixed"
                elevation={0}
                sx={{
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  zIndex: theme.zIndex.appBar,
                }}
              >
                <Toolbar>
                  <Box
                    sx={{
                      flexGrow: 1,
                      minWidth: 0,
                      display: "flex",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <SiteTitle />

                    {/* 面包屑导航（顶部栏）的容器 */}
                    <Collapse
                      in={showBreadcrumbInToolbar}
                      orientation="horizontal"
                      timeout={300}
                      sx={{
                        flexGrow: 1,
                        overflow: "hidden",
                        // 让 horizontal Collapse 的 wrapperInner 撑满，面包屑行与未上移时一致
                        "& .MuiCollapse-wrapperInner": { flexGrow: 1, minWidth: 0 },
                      }}
                    >
                      <Box
                        id="toolbar-breadcrumb-container"
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          minWidth: 0,
                          flexGrow: 1,
                        }}
                      />
                    </Collapse>
                  </Box>
                  <ToolbarButtons />
                </Toolbar>
              </AppBar>

              {/* 占位符，用于为固定的AppBar留出空间 */}
              <Toolbar />

              <FeatureErrorBoundary featureName="MainContent">
                <MainContent showBreadcrumbInToolbar={showBreadcrumbInToolbar} />
              </FeatureErrorBoundary>

              {/* 添加页脚组件 */}
              <Footer />
            </Box>
          </AppContextProvider>
        </LazyMotion>
      </PageErrorBoundary>
    </>
  );
};

function SiteTitle() {
  const { route, routeHref, navigateRoute } = useContentContext();
  const home = { path: "", branch: route.branch };
  return (
    <Typography
      variant="h6"
      component="a"
      href={routeHref(home)}
      sx={{
        color: "inherit",
        textDecoration: "none",
        fontSize: { xs: "0.9rem", sm: "1rem", md: "1.25rem" },
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        flexShrink: 1,
        maxWidth: { xs: 110, sm: 250 },
      }}
      onClick={(event) => {
        if (isPlainLinkClick(event)) {
          event.preventDefault();
          navigateRoute(home);
        }
      }}
    >
      {getSiteConfig().title}
    </Typography>
  );
}

export default App;
