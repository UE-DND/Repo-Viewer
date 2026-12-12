import { Box, Typography, Link, Container, useTheme } from "@mui/material";
import { getFeaturesConfig } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { usePreviewContext } from "@/contexts/unified";

declare const __APP_VERSION__: string;

function parseFooterLeftText(text: string) {
  if (text.trim() === "") {
    return null;
  }
  const match = /^\[(.+?)\]\((.+?)\)$/.exec(text);
  return match?.[1] !== undefined && match[2] !== undefined
    ? { content: match[1], href: match[2] }
    : { content: text, href: null };
}

export default function Footer() {
  const version = __APP_VERSION__;
  const theme = useTheme();
  const { t } = useI18n();
  const { previewState } = usePreviewContext();

  if (previewState.previewingImageItem !== null) {
    return null;
  }

  const left = parseFooterLeftText(getFeaturesConfig().footer.leftText);
  const credit = (
    <>
      {t("ui.footer.presentedBy")}{" "}
      <Link
        color="primary"
        href="https://github.com/CQUT-OpenProject/Repo-Viewer"
        target="_blank"
        rel="noopener"
        sx={{
          textDecoration: "none",
          transition: "color 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
          "&:hover": { color: theme.palette.primary.dark, textDecoration: "none" },
        }}
      >
        RepoViewer
      </Link>
      {version !== "" && <> {version}</>}
    </>
  );

  const captionFontSize = { xs: "0.6875rem", sm: "0.75rem" };

  return (
    <Box
      component="footer"
      sx={{
        py: { xs: 1.5, sm: 2.5 },
        px: { xs: 1.5, sm: 2 },
        mt: "auto",
        borderTop: "1px solid",
        borderColor: "divider",
        bgcolor: theme.palette.background.default,
        transition: "background-color 0.3s, border-color 0.3s",
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: { xs: "center", sm: left !== null ? "space-between" : "flex-end" },
            gap: { xs: left !== null ? 0.75 : 0, sm: 2 },
          }}
        >
          {left !== null && (
            <>
              {left.href !== null ? (
                <Link
                  href={left.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{
                    textDecoration: "none",
                    fontSize: captionFontSize,
                    color: "text.secondary",
                    transition: "color 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                    "&:hover": { color: theme.palette.primary.main },
                  }}
                >
                  {left.content}
                </Link>
              ) : (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontSize: captionFontSize }}
                >
                  {left.content}
                </Typography>
              )}
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: { xs: "inline", sm: "none" }, fontSize: "0.6875rem", mx: 0.375 }}
              >
                •
              </Typography>
            </>
          )}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontSize: captionFontSize, textAlign: { xs: "center", sm: "right" } }}
          >
            {credit}
          </Typography>
        </Box>
      </Container>
    </Box>
  );
}
