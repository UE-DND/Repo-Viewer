import { useContext, useState, lazy, Suspense } from "react";
import { Box, CircularProgress, IconButton, Tooltip, useTheme } from "@mui/material";
import {
  DarkMode as DarkModeIcon,
  LightMode as LightModeIcon,
  GitHub as GitHubIcon,
  SearchRounded as SearchIcon,
} from "@mui/icons-material";
import { ColorModeContext } from "@/contexts/colorModeContext";
import { useContentContext } from "@/contexts/unified";
import { useI18n } from "@/contexts/I18nContext";
import { buildGitHubUrl } from "./utils/githubUrl";

const SearchDrawer = lazy(async () => import("@/components/interactions/SearchDrawer"));

export default function ToolbarButtons() {
  const { toggleColorMode } = useContext(ColorModeContext);
  const theme = useTheme();
  const { t } = useI18n();
  const { route, repoOwner, repoName, repositoryReady } = useContentContext();
  const [searchOpen, setSearchOpen] = useState(false);
  const themeLabel = t(
    theme.palette.mode === "dark" ? "ui.toolbar.lightMode" : "ui.toolbar.darkMode",
  );

  return (
    <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0, ml: 1 }}>
      <Tooltip title={t("ui.toolbar.searchFiles")}>
        <span>
          <IconButton
            color="inherit"
            disabled={!repositoryReady}
            onClick={() => {
              setSearchOpen(true);
            }}
            aria-label={t("ui.toolbar.searchFiles")}
          >
            <SearchIcon />
          </IconButton>
        </span>
      </Tooltip>
      {repoOwner !== "" && repoName !== "" && (
        <Tooltip title={t("ui.toolbar.viewOnGitHub")}>
          <IconButton
            component="a"
            color="inherit"
            href={buildGitHubUrl({ repoOwner, repoName }, route)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("ui.toolbar.viewOnGitHub")}
          >
            <GitHubIcon />
          </IconButton>
        </Tooltip>
      )}
      <Tooltip title={themeLabel}>
        <IconButton color="inherit" aria-label={themeLabel} onClick={toggleColorMode}>
          {theme.palette.mode === "dark" ? <LightModeIcon /> : <DarkModeIcon />}
        </IconButton>
      </Tooltip>
      {searchOpen && repositoryReady && (
        <Suspense fallback={<CircularProgress size={20} />}>
          <SearchDrawer
            key={route.branch}
            open={searchOpen}
            onClose={() => {
              setSearchOpen(false);
            }}
          />
        </Suspense>
      )}
    </Box>
  );
}
