import React from "react";
import { Box, Typography } from "@mui/material";
import { m, AnimatePresence, useReducedMotion } from "framer-motion";
import { LazyMarkdownPreview } from "@/utils/lazy-loading";
import { MarkdownPreviewSkeleton } from "@/components/ui/skeletons";
import type { GitHubContent } from "@/types";
import { useI18n } from "@/contexts/I18nContext";

/**
 * README预览区域组件属性接口
 */
interface ReadmeSectionProps {
  /** 是否存在README文件 */
  hasReadmeFile: boolean;
  /** README文件内容 */
  readmeContent: string | null;
  /** 是否正在加载README */
  loadingReadme: boolean;
  /** README是否已加载完成 */
  readmeLoaded: boolean;
  /** 是否为小屏幕设备 */
  isSmallScreen: boolean;
  /** 当前分支名称 */
  currentBranch: string;
  /** README文件项对象 */
  readmeFileItem: GitHubContent | null;
  /** 是否正在过渡动画中 */
  isTransitioning?: boolean;
}

/**
 * README 预览区域组件
 *
 * 显示当前目录的 README 文件预览
 */
const ReadmeSection: React.FC<ReadmeSectionProps> = ({
  hasReadmeFile,
  readmeContent,
  loadingReadme,
  readmeLoaded,
  isSmallScreen,
  currentBranch,
  readmeFileItem,
  isTransitioning = false,
}) => {
  const { t } = useI18n();
  const shouldReduceMotion = useReducedMotion();

  if (!hasReadmeFile) {
    return null;
  }

  const hasReadmeContent = typeof readmeContent === "string" && readmeContent.trim().length > 0;
  const shouldShowReadmeSkeleton = !hasReadmeContent && (!readmeLoaded || loadingReadme);
  const readmeExitState = shouldReduceMotion
    ? { opacity: 1, transition: { duration: 0 } }
    : {
        opacity: 0,
        scale: 0.96,
        transition: {
          duration: 0.125,
          ease: [0.4, 0, 0.2, 1] as const,
        },
      };

  return (
    <AnimatePresence mode="wait">
      {!isTransitioning && (
        <m.div initial={{ opacity: 1, scale: 1 }} exit={readmeExitState} style={{ width: "100%" }}>
          <Box
            className="readme-container"
            sx={{
              position: "relative",
              width: "100%",
              mb: 4,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <Typography
              variant="h5"
              sx={{
                fontWeight: 600,
                mb: 2,
                display: "flex",
                alignItems: "center",
                color: "text.primary",
              }}
            />

            {shouldShowReadmeSkeleton ? (
              <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} withTopMargin={false} />
            ) : hasReadmeContent ? (
              <LazyMarkdownPreview
                readmeContent={readmeContent}
                loadingReadme={false}
                isSmallScreen={isSmallScreen}
                lazyLoad={false}
                currentBranch={currentBranch}
                previewingItem={readmeFileItem}
                withTopMargin={false}
              />
            ) : readmeLoaded ? (
              <Typography
                variant="body2"
                sx={{
                  color: "text.secondary",
                  px: { xs: 2, sm: 3, md: 4 },
                  py: { xs: 2, sm: 3 },
                  borderRadius: 2,
                  bgcolor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                {t("ui.readme.empty")}
              </Typography>
            ) : null}
          </Box>
        </m.div>
      )}
    </AnimatePresence>
  );
};

export default ReadmeSection;
