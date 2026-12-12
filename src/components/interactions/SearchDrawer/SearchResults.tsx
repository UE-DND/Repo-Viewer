import type { MouseEvent, ReactElement } from "react";
import {
  Box,
  List as MuiList,
  ListItem,
  ListItemText,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { AutoSizer } from "react-virtualized-auto-sizer";
import { List as VirtualList, useDynamicRowHeight, type RowComponentProps } from "react-window";
import type { RepoSearchItem } from "@/hooks/github/useRepoSearch";
import { useI18n } from "@/contexts/I18nContext";
import { SearchResultItem } from "./SearchResultItem";
import { getHighlightRegex } from "./utils";

interface SearchResultRowData {
  items: RepoSearchItem[];
  highlightRegex: RegExp | null;
  onResultClick: (item: RepoSearchItem, event: MouseEvent<HTMLAnchorElement>) => void;
  getResultHref: (item: RepoSearchItem) => string;
}

function SearchResultRow({
  ariaAttributes,
  index,
  style,
  items,
  highlightRegex,
  onResultClick,
  getResultHref,
}: RowComponentProps<SearchResultRowData>): ReactElement {
  const item = items[index];
  if (item === undefined) {
    return <div style={style} {...ariaAttributes} aria-hidden="true" />;
  }
  return (
    <SearchResultItem
      item={item}
      highlightRegex={highlightRegex}
      onClick={onResultClick}
      href={getResultHref(item)}
      style={style}
      ariaAttributes={ariaAttributes}
    />
  );
}

export function SearchResults({
  items,
  keyword,
  onResultClick,
  getResultHref,
}: {
  items: RepoSearchItem[];
  keyword: string;
  onResultClick: (item: RepoSearchItem, event: MouseEvent<HTMLAnchorElement>) => void;
  getResultHref: (item: RepoSearchItem) => string;
}) {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const { t } = useI18n();
  const listHeight = isSmallScreen ? 300 : 400;
  const highlightRegex = getHighlightRegex(keyword);
  const dynamicRowHeight = useDynamicRowHeight({
    defaultRowHeight: isSmallScreen ? 72 : 88,
    key: keyword,
  });

  if (items.length >= 30) {
    return (
      <Box sx={{ height: listHeight, width: "100%" }}>
        <AutoSizer
          renderProp={({ width, height }) =>
            width === undefined || height === undefined ? null : (
              <VirtualList
                rowCount={items.length}
                rowHeight={dynamicRowHeight}
                rowComponent={SearchResultRow}
                rowProps={{ items, highlightRegex, onResultClick, getResultHref }}
                overscanCount={6}
                tagName="ul"
                style={{
                  height,
                  width,
                  overflowX: "hidden",
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                }}
              />
            )
          }
        />
      </Box>
    );
  }

  return (
    <MuiList sx={{ maxHeight: listHeight, overflowY: "auto", overflowX: "hidden", width: "100%" }}>
      {items.map((item) => (
        <SearchResultItem
          key={`${item.branch}:${item.path}`}
          item={item}
          highlightRegex={highlightRegex}
          onClick={onResultClick}
          href={getResultHref(item)}
        />
      ))}
      {items.length === 0 && (
        <ListItem>
          <ListItemText
            primary={t("search.results.noResults")}
            secondary={t("search.results.noResultsHint")}
            slotProps={{
              primary: { variant: isSmallScreen ? "body2" : "body1" },
              secondary: { variant: isSmallScreen ? "caption" : "body2" },
            }}
          />
        </ListItem>
      )}
    </MuiList>
  );
}
