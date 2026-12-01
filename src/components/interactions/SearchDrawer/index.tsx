import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { Close as CloseIcon } from "@mui/icons-material";
import { useContentContext } from "@/contexts/unified";
import { useI18n } from "@/contexts/I18nContext";
import { useRepoSearch } from "@/hooks/github/useRepoSearch";
import { getFileName, getParentDirectory, isPlainLinkClick } from "@/utils/routing/urlManager";
import { SearchResults } from "./SearchResults";

export default function SearchDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currentBranch, currentPath, navigateRoute, routeHref } = useContentContext();
  const { t } = useI18n();
  const [keyword, setKeyword] = useState("");
  const [extensionInput, setExtensionInput] = useState("");
  const [onlyHere, setOnlyHere] = useState(false);
  const { searchesContent, result, loading, failed, search } = useRepoSearch(currentBranch);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="repo-search-title"
    >
      <DialogTitle
        id="repo-search-title"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
      >
        {t("search.title")}
        <IconButton onClick={onClose} aria-label={t("search.actions.close")} size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack
            component="form"
            spacing={1.5}
            onSubmit={(event) => {
              event.preventDefault();
              void search(keyword, onlyHere ? currentPath : "", extensionInput);
            }}
          >
            <Stack direction="row" spacing={1} alignItems="stretch">
              <TextField
                autoFocus
                size="small"
                fullWidth
                label={t(searchesContent ? "search.input.contentAndPath" : "search.input.path")}
                value={keyword}
                onChange={(event) => {
                  setKeyword(event.target.value);
                }}
              />
              <Button type="submit" disabled={keyword.trim() === "" || loading} variant="contained">
                {t("search.actions.search")}
              </Button>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
              {t(
                onlyHere && currentPath !== "" ? "search.label.inFolder" : "search.label.inBranch",
                onlyHere && currentPath !== ""
                  ? { branch: currentBranch, path: currentPath }
                  : { branch: currentBranch },
              )}
            </Typography>
            {currentPath !== "" && (
              <FormControlLabel
                control={
                  <Switch
                    checked={onlyHere}
                    onChange={(_event, checked) => {
                      setOnlyHere(checked);
                    }}
                  />
                }
                label={t("search.filter.currentFolder")}
              />
            )}
            <TextField
              size="small"
              label={t("search.filter.extensionLabel")}
              placeholder={t("search.filter.extensionPlaceholder")}
              value={extensionInput}
              onChange={(event) => {
                setExtensionInput(event.target.value);
              }}
            />
          </Stack>

          {loading && <Typography role="status">{t("search.results.loading")}</Typography>}
          {failed && <Alert severity="error">{t("search.results.unavailable")}</Alert>}
          {result !== undefined && (
            <>
              {result.incomplete && (
                <Alert severity="warning">{t("search.results.incomplete")}</Alert>
              )}
              <Typography variant="body2" role="status">
                {t("search.results.count", { count: result.items.length })}
              </Typography>
              {(result.items.length > 0 || !result.incomplete) && (
                <SearchResults
                  items={result.items}
                  keyword={result.keyword}
                  onResultClick={(item, event) => {
                    if (!isPlainLinkClick(event)) {
                      return;
                    }
                    event.preventDefault();
                    navigateRoute({
                      path: getParentDirectory(item.path),
                      branch: item.branch,
                      preview: getFileName(item.path),
                    });
                    onClose();
                  }}
                  getResultHref={(item) =>
                    routeHref({
                      path: getParentDirectory(item.path),
                      branch: item.branch,
                      preview: getFileName(item.path),
                    })
                  }
                />
              )}
            </>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
