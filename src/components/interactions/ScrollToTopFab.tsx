import { useEffect, useState } from "react";
import { Fab, Tooltip, Zoom, alpha, useMediaQuery, useTheme } from "@mui/material";
import { KeyboardArrowUp as ArrowUpIcon } from "@mui/icons-material";
import { useI18n } from "@/contexts/I18nContext";
import { scrollToTop } from "@/utils/scroll/scrollUtils";

const shouldShowFab = (): boolean =>
  window.scrollY > 200 && document.body.scrollHeight > window.innerHeight;

export default function ScrollToTopFab() {
  const theme = useTheme();
  const isSmallScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const { t } = useI18n();
  const [isVisible, setIsVisible] = useState(shouldShowFab);
  const [isScrolling, setIsScrolling] = useState(false);

  useEffect(() => {
    let rafId: number | null = null;
    const onScroll = (): void => {
      rafId ??= requestAnimationFrame(() => {
        setIsVisible(shouldShowFab());
        rafId = null;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const handleClick = (): void => {
    if (isScrolling) {
      return;
    }
    setIsScrolling(true);
    void scrollToTop().finally(() => setIsScrolling(false));
  };

  return (
    <Zoom
      in={isVisible}
      timeout={{
        enter: theme.transitions.duration.enteringScreen,
        exit: theme.transitions.duration.leavingScreen,
      }}
      style={{ transitionDelay: isVisible ? "0ms" : "100ms" }}
    >
      <Tooltip title={t("ui.scrollToTop.aria")} placement="left" enterDelay={300}>
        <Fab
          size={isSmallScreen ? "medium" : "large"}
          aria-label={t("ui.scrollToTop.aria")}
          onClick={handleClick}
          disabled={isScrolling}
          sx={{
            position: "fixed",
            bottom: isSmallScreen ? 16 : 24,
            right: isSmallScreen ? 16 : 24,
            zIndex: theme.zIndex.fab,
            bgcolor: theme.palette.primary.main,
            color: theme.palette.primary.contrastText,
            boxShadow: theme.shadows[6],
            "&:hover": {
              bgcolor: alpha(theme.palette.primary.main, 0.9),
              boxShadow: theme.shadows[8],
            },
            "&:active": { transform: "scale(0.95)", boxShadow: theme.shadows[6] },
            transition:
              "background-color 650ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow 800ms cubic-bezier(0.4, 0, 0.2, 1), transform 500ms cubic-bezier(0.4, 0, 0.2, 1)",
            ...(isSmallScreen ? { width: 48, height: 48, minHeight: 48 } : {}),
          }}
        >
          <ArrowUpIcon
            fontSize={isSmallScreen ? "medium" : "large"}
            sx={{
              transition: theme.transitions.create("transform", {
                duration: theme.transitions.duration.short,
              }),
              transform: isScrolling ? "rotate(180deg)" : "rotate(0deg)",
            }}
          />
        </Fab>
      </Tooltip>
    </Zoom>
  );
}
