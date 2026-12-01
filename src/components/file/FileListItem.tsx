import React, { useId, useState } from "react";
import {
  Box,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from "@mui/material";
import {
  Description as DefaultFileIcon,
  Download as DownloadIcon,
  Folder as FolderIcon,
  MoreVert as MoreIcon,
} from "@mui/icons-material";
import { getFeaturesConfig } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import type { GitHubContent } from "@/types";
import { fileExtensionIcons } from "@/utils/files/fileHelpers";

interface FileListItemProps {
  item: GitHubContent;
  handleItemClick: (item: GitHubContent) => void;
  handleDownloadClick: (item: GitHubContent) => void;
  handleFolderDownloadClick: (item: GitHubContent) => void;
  currentPath: string;
  contents: GitHubContent[];
}

const FileListItem: React.FC<FileListItemProps> = ({
  item,
  handleItemClick,
  handleDownloadClick,
  handleFolderDownloadClick,
  currentPath,
  contents,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const buttonId = useId();
  const menuId = useId();
  const { hideDownload } = getFeaturesConfig();
  const isFolder = item.type === "dir";
  const hideFolderDownload =
    currentPath === "" && hideDownload.enabled && hideDownload.hiddenFolders.includes(item.name);
  const IconComponent = isFolder
    ? FolderIcon
    : (fileExtensionIcons[item.name.split(".").pop()?.toLowerCase() ?? ""] ?? DefaultFileIcon);
  const isNarrowScreen = typeof window !== "undefined" && window.innerWidth < 768;
  const downloadLabel = t("ui.download.file", { name: item.name });
  const actionsLabel = t("ui.download.folderActions", { name: item.name });

  return (
    <ListItem
      disablePadding
      sx={{
        overflow: "visible",
        width: "100%",
        position: "relative",
        minHeight: { xs: "40px", sm: "48px" },
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
      }}
      secondaryAction={
        isFolder ? (
          !hideFolderDownload && (
            <>
              <Tooltip title={actionsLabel}>
                <IconButton
                  id={buttonId}
                  edge="end"
                  aria-label={actionsLabel}
                  aria-haspopup="menu"
                  aria-controls={menuAnchor !== null ? menuId : undefined}
                  aria-expanded={menuAnchor !== null}
                  onClick={(event) => {
                    setMenuAnchor(event.currentTarget);
                  }}
                  sx={{ padding: { xs: 1, sm: 1.5 } }}
                >
                  <MoreIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Menu
                anchorEl={menuAnchor}
                open={menuAnchor !== null}
                onClose={() => {
                  setMenuAnchor(null);
                }}
                slotProps={{ list: { id: menuId, "aria-labelledby": buttonId } }}
              >
                <MenuItem
                  onClick={() => {
                    setMenuAnchor(null);
                    handleFolderDownloadClick(item);
                  }}
                >
                  {t("ui.download.folderZip")}
                </MenuItem>
              </Menu>
            </>
          )
        ) : (
          <Tooltip title={downloadLabel}>
            <IconButton
              edge="end"
              aria-label={downloadLabel}
              onClick={() => {
                handleDownloadClick(item);
              }}
              sx={{ padding: { xs: 1, sm: 1.5 } }}
            >
              <DownloadIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )
      }
    >
      <ListItemButton
        onClick={() => {
          handleItemClick(item);
        }}
        disableRipple={isNarrowScreen && contents.length > 50}
        disableTouchRipple={isNarrowScreen && contents.length > 100}
        sx={{
          borderRadius: g3BorderRadius(G3_PRESETS.fileListItem),
          transition:
            "transform 0.1s ease-in-out, background-color 0.1s ease-in-out, box-shadow 0.1s ease-in-out",
          "&:hover": {
            transform: "translateX(3px)",
            backgroundColor: alpha(theme.palette.primary.main, 0.04),
            boxShadow: "-1px 2px 3px rgba(0, 0, 0, 0.1)",
          },
          pr: { xs: 7, sm: 9 },
          py: { xs: 0.75, sm: 1.25 },
          flex: 1,
          mx: "auto",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            width: "100%",
            minWidth: 0,
            py: { xs: 0.25, sm: 0.5 },
          }}
        >
          <ListItemIcon
            sx={{
              minWidth: { xs: "32px", sm: "40px" },
              mt: "2px",
              mr: { xs: 1, sm: 1.5 },
            }}
          >
            <IconComponent sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" } }} />
          </ListItemIcon>
          <Typography
            variant="body2"
            noWrap
            sx={{ fontSize: { xs: "0.8rem", sm: "0.875rem" }, color: "text.primary" }}
          >
            {item.name}
          </Typography>
        </Box>
      </ListItemButton>
    </ListItem>
  );
};

export default FileListItem;
