import { createContext, useContext } from "react";
import type { PaletteMode } from "@mui/material";

/**
 * 颜色模式上下文类型接口
 */
export interface ColorModeContextType {
  toggleColorMode: () => void;
  toggleAutoMode: () => void;
  mode: PaletteMode;
  isAutoMode: boolean;
}

export const ColorModeContext = createContext<ColorModeContextType | null>(null);

export function useColorMode(): ColorModeContextType {
  const context = useContext(ColorModeContext);
  if (context === null) {
    throw new Error("useColorMode must be used within ThemeProvider");
  }
  return context;
}
