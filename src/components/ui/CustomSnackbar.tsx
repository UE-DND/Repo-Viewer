import { forwardRef } from "react";
import { Alert, AlertTitle, Box, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useSnackbar } from "notistack";
import type { CustomContentProps } from "notistack";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import { useI18n } from "@/contexts/I18nContext";

const CustomSnackbar = forwardRef<HTMLDivElement, CustomContentProps>(
  ({ id, message, variant }, ref) => {
    const { closeSnackbar } = useSnackbar();
    const { t } = useI18n();

    const severity = variant === "default" ? "info" : variant;
    const title =
      variant === "success"
        ? t("ui.notification.success")
        : variant === "error"
          ? t("ui.notification.error")
          : variant === "warning"
            ? t("ui.notification.warning")
            : t("ui.notification.info");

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
            onClick={() => {
              closeSnackbar(id);
            }}
            aria-label={t("ui.notification.close")}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        }
      >
        <AlertTitle sx={{ fontWeight: 500 }}>{title}</AlertTitle>
        <Box sx={{ width: "100%" }}>{message}</Box>
      </Alert>
    );
  },
);

CustomSnackbar.displayName = "CustomSnackbar";

export default CustomSnackbar;
