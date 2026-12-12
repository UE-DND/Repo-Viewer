import type { Theme, SxProps } from "@mui/material";
import { alpha } from "@mui/material";
import { responsiveG3Styles, g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";

const SYSTEM_FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji'";
const MONO_FONT =
  "var(--fontStack-monospace, ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, 'Liberation Mono', monospace)";

export const createMarkdownStyles = (
  theme: Theme,
  latexCount: number,
  isSmallScreen = false,
): SxProps<Theme> => {
  const isDark = theme.palette.mode === "dark";
  const text = theme.palette.text.primary;
  const secondary = theme.palette.text.secondary;
  const primary = theme.palette.primary.main;
  const paper = theme.palette.background.paper;
  const codeSurface = alpha(primary, isDark ? 0.22 : 0.12);
  const divider = alpha(
    isDark ? theme.palette.common.white : theme.palette.common.black,
    isDark ? 0.2 : 0.15,
  );
  const stripe = alpha(
    isDark ? theme.palette.common.white : theme.palette.common.black,
    isDark ? 0.08 : 0.05,
  );

  return {
    position: "relative",
    py: { xs: 2.5, sm: 3 },
    px: { xs: 2.5, sm: 4 },
    mb: 3,
    borderRadius: responsiveG3Styles.readmeContainer(isSmallScreen),
    bgcolor: "background.paper",
    border: "1px solid",
    borderColor: "divider",

    "& .markdown-body": {
      color: `${text} !important`,
      backgroundColor: "transparent !important",
      fontSize: { xs: "0.875rem", sm: "1rem" },
      lineHeight: 1.7,
      wordBreak: "break-word",
      fontFamily: SYSTEM_FONT,
      boxSizing: "border-box",
      transition: theme.transitions.create(["color", "background-color"], {
        duration: theme.transitions.duration.standard,
      }),
      "& *": { borderColor: `${divider} !important` },
      "& :where(h1, h2, h3, h4, h5, h6)": { color: text },
      "& a": {
        color: primary,
        textDecoration: "none",
        "&:hover": { textDecoration: "underline" },
        "& strong, & em": { color: "inherit" },
      },
      "& strong": { color: text, fontWeight: 600 },
      "& em": { color: text, fontStyle: "italic" },
      "& del": { color: secondary, textDecoration: "line-through" },
      "& p": { my: 2, color: text },
      "& ul, & ol": { listStylePosition: "outside", pl: "2em", my: 2 },
      "& ul": { listStyleType: "disc" },
      "& ol": { listStyleType: "decimal" },
      "& :where(ul, ol) :where(ul, ol)": { my: 1, pl: "1.8em" },
      "& :where(ul, ol) ol": { listStyleType: "lower-roman" },
      "& :where(ul, ol) :where(ul, ol) ol": { listStyleType: "lower-alpha" },
      "& li": { my: 0.75, color: text, "& > p": { my: 1 } },
      "& blockquote": {
        px: 2,
        my: 1,
        borderLeft: `4px solid ${alpha(primary, isDark ? 0.55 : 0.4)}`,
        color: secondary,
      },
      "& hr": { border: 0, borderTop: `1px solid ${divider}`, my: 3 },
      "& .markdown-table-wrap": { my: 2 },
      "& table": {
        width: "100%",
        borderCollapse: "collapse",
        borderSpacing: 0,
        display: "table",
        "& th, & td": {
          p: 1,
          border: `1px solid ${divider}`,
          textAlign: "left",
          color: `${text} !important`,
          backgroundColor: `${paper} !important`,
        },
        "& thead tr, & thead th": {
          fontWeight: 600,
          color: `${theme.palette.primary.contrastText} !important`,
          backgroundColor: `${primary} !important`,
        },
        "& thead th :where(a, strong, em)": { color: "inherit !important" },
        "& tbody tr, & tbody tr:nth-of-type(odd) td": { backgroundColor: `${paper} !important` },
        "& tbody tr:nth-of-type(2n), & tbody tr:nth-of-type(2n) td": {
          backgroundColor: `${stripe} !important`,
        },
      },
      "& table[style*='border: none']": {
        "&, & th, & td, & tbody tr": {
          border: "none !important",
          backgroundColor: "transparent !important",
        },
      },
      "& pre": {
        my: 0,
        py: 0.5,
        px: 2,
        overflow: "hidden",
        borderRadius: g3BorderRadius(G3_PRESETS.card),
        backgroundColor: "transparent",
        border: 0,
        maxWidth: "100%",
        "& > code": {
          display: "block",
          width: "100%",
          maxWidth: "100%",
          fontFamily: MONO_FONT,
          fontSize: { xs: "0.8125rem", sm: "0.875rem" },
          lineHeight: 1.55,
          backgroundColor: codeSurface,
          borderRadius: "inherit",
          border: `1px solid ${alpha(primary, isDark ? 0.45 : 0.28)}`,
          py: 1.5,
          pl: 1.75,
          pr: 2.75,
          color: text,
          boxSizing: "border-box",
          whiteSpace: "pre",
          maxHeight: "min(56vh, 720px)",
          overflow: "auto",
          WebkitOverflowScrolling: "touch",
        },
      },
      "& :not(pre) > code": {
        fontFamily: MONO_FONT,
        fontSize: { xs: "0.8125em", sm: "0.875em" },
        backgroundColor: codeSurface,
        borderRadius: "6px",
        padding: "0.2em 0.4em",
        color: text,
        border: 0,
        boxDecorationBreak: "clone",
        whiteSpace: "break-spaces",
      },
      "& img": {
        maxWidth: "100%",
        borderRadius: g3BorderRadius(G3_PRESETS.image),
        my: 0,
        transition: theme.transitions.create(["opacity", "filter"], {
          duration: theme.transitions.duration.standard,
        }),
        filter: "brightness(1)",
        "&:not(.loaded)": { opacity: 0.7, filter: "brightness(0.95)", transform: "scale(0.98)" },
        "&.failed": {
          filter: "grayscale(0.5) brightness(0.9)",
          border: `1px dashed ${theme.palette.error.main}`,
        },
      },
      "& .math": { fontSize: { xs: "1em", sm: "1.08em" }, margin: "0.5em 0" },
      "& .math-inline": { display: "inline-flex", alignItems: "center", margin: "0 0.25em" },
      "& .katex-display": {
        margin: "1em 0",
        padding: "0.5em 0",
        overflowX: "auto",
        overflowY: "hidden",
        borderRadius: g3BorderRadius(G3_PRESETS.card),
        ...(isDark ? { background: alpha(paper, 0.4) } : {}),
      },
      ...(isDark ? { "& .katex": { color: "#e6e1e5" } } : {}),
      ...(latexCount > 50
        ? {
            "& .katex, & .katex-display": {
              contain: "paint layout style",
              willChange: "transform",
            },
          }
        : {}),
    },
  };
};
