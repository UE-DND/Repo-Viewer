import { alpha, type Components, type Theme } from "@mui/material/styles";
import { g3BorderRadius, G3_PRESETS } from "./g3Curves";

const MOBILE = "@media (max-width:600px)";

export const componentOverrides: Components<Theme> = {
  MuiButton: {
    styleOverrides: {
      root: {
        borderRadius: g3BorderRadius(G3_PRESETS.button),
        padding: "10px 24px",
        boxShadow: "none",
        [MOBILE]: { padding: "8px 16px", fontSize: "0.8rem" },
      },
      contained: { "&:hover": { boxShadow: "0px 2px 4px rgba(0, 0, 0, 0.2)" } },
    },
  },
  MuiIconButton: {
    styleOverrides: {
      root: {
        borderRadius: "50%",
        [MOBILE]: { padding: 8, "& .MuiSvgIcon-root": { fontSize: "1.25rem" } },
      },
    },
  },
  MuiAppBar: {
    styleOverrides: {
      root: ({ theme }) => ({
        boxShadow: "none",
        backgroundColor: theme.palette.background.default,
        color: theme.palette.text.primary,
      }),
    },
  },
  MuiBreadcrumbs: {
    styleOverrides: {
      root: { "& .MuiBreadcrumbs-separator": { margin: "0 8px", [MOBILE]: { margin: "0 4px" } } },
    },
  },
  MuiToolbar: {
    styleOverrides: { root: { [MOBILE]: { minHeight: "56px", padding: "0 16px" } } },
  },
  MuiCard: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: g3BorderRadius(G3_PRESETS.card),
        padding: 16,
        boxShadow: "0px 1px 2px rgba(0, 0, 0, 0.1)",
        backgroundColor: theme.palette.background.paper,
        [MOBILE]: { padding: 12, borderRadius: g3BorderRadius({ ...G3_PRESETS.card, radius: 16 }) },
      }),
    },
  },
  MuiPaper: {
    styleOverrides: {
      rounded: {
        borderRadius: g3BorderRadius(G3_PRESETS.fileListContainer),
        [MOBILE]: { borderRadius: g3BorderRadius({ ...G3_PRESETS.fileListContainer, radius: 12 }) },
      },
      elevation1: { boxShadow: "0px 1px 2px rgba(0, 0, 0, 0.1)" },
    },
  },
  MuiDialog: {
    styleOverrides: {
      paper: {
        borderRadius: g3BorderRadius(G3_PRESETS.dialog),
        padding: 0,
        [MOBILE]: { borderRadius: g3BorderRadius({ ...G3_PRESETS.dialog, radius: 20 }) },
      },
    },
  },
  MuiDialogTitle: {
    styleOverrides: {
      root: {
        fontSize: "1.25rem",
        fontWeight: 500,
        [MOBILE]: { fontSize: "1.1rem", padding: "16px" },
      },
    },
  },
  MuiDialogContent: { styleOverrides: { root: { padding: 24, [MOBILE]: { padding: 16 } } } },
  MuiDialogActions: {
    styleOverrides: { root: { padding: "12px 24px", [MOBILE]: { padding: "8px 16px" } } },
  },
  MuiListItem: {
    styleOverrides: {
      root: {
        borderRadius: g3BorderRadius(G3_PRESETS.fileListItem),
        margin: "4px 0",
        overflow: "visible",
        [MOBILE]: {
          margin: "2px 0",
          minHeight: "36px",
          borderRadius: g3BorderRadius({ ...G3_PRESETS.fileListItem, radius: 8 }),
        },
      },
    },
  },
  MuiListItemButton: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: g3BorderRadius(G3_PRESETS.fileListItem),
        transition: "background-color 0.3s ease",
        "&:hover": {
          backgroundColor: alpha(
            theme.palette.primary.main,
            theme.palette.mode === "light" ? 0.08 : 0.16,
          ),
        },
        [MOBILE]: {
          borderRadius: g3BorderRadius({ ...G3_PRESETS.fileListItem, radius: 8 }),
          py: 0.75,
        },
      }),
    },
  },
  MuiListItemIcon: { styleOverrides: { root: { [MOBILE]: { minWidth: "32px" } } } },
  MuiSwitch: {
    styleOverrides: {
      switchBase: ({ theme }) => ({
        color: theme.palette.mode === "light" ? "#D7E2EA" : theme.palette.divider,
        "&.Mui-checked": { color: theme.palette.secondary.main },
        "&.Mui-checked + .MuiSwitch-track": { backgroundColor: theme.palette.secondary.main },
      }),
      track: ({ theme }) => ({
        backgroundColor: theme.palette.mode === "light" ? "#B5C5D1" : "#3D4E5D",
      }),
    },
  },
  MuiTooltip: {
    styleOverrides: {
      tooltip: ({ theme }) => ({
        backgroundColor: alpha(theme.palette.grey[700], 0.92),
        color: "#fff",
        borderRadius: g3BorderRadius(G3_PRESETS.tooltip),
        padding: "6px 12px",
        fontSize: theme.typography.pxToRem(12),
        maxWidth: 300,
      }),
      popper: { transition: "none !important" },
    },
  },
  MuiSvgIcon: {
    styleOverrides: {
      root: {
        [MOBILE]: { fontSize: "1.25rem" },
        "&.MuiSvgIcon-fontSizeSmall": { [MOBILE]: { fontSize: "1rem" } },
      },
    },
  },
};
