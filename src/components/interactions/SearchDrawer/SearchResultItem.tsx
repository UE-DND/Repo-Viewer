import type { CSSProperties, MouseEvent } from "react";
import { Box, IconButton, ListItem, ListItemButton, ListItemText, Tooltip } from "@mui/material";
import { GitHub as GitHubIcon } from "@mui/icons-material";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import type { RepoSearchItem } from "@/hooks/github/useRepoSearch";
import { useI18n } from "@/contexts/I18nContext";
import { highlightText } from "./utils";

function renderHighlighted(text: string, regex: RegExp | null, prefix: string) {
  let offset = 0;
  return highlightText(text, regex).map((part) => {
    const start = offset;
    offset += part.text.length;
    return (
      <Box
        component="span"
        key={`${prefix}-${part.highlight ? "h" : "t"}-${start}`}
        sx={part.highlight ? { color: "primary.main", fontWeight: 600 } : undefined}
      >
        {part.text}
      </Box>
    );
  });
}

export function SearchResultItem({
  item,
  highlightRegex,
  onClick,
  href,
  style,
  ariaAttributes,
}: {
  item: RepoSearchItem;
  highlightRegex: RegExp | null;
  onClick: (item: RepoSearchItem, event: MouseEvent<HTMLAnchorElement>) => void;
  href: string;
  style?: CSSProperties;
  ariaAttributes?: { "aria-posinset": number; "aria-setsize": number; role: "listitem" };
}) {
  const { t } = useI18n();
  const githubUrl = item.source === "code-search" ? item.htmlUrl : item.html_url;
  const snippet = item.source === "code-search" ? item.snippet : undefined;

  return (
    <ListItem
      disablePadding
      alignItems="flex-start"
      {...(style !== undefined ? { style } : {})}
      {...ariaAttributes}
    >
      <Box sx={{ display: "flex", width: "100%", gap: 1, alignItems: "flex-start" }}>
        <ListItemButton
          component="a"
          href={href}
          onClick={(e) => onClick(item, e)}
          sx={{
            flex: 1,
            alignItems: "flex-start",
            borderRadius: g3BorderRadius(G3_PRESETS.fileListItem),
          }}
        >
          <ListItemText
            primary={
              <Box component="span" sx={{ overflowWrap: "anywhere" }}>
                {renderHighlighted(item.path, highlightRegex, "path")}
              </Box>
            }
            secondary={
              snippet !== undefined && snippet.length > 0 ? (
                <Box component="span" display="block" mt={0.5}>
                  {renderHighlighted(snippet, highlightRegex, "snippet")}
                </Box>
              ) : null
            }
            slotProps={{
              secondary: {
                component: "div",
                sx: { whiteSpace: "pre-wrap", wordBreak: "break-word", overflowWrap: "anywhere" },
              },
            }}
          />
        </ListItemButton>
        {githubUrl !== undefined && (
          <Tooltip title={t("search.github.open")} placement="left">
            <IconButton
              component="a"
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("search.github.open")}
              sx={{ mt: 1, borderRadius: g3BorderRadius(G3_PRESETS.button) }}
            >
              <GitHubIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </ListItem>
  );
}
