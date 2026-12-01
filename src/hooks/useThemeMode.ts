import { useEffect, useState } from "react";
import type { PaletteMode } from "@mui/material";

type ThemePreference = PaletteMode | "system";

const mediaQuery = "(prefers-color-scheme: dark)";

function getSystemMode(): PaletteMode {
  return globalThis.window?.matchMedia(mediaQuery).matches === true ? "dark" : "light";
}

function getSavedPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem("themeData");
    if (saved !== null) {
      const data = JSON.parse(saved) as { mode?: unknown; isAutoMode?: unknown } | null;
      if (data?.isAutoMode === false && (data.mode === "dark" || data.mode === "light")) {
        return data.mode;
      }
    }
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
  return "system";
}

export function useThemeMode() {
  const [preference, setPreference] = useState(getSavedPreference);
  const [systemMode, setSystemMode] = useState(getSystemMode);
  const isAutoMode = preference === "system";
  const mode = isAutoMode ? systemMode : preference;

  useEffect(() => {
    const scheme = window.matchMedia(mediaQuery);
    const onChange = (event: MediaQueryListEvent): void => {
      setSystemMode(event.matches ? "dark" : "light");
    };
    scheme.addEventListener("change", onChange);
    return () => scheme.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset["theme"] = mode;
    try {
      localStorage.setItem("themeData", JSON.stringify({ mode, isAutoMode }));
    } catch {
      // The current session still uses the selected appearance.
    }
  }, [mode, isAutoMode]);

  return {
    mode,
    isAutoMode,
    toggleColorMode: () => setPreference(mode === "light" ? "dark" : "light"),
    toggleAutoMode: () => setPreference(isAutoMode ? mode : "system"),
  };
}
