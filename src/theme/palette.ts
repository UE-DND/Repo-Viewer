import { alpha, type PaletteMode, type PaletteOptions } from "@mui/material/styles";

const SECONDARY = {
  main: "#6ADFA3",
  light: "#E8FBF2",
  dark: "#4BC98A",
  contrastText: "#0B1F33",
};

export function getPalette(mode: PaletteMode): PaletteOptions {
  if (mode === "light") {
    return {
      mode,
      primary: { main: "#055088", light: "#DCEEF5", dark: "#0B416B", contrastText: "#FFFFFF" },
      secondary: SECONDARY,
      error: { main: "#B42318", light: "#FEE4E2", dark: "#912018", contrastText: "#FFFFFF" },
      success: { main: "#1E714F", light: "#D1FADF", dark: "#05603A", contrastText: "#FFFFFF" },
      background: { default: "#F7FAFC", paper: "#FFFFFF" },
      text: { primary: "#0B1F33", secondary: "#526577", disabled: alpha("#0B1F33", 0.38) },
      divider: "#D7E2EA",
    };
  }
  return {
    mode,
    primary: { main: "#9FC1F9", light: "#C5D9FC", dark: "#B8DCEB", contrastText: "#0B1F33" },
    secondary: SECONDARY,
    error: { main: "#FFAAA3", light: "#FEE4E2", dark: "#B42318", contrastText: "#0B1F33" },
    success: { main: "#8BE4BB", light: "#D1FADF", dark: "#1E714F", contrastText: "#0B1F33" },
    background: { default: "#1C1B1F", paper: "#2D2C34" },
    text: { primary: "#E6E1E5", secondary: "#CAC4D0", disabled: alpha("#E6E1E5", 0.38) },
    divider: "#49454F",
  };
}
