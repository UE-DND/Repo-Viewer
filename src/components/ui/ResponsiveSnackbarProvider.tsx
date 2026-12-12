import { forwardRef, type ReactNode } from "react";
import { SnackbarProvider, useSnackbar, type CustomContentProps } from "notistack";
import {
  Alert,
  AlertTitle,
  Box,
  GlobalStyles,
  IconButton,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { useI18n } from "@/contexts/I18nContext";

const CustomSnackbar = forwardRef<HTMLDivElement, CustomContentProps>(
  ({ id, message, variant }, ref) => {
    const { closeSnackbar } = useSnackbar();
    const { t } = useI18n();
    const severity = variant === "default" ? "info" : variant;
    const titleKey =
      variant === "success" || variant === "error" || variant === "warning"
        ? `ui.notification.${variant}`
        : "ui.notification.info";

    return (
      <Alert
        ref={ref}
        severity={severity}
        variant="filled"
        sx={{
          width: { xs: "90%", sm: "auto" },
          margin: { xs: "auto", sm: "initial" },
          minWidth: { sm: "344px" },
          alignItems: "center",
          borderRadius: g3BorderRadius(G3_PRESETS.card),
        }}
        action={
          <IconButton
            size="small"
            color="inherit"
            onClick={() => closeSnackbar(id)}
            aria-label={t("ui.notification.close")}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        }
      >
        <AlertTitle sx={{ fontWeight: 500 }}>{t(titleKey)}</AlertTitle>
        <Box sx={{ width: "100%" }}>{message}</Box>
      </Alert>
    );
  },
);

export function ResponsiveSnackbarProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));

  return (
    <SnackbarProvider
      maxSnack={3}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      autoHideDuration={3000}
      dense={isSmallScreen}
      preventDuplicate
      TransitionProps={{ direction: "up" }}
      Components={{
        default: CustomSnackbar,
        success: CustomSnackbar,
        error: CustomSnackbar,
        warning: CustomSnackbar,
        info: CustomSnackbar,
      }}
    >
      <GlobalStyles
        styles={{
          ".notistack-SnackbarContainer": { bottom: "24px !important" },
          ".notistack-MuiContent": {
            borderRadius: `${theme.shape.borderRadius}px !important`,
            boxShadow: `${theme.shadows[3]} !important`,
          },
          ".notistack-MuiContent-success, .notistack-MuiContent-error, .notistack-MuiContent-warning, .notistack-MuiContent-info":
            { padding: "10px 16px !important" },
        }}
      />
      {children}
    </SnackbarProvider>
  );
}
