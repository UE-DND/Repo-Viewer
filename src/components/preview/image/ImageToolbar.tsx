import { Box, IconButton, Typography, alpha, useTheme } from "@mui/material";
import {
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  RotateLeft as RotateLeftIcon,
  RotateRight as RotateRightIcon,
} from "@mui/icons-material";
import type { ImageToolbarProps } from "./types";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { useI18n } from "@/contexts/I18nContext";

export default function ImageToolbar({
  error,
  scale,
  isSmallScreen,
  zoomIn,
  zoomOut,
  resetTransform,
  handleRotateLeft,
  handleRotateRight,
}: ImageToolbarProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const iconSize = isSmallScreen ? "small" : "medium";

  const buttonSx = {
    color: theme.palette.text.primary,
    borderRadius: g3BorderRadius(G3_PRESETS.button),
    flexShrink: 0,
    "&:hover": { bgcolor: alpha(theme.palette.text.primary, 0.08) },
    p: isSmallScreen ? "6px" : "8px",
    height: isSmallScreen ? "32px" : "36px",
    width: isSmallScreen ? "32px" : "36px",
  };

  const actions = [
    {
      key: "zoomOut",
      label: t("ui.image.zoomOut"),
      onClick: zoomOut,
      icon: <ZoomOutIcon fontSize={iconSize} />,
    },
    {
      key: "reset",
      label: t("ui.image.reset"),
      onClick: resetTransform,
      wide: true,
      icon: (
        <Typography
          variant={isSmallScreen ? "caption" : "body2"}
          sx={{ fontWeight: 500, minWidth: isSmallScreen ? "32px" : "40px", textAlign: "center" }}
        >
          {Math.round(scale * 100)}%
        </Typography>
      ),
    },
    {
      key: "zoomIn",
      label: t("ui.image.zoomIn"),
      onClick: zoomIn,
      icon: <ZoomInIcon fontSize={iconSize} />,
    },
    {
      key: "rotateLeft",
      label: t("ui.image.rotateLeft"),
      onClick: handleRotateLeft,
      icon: <RotateLeftIcon fontSize={iconSize} />,
    },
    {
      key: "rotateRight",
      label: t("ui.image.rotateRight"),
      onClick: handleRotateRight,
      icon: <RotateRightIcon fontSize={iconSize} />,
    },
  ];

  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        px: isSmallScreen ? 1 : 1.5,
        pt: isSmallScreen ? "8px" : "12px",
        pb: isSmallScreen ? "calc(8px + env(safe-area-inset-bottom, 0px))" : "12px",
        flexShrink: 0,
        bgcolor: theme.palette.mode === "dark" ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.8)",
        backdropFilter: "blur(8px)",
        borderTop: "1px solid",
        borderColor: "divider",
        minHeight: isSmallScreen ? "64px" : "72px",
        boxShadow:
          theme.palette.mode === "dark"
            ? "0 -2px 8px rgba(0,0,0,0.15)"
            : "0 -2px 8px rgba(0,0,0,0.06)",
      }}
    >
      <Box
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: isSmallScreen ? 0 : 0.25,
          bgcolor: alpha(theme.palette.background.paper, 0.95),
          backdropFilter: "blur(10px)",
          boxShadow: `0 4px 12px ${alpha(theme.palette.common.black, 0.15)}`,
          borderRadius: g3BorderRadius(G3_PRESETS.card),
          px: isSmallScreen ? 0.5 : 1,
          py: isSmallScreen ? 0.25 : 0.5,
          height: isSmallScreen ? "40px" : "48px",
          maxWidth: "100%",
          overflow: "auto",
        }}
      >
        {actions.map(({ key, label, onClick, icon, wide }) => (
          <IconButton
            key={key}
            onClick={onClick}
            disabled={error}
            size="small"
            aria-label={label}
            title={label}
            sx={
              wide
                ? {
                    ...buttonSx,
                    width: isSmallScreen ? "52px" : "60px",
                    minWidth: isSmallScreen ? "52px" : "60px",
                  }
                : buttonSx
            }
          >
            {icon}
          </IconButton>
        ))}
      </Box>
    </Box>
  );
}
