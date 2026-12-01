import { useId } from "react";
import { Box, Button, LinearProgress, Paper, Typography } from "@mui/material";
import { useI18n } from "@/contexts/I18nContext";
import { useDownloadContext } from "@/contexts/unified";

export default function DownloadProgress() {
  const { downloadState, cancelDownload } = useDownloadContext();
  const { t } = useI18n();
  const labelId = useId();

  if (downloadState === null) {
    return null;
  }

  const { name, phase } = downloadState;
  const status =
    phase === "archiving"
      ? t("ui.download.archiving", {
          count: downloadState.total,
          completed: downloadState.completed,
        })
      : t("ui.download." + phase);
  const progress =
    phase === "archiving"
      ? Math.floor((downloadState.completed / downloadState.total) * 100)
      : undefined;

  return (
    <Paper
      elevation={3}
      sx={{
        position: "fixed",
        insetInlineStart: { xs: 12, sm: 24 },
        bottom: { xs: 12, sm: 24 },
        zIndex: (theme) => theme.zIndex.appBar + 1,
        width: { xs: "min(calc(100vw - 76px), 320px)", sm: 340 },
        p: 2,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography id={labelId} variant="body2" noWrap title={name}>
            {name}
          </Typography>
          <Typography role="status" variant="caption" color="text.secondary">
            {status}
          </Typography>
        </Box>
        <Button
          size="small"
          onClick={cancelDownload}
          disabled={phase === "saving" || phase === "cancelling"}
          sx={{ flexShrink: 0 }}
        >
          {t("ui.download.cancel")}
        </Button>
      </Box>
      <LinearProgress
        aria-labelledby={labelId}
        variant={progress === undefined ? "indeterminate" : "determinate"}
        {...(progress !== undefined ? { value: progress } : {})}
        sx={{ mt: 1 }}
      />
    </Paper>
  );
}
