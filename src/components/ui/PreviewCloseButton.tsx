import { IconButton, Tooltip, alpha, useTheme, type SxProps, type Theme } from "@mui/material";
import { Close as CloseIcon } from "@mui/icons-material";

export const navigationActionButtonSize = { width: { xs: 36, sm: 40 }, height: { xs: 36, sm: 40 } };

export const getNavActionButtonSx = (theme: Theme, enabled: boolean, slideLeft = false) => ({
  bgcolor: "background.paper",
  color: enabled ? theme.palette.primary.main : "text.disabled",
  boxShadow: "0px 2px 6px rgba(0, 0, 0, 0.05)",
  ...navigationActionButtonSize,
  position: "relative" as const,
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  ...(slideLeft
    ? { "&:not(:active)": { transition: "transform 0.25s cubic-bezier(0.2, 0, 0, 1.5)" } }
    : {}),
  ...(enabled
    ? {
        "&:hover": {
          bgcolor: alpha(theme.palette.primary.main, 0.08),
          boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          ...(slideLeft ? { transform: "translateX(-2px)" } : {}),
        },
        "&:active": {
          boxShadow: "0 1px 4px rgba(0,0,0,0.1)",
          transition: "all 0.18s cubic-bezier(0.3, 0, 0.5, 1)",
          ...(slideLeft ? { transform: "translateX(-4px)" } : {}),
        },
        "&::after": {
          content: '""',
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          backgroundColor: theme.palette.primary.main,
          transition: "all 0.3s cubic-bezier(0.2, 0, 0.3, 1)",
          opacity: 0,
          zIndex: -1,
        },
        "&:active::after": {
          opacity: 0.18,
          transform: "scale(1.3)",
          transition: "all 0.2s cubic-bezier(0, 0.2, 1)",
        },
      }
    : {}),
});

export default function PreviewCloseButton({
  onClick,
  isSmallScreen,
  disabled = false,
  ariaLabel,
  tooltip,
  sx,
}: {
  onClick: () => void;
  isSmallScreen: boolean;
  disabled?: boolean;
  ariaLabel: string;
  tooltip?: string;
  sx?: SxProps<Theme>;
}) {
  const theme = useTheme();
  const button = (
    <IconButton
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      size={isSmallScreen ? "small" : "medium"}
      sx={[
        getNavActionButtonSx(theme, !disabled),
        ...(sx === undefined ? [] : Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <CloseIcon fontSize={isSmallScreen ? "small" : "medium"} />
    </IconButton>
  );

  return tooltip ? (
    <Tooltip title={tooltip}>
      <span>{button}</span>
    </Tooltip>
  ) : (
    button
  );
}
