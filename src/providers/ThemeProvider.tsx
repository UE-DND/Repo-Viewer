import type { ReactNode } from "react";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { createMaterialYouTheme } from "@/theme";
import { ColorModeContext } from "@/contexts/colorModeContext";
import { useThemeMode } from "@/hooks/useThemeMode";
import { I18nProvider } from "@/contexts/I18nContext";

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const colorMode = useThemeMode();
  const theme = createMaterialYouTheme(colorMode.mode);

  return (
    <I18nProvider>
      <ColorModeContext.Provider value={colorMode}>
        <MuiThemeProvider theme={theme}>
          <CssBaseline />
          {children}
        </MuiThemeProvider>
      </ColorModeContext.Provider>
    </I18nProvider>
  );
}
