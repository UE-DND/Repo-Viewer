import React, { useEffect, useState } from "react";
import {
  Box,
  CircularProgress,
  IconButton,
  Paper,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { List as VirtualList, type RowComponentProps, useDynamicRowHeight } from "react-window";
import { alpha } from "@mui/material/styles";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import WrapTextIcon from "@mui/icons-material/WrapText";
import TextRotationNoneIcon from "@mui/icons-material/TextRotationNone";
import type { TextPreviewProps } from "./types";
import { formatFileSize } from "@/utils/format/formatters";
import { useI18n } from "@/contexts/I18nContext";
import { encodeLines, normalizeContentLines } from "@/utils/content/textPreviewLines";
import { detectLanguage } from "@/utils/content/languageDetector";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useContainerSize } from "@/hooks/useContainerSize";

const MONO_FONT_STACK =
  "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', ui-monospace, 'Source Code Pro', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";
const MAX_SYNTACTIC_HIGHLIGHT_CHARS = 400_000;
const MAX_SYNTACTIC_HIGHLIGHT_LINES = 15_000;
const EMPTY_HIGHLIGHTED_LINES: string[] = [];

const PRISM_PALETTES = {
  light: {
    comment: "#6a737d",
    string: "#032f62",
    keyword: "#d73a49",
    fn: "#6f42c1",
    number: "#005cc5",
    punctuation: "#24292e",
    tag: "#22863a",
    variable: "#e36209",
  },
  dark: {
    comment: "#8b949e",
    string: "#a5d6ff",
    keyword: "#ff7b72",
    fn: "#d2a8ff",
    number: "#79c0ff",
    punctuation: "#c9d1d9",
    tag: "#7ee787",
    variable: "#ffa657",
  },
} as const;

interface TextPreviewRowProps {
  highlightedLines: string[];
  escapedLines: string[];
  wrapText: boolean;
  isSmallScreen: boolean;
  lineNumberColumnWidth: string;
  lineNumberFontSize: string;
  contentFontSize: string;
  dividerColor: string;
  lineNumberColor: string;
  lineNumberBg: string;
}

function TextPreviewRow({
  index,
  style,
  ariaAttributes,
  highlightedLines,
  escapedLines,
  wrapText,
  isSmallScreen,
  lineNumberColumnWidth,
  lineNumberFontSize,
  contentFontSize,
  dividerColor,
  lineNumberColor,
  lineNumberBg,
}: RowComponentProps<TextPreviewRowProps>): React.ReactElement {
  return (
    <Box
      style={{ ...style, width: "100%" }}
      {...ariaAttributes}
      sx={{
        display: "flex",
        alignItems: "flex-start",
        minWidth: wrapText ? "100%" : "max-content",
      }}
    >
      <Box
        sx={{
          textAlign: "right",
          userSelect: "none",
          alignSelf: "flex-start",
          py: 0.25,
          px: isSmallScreen ? 0.75 : 1,
          width: `calc(${lineNumberColumnWidth} + ${isSmallScreen ? "6px" : "8px"})`,
          borderRight: `1px solid ${dividerColor}`,
          color: lineNumberColor,
          bgcolor: lineNumberBg,
          position: "sticky",
          left: 0,
          fontSize: lineNumberFontSize,
          flexShrink: 0,
        }}
      >
        {index + 1}
      </Box>
      <Box sx={{ py: 0.25, pr: isSmallScreen ? 2 : 3, pl: isSmallScreen ? 1.5 : 2 }}>
        <Box
          component="span"
          sx={{
            display: "block",
            fontFamily: MONO_FONT_STACK,
            fontSize: contentFontSize,
            lineHeight: 1.6,
            whiteSpace: wrapText ? "pre-wrap" : "pre",
            wordBreak: wrapText ? "break-word" : "normal",
            minWidth: wrapText ? "auto" : "max-content",
            "& code, & .token": { fontFamily: "inherit", fontSize: "inherit" },
            "& code": { background: "transparent", p: 0, borderRadius: 0 },
          }}
          dangerouslySetInnerHTML={{
            __html: highlightedLines[index] ?? escapedLines[index] ?? "\u00A0",
          }}
        />
      </Box>
    </Box>
  );
}

function TextPreviewContent({
  content,
  isSmallScreen,
  previewingItem,
}: Omit<TextPreviewProps, "content" | "loading"> & { content: string }) {
  const theme = useTheme();
  const { t } = useI18n();
  const [wrapText, setWrapText] = useState(false);
  const { copied, copy } = useCopyToClipboard();
  const contentFontSize = isSmallScreen ? "0.78rem" : "0.9rem";
  const lineNumberFontSize = isSmallScreen ? "0.7rem" : "0.9rem";
  const controlButtonSize = isSmallScreen ? 26 : 32;
  const controlIconSize = isSmallScreen ? 14 : 18;

  const normalizedLines = normalizeContentLines(content);
  const lineCount = normalizedLines.length;
  const language = previewingItem?.name !== undefined ? detectLanguage(previewingItem.name) : null;
  const [highlightResult, setHighlightResult] = useState<{ key: string; lines: string[] } | null>(
    null,
  );
  const highlightKey =
    language !== null &&
    content.length <= MAX_SYNTACTIC_HIGHLIGHT_CHARS &&
    lineCount <= MAX_SYNTACTIC_HIGHLIGHT_LINES
      ? `${language}:${content}`
      : null;

  const highlightedLines =
    highlightKey !== null && highlightResult?.key === highlightKey
      ? highlightResult.lines
      : EMPTY_HIGHLIGHTED_LINES;

  useEffect(() => {
    if (highlightKey === null || language === null) {
      return;
    }
    let cancelled = false;
    const runFallback = (): void => {
      void import("@/utils/content/prismHighlightCore")
        .then(({ highlightContent }) => {
          if (!cancelled) {
            setHighlightResult({ key: highlightKey, lines: highlightContent(content, language) });
          }
        })
        .catch(() => {
          // Plain escaped text is already rendered.
        });
    };

    try {
      const worker = new Worker(
        new URL("../../../utils/content/prismHighlighter.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = (event: MessageEvent<string[]>) => {
        worker.terminate();
        if (!cancelled) {
          setHighlightResult({ key: highlightKey, lines: event.data });
        }
      };
      worker.onerror = () => {
        worker.terminate();
        runFallback();
      };
      worker.postMessage({ content, language });
      return () => {
        cancelled = true;
        worker.terminate();
      };
    } catch {
      // Fall back to idle highlighting on main thread when Worker is blocked.
    }

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(runFallback, { timeout: 700 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(runFallback, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [content, highlightKey, language]);

  const escapedLines = encodeLines(normalizedLines);
  const formattedSize = formatFileSize(new TextEncoder().encode(content).length);
  const lineNumberColumnWidth = `${Math.max(2, String(lineCount).length)}ch`;
  const { containerRef, containerSize } = useContainerSize();
  const baseRowHeight =
    parseFloat(contentFontSize) * theme.typography.fontSize * 1.6 + parseFloat(theme.spacing(0.5));
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);

  useEffect(() => {
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const maxContainerHeight = Math.max(220, viewportHeight - (isSmallScreen ? 220 : 280));
  const listHeight = Math.min(maxContainerHeight, lineCount * baseRowHeight);
  const dynamicRowHeight = useDynamicRowHeight({
    defaultRowHeight: baseRowHeight,
    key: `${wrapText}-${containerSize.width}-${contentFontSize}-${lineNumberColumnWidth}-${lineCount}`,
  });

  const isLight = theme.palette.mode === "light";
  const p = PRISM_PALETTES[theme.palette.mode];
  const controlBtnSx = (active: boolean, activeColor: string) => ({
    width: controlButtonSize,
    height: controlButtonSize,
    borderRadius: 2,
    border: `1px solid ${alpha(theme.palette.divider, 0.7)}`,
    color: active ? activeColor : theme.palette.text.secondary,
    bgcolor: active ? alpha(activeColor, 0.12) : "transparent",
    "&:hover": {
      bgcolor: active ? alpha(activeColor, 0.16) : alpha(theme.palette.action.hover, 0.4),
    },
  });

  return (
    <Box sx={{ position: "relative", width: "100%", height: "100%" }}>
      <Paper
        square
        elevation={0}
        sx={{
          width: "100%",
          position: "relative",
          borderRadius: 1,
          overflow: "hidden",
          boxShadow: theme.shadows[1],
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: { xs: "flex-start", sm: "center" },
            justifyContent: "space-between",
            gap: { xs: 1, sm: 1.5 },
            px: { xs: 2, sm: 3 },
            py: { xs: 1.5, sm: 2 },
            bgcolor: alpha(theme.palette.background.paper, isLight ? 0.8 : 0.35),
            borderBottom: `1px solid ${alpha(theme.palette.divider, 0.56)}`,
            backdropFilter: "blur(10px)",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: { xs: 0.25, sm: 0.5 },
              flex: 1,
              minWidth: 0,
              pr: { xs: 0.5, sm: 1 },
            }}
          >
            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 600,
                color: "text.primary",
                wordBreak: "break-all",
                fontSize: { xs: "0.95rem", sm: "1rem" },
                lineHeight: { xs: 1.4, sm: 1.5 },
              }}
            >
              {previewingItem?.name ?? t("ui.text.title")}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                wordBreak: "break-all",
                fontSize: { xs: "0.7rem", sm: "0.75rem" },
                lineHeight: { xs: 1.3, sm: 1.4 },
              }}
            >
              {previewingItem?.path ?? ""} · {t("ui.text.meta.totalLines", { count: lineCount })} ·{" "}
              {formattedSize}
            </Typography>
          </Box>

          <Box
            sx={{ display: "flex", alignItems: "center", gap: { xs: 0.75, sm: 1 }, flexShrink: 0 }}
          >
            <Tooltip title={wrapText ? t("ui.text.disableWrap") : t("ui.text.enableWrap")}>
              <IconButton
                size="small"
                onClick={() => setWrapText((prev) => !prev)}
                sx={{
                  ...controlBtnSx(wrapText, theme.palette.primary.main),
                  boxShadow: wrapText ? theme.shadows[2] : theme.shadows[0],
                }}
              >
                {wrapText ? (
                  <TextRotationNoneIcon sx={{ fontSize: controlIconSize }} />
                ) : (
                  <WrapTextIcon sx={{ fontSize: controlIconSize }} />
                )}
              </IconButton>
            </Tooltip>
            <Tooltip title={copied ? t("ui.text.copied") : t("ui.text.copyAll")}>
              <IconButton
                size="small"
                onClick={() => void copy(content)}
                sx={{
                  ...controlBtnSx(copied, theme.palette.success.main),
                  transition: theme.transitions.create(
                    ["background-color", "box-shadow", "transform"],
                    {
                      duration: theme.transitions.duration.shortest,
                    },
                  ),
                }}
              >
                {copied ? (
                  <CheckRoundedIcon sx={{ fontSize: controlIconSize }} />
                ) : (
                  <ContentCopyRoundedIcon sx={{ fontSize: controlIconSize }} />
                )}
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        <Box
          ref={containerRef}
          className="text-preview__code-container"
          sx={{
            width: "100%",
            height: listHeight,
            maxHeight: maxContainerHeight,
            overflow: "hidden",
            bgcolor: alpha(theme.palette.background.paper, isLight ? 0.95 : 0.16),
            "& .text-preview__code-table": {
              fontFamily: MONO_FONT_STACK,
              fontSize: contentFontSize,
              lineHeight: 1.6,
              color: theme.palette.text.primary,
            },
            "& .token.comment": { color: p.comment, fontStyle: "italic" },
            "& .token.prolog, & .token.doctype, & .token.cdata": { color: p.comment },
            "& .token.punctuation": { color: p.punctuation },
            "& .token.property, & .token.boolean, & .token.number, & .token.constant, & .token.symbol, & .token.attr-name":
              { color: p.number },
            "& .token.tag, & .token.inserted": { color: p.tag },
            "& .token.deleted, & .token.operator, & .token.keyword": { color: p.keyword },
            "& .token.important": { color: p.keyword, fontWeight: "bold" },
            "& .token.selector, & .token.builtin, & .token.atrule, & .token.function, & .token.class-name":
              { color: p.fn },
            "& .token.string, & .token.char, & .token.url, & .token.attr-value, & .token.regex": {
              color: p.string,
            },
            "& .token.variable": { color: p.variable },
            "& .token.entity": { color: p.variable, cursor: "help" },
            "& .token.bold": { fontWeight: "bold" },
            "& .token.italic": { fontStyle: "italic" },
          }}
        >
          <VirtualList
            rowCount={lineCount}
            rowHeight={wrapText ? dynamicRowHeight : baseRowHeight}
            rowComponent={TextPreviewRow}
            rowProps={{
              highlightedLines,
              escapedLines,
              wrapText,
              isSmallScreen,
              lineNumberColumnWidth,
              lineNumberFontSize,
              contentFontSize,
              dividerColor: alpha(theme.palette.divider, 0.3),
              lineNumberColor: alpha(theme.palette.text.secondary, 0.9),
              lineNumberBg: alpha(theme.palette.background.default, 0.35),
            }}
            defaultHeight={listHeight}
            overscanCount={6}
            className="text-preview__code-table"
            style={{ height: listHeight, width: "100%", overflowX: wrapText ? "hidden" : "auto" }}
          />
        </Box>
      </Paper>
    </Box>
  );
}

export default function TextPreview({
  content,
  loading,
  isSmallScreen,
  previewingItem,
}: TextPreviewProps) {
  if (loading) {
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
          minHeight: "220px",
        }}
      >
        <CircularProgress size={28} />
      </Box>
    );
  }
  if (content === null) {
    return null;
  }
  return (
    <TextPreviewContent
      key={`${previewingItem?.path ?? ""}::${content}`}
      content={content}
      isSmallScreen={isSmallScreen}
      previewingItem={previewingItem ?? null}
    />
  );
}
