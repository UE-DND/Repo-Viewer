import { Box, Typography, useTheme, alpha, Paper, Stack, Button } from "@mui/material";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { scaleInAnimation } from "@/theme/animations";
import {
  FolderOpen as FolderOpenIcon,
  CloudOff as CloudOffIcon,
  Refresh as RefreshIcon,
  ErrorOutline as ErrorIcon,
} from "@mui/icons-material";

export type EmptyStateType = "empty-directory" | "network-error" | "general-error";

interface EmptyStateProps {
  type: EmptyStateType;
  description?: string;
  onAction?: () => void;
  isSmallScreen?: boolean;
}

const CONFIGS = {
  "empty-directory": {
    icon: FolderOpenIcon,
    title: "此目录为空",
    description: "当前文件夹中没有任何文件或子文件夹",
    actionText: "刷新",
    color: "text.secondary",
  },
  "network-error": {
    icon: CloudOffIcon,
    title: "网络连接错误",
    description: "无法连接到服务器，请检查您的网络连接",
    actionText: "重试",
    color: "error.main",
  },
  "general-error": {
    icon: ErrorIcon,
    title: "出现错误",
    description: "加载内容时发生了错误，请稍后重试",
    actionText: "重试",
    color: "error.main",
  },
} as const;

export default function EmptyState({
  type,
  description,
  onAction,
  isSmallScreen = false,
}: EmptyStateProps) {
  const theme = useTheme();
  const config = CONFIGS[type];
  const Icon = config.icon;

  return (
    <Paper
      elevation={0}
      sx={{
        bgcolor: "transparent",
        animation: `${scaleInAnimation} 0.4s ease-out`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        py: isSmallScreen ? 4 : 6,
        px: isSmallScreen ? 2 : 4,
        minHeight: isSmallScreen ? 200 : 300,
      }}
    >
      <Stack spacing={0} alignItems="center">
        <Box
          sx={{
            width: isSmallScreen ? 80 : 120,
            height: isSmallScreen ? 80 : 120,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            mb: 3,
            bgcolor: alpha(theme.palette.primary.main, 0.08),
            border: `2px solid ${alpha(theme.palette.primary.main, 0.12)}`,
          }}
        >
          <Icon sx={{ fontSize: isSmallScreen ? 40 : 56, color: config.color }} />
        </Box>
        <Typography
          variant={isSmallScreen ? "h6" : "h5"}
          component="h2"
          sx={{
            fontWeight: 600,
            color: "text.primary",
            mb: 1.5,
            fontSize: isSmallScreen ? "1.1rem" : "1.25rem",
          }}
        >
          {config.title}
        </Typography>
        <Typography
          variant="body1"
          sx={{
            color: "text.secondary",
            mb: onAction !== undefined ? 3 : 0,
            maxWidth: isSmallScreen ? 280 : 400,
            lineHeight: 1.6,
            fontSize: isSmallScreen ? "0.875rem" : "1rem",
          }}
        >
          {description?.trim() ? description : config.description}
        </Typography>
        {onAction !== undefined && (
          <Button
            variant="contained"
            size={isSmallScreen ? "medium" : "large"}
            startIcon={<RefreshIcon />}
            onClick={onAction}
            sx={{
              borderRadius: g3BorderRadius(G3_PRESETS.button),
              px: isSmallScreen ? 2 : 3,
              py: isSmallScreen ? 1 : 1.5,
              fontWeight: 500,
              textTransform: "none",
              boxShadow: theme.shadows[2],
              "&:hover": { boxShadow: theme.shadows[4], transform: "translateY(-1px)" },
              "&:active": { transform: "translateY(0px)" },
              transition: theme.transitions.create(["box-shadow", "transform"], {
                duration: theme.transitions.duration.short,
              }),
            }}
          >
            {config.actionText}
          </Button>
        )}
      </Stack>
    </Paper>
  );
}
