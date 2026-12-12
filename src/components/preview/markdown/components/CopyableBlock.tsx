import {
  useRef,
  type ClassAttributes,
  type HTMLAttributes,
  type ReactNode,
  type TableHTMLAttributes,
} from "react";
import { Box, IconButton, Tooltip, useMediaQuery, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { useI18n } from "@/contexts/I18nContext";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";

function CopyableBlock({
  className,
  topOffset,
  buttonTitle,
  ariaLabel,
  getText,
  children,
}: {
  className?: string;
  topOffset: number;
  buttonTitle: string;
  ariaLabel: string;
  getText: () => string | null;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const { copied, copy } = useCopyToClipboard();
  const isDesktop = useMediaQuery(theme.breakpoints.up("sm"));
  const isLight = theme.palette.mode === "light";

  return (
    <Box
      className={className}
      sx={{
        position: "relative",
        width: "100%",
        "&:hover .md-copy-btn, &:focus-within .md-copy-btn": {
          opacity: 1,
          pointerEvents: "auto",
        },
      }}
    >
      {children}
      <Tooltip
        title={copied ? t("ui.markdown.copy.copied") : buttonTitle}
        placement="left"
        enterDelay={200}
        leaveDelay={150}
        disableHoverListener={!isDesktop}
        disableFocusListener={!isDesktop}
        disableTouchListener={!isDesktop}
      >
        <IconButton
          className="md-copy-btn"
          size="small"
          aria-label={ariaLabel}
          onClick={() => {
            const text = getText();
            if (text !== null) {
              void copy(text);
            }
          }}
          sx={{
            position: "absolute",
            top: theme.spacing(topOffset),
            right: theme.spacing(1),
            width: 28,
            height: 28,
            borderRadius: 10,
            bgcolor: alpha(theme.palette.background.paper, isLight ? 0.92 : 0.4),
            color: copied ? theme.palette.success.main : theme.palette.text.secondary,
            border: `1px solid ${alpha(theme.palette.divider, 0.6)}`,
            boxShadow: theme.shadows[1],
            backdropFilter: "blur(6px)",
            transition: theme.transitions.create(
              ["background-color", "color", "box-shadow", "opacity"],
              {
                duration: theme.transitions.duration.shortest,
              },
            ),
            opacity: { xs: 1, sm: 0 },
            pointerEvents: { xs: "auto", sm: "none" },
            "&:hover": {
              bgcolor: alpha(theme.palette.background.paper, isLight ? 1 : 0.55),
              color: copied ? theme.palette.success.dark : theme.palette.text.primary,
              boxShadow: theme.shadows[2],
            },
            "&:active": { boxShadow: theme.shadows[3] },
            zIndex: 2,
          }}
        >
          {copied ? (
            <CheckRoundedIcon sx={{ fontSize: 16 }} />
          ) : (
            <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
          )}
        </IconButton>
      </Tooltip>
    </Box>
  );
}

export function MarkdownCodeBlock({
  className,
  language,
  content,
  codeProps,
}: {
  className?: string | undefined;
  language?: string | undefined;
  content: string;
  codeProps?: (HTMLAttributes<HTMLElement> & ClassAttributes<HTMLElement>) | undefined;
}) {
  const { t } = useI18n();
  const { children: _children, ...codeAttributes } = (codeProps ?? {}) as Record<string, unknown>;

  return (
    <CopyableBlock
      topOffset={0}
      buttonTitle={t("ui.markdown.copy.button")}
      ariaLabel={t("ui.markdown.copy.aria")}
      getText={() => content}
    >
      <pre
        className={className}
        role="region"
        aria-label={language !== undefined ? `${language} code block` : "Code block"}
        data-language={language}
      >
        <code className={className} {...(codeAttributes as HTMLAttributes<HTMLElement>)}>
          {content}
        </code>
      </pre>
    </CopyableBlock>
  );
}

export function MarkdownTable({
  children,
  className,
  ...props
}: TableHTMLAttributes<HTMLTableElement> & ClassAttributes<HTMLTableElement>) {
  const { t } = useI18n();
  const tableRef = useRef<HTMLTableElement>(null);

  return (
    <CopyableBlock
      className="markdown-table-wrap"
      topOffset={0.5}
      buttonTitle={t("ui.markdown.copy.tableButton")}
      ariaLabel={t("ui.markdown.copy.tableAria")}
      getText={() => {
        const table = tableRef.current;
        if (table === null) {
          return null;
        }
        return Array.from(table.rows, (row) =>
          Array.from(row.cells, (cell) =>
            (cell.textContent ?? "").replace(/[\r\n\t]+/g, " ").trim(),
          ).join("\t"),
        ).join("\n");
      }}
    >
      <Box className="markdown-table-scroll" sx={{ overflowX: "auto", width: "100%" }}>
        <table ref={tableRef} className={className} {...props}>
          {children}
        </table>
      </Box>
    </CopyableBlock>
  );
}
