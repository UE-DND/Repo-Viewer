import {
  Box,
  Breadcrumbs,
  Typography,
  Link,
  alpha,
  useTheme,
  IconButton,
  Tooltip,
} from "@mui/material";
import {
  HomeRounded as HomeIcon,
  ChevronRight as ChevronRightIcon,
  ArrowBack as ArrowBackIcon,
} from "@mui/icons-material";
import { useI18n } from "@/contexts/I18nContext";
import { useContentContext } from "@/contexts/unified";
import { isPlainLinkClick } from "@/utils/routing/urlManager";
import { g3BorderRadius, G3_PRESETS } from "@/theme/g3Curves";
import PreviewCloseButton, {
  getNavActionButtonSx,
  navigationActionButtonSize,
} from "@/components/ui/PreviewCloseButton";

export const contentSectionSpacing = { xs: 1.5, sm: 2.25 };

interface BreadcrumbNavigationProps {
  breadcrumbSegments: { name: string; path: string }[];
  handleBreadcrumbClick: (path: string) => void;
  breadcrumbsMaxItems: number;
  isSmallScreen: boolean;
  compact?: boolean;
  showBackButton?: boolean;
  onBack?: () => void;
}

export default function BreadcrumbNavigation({
  breadcrumbSegments,
  handleBreadcrumbClick,
  breadcrumbsMaxItems,
  isSmallScreen,
  compact = false,
  showBackButton = true,
  onBack,
}: BreadcrumbNavigationProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { routeHref } = useContentContext();

  const parentSegment = breadcrumbSegments.at(-2);
  const canGoUp = parentSegment !== undefined;
  const fontSize = compact ? { xs: "0.7rem", sm: "0.8rem" } : { xs: "0.75rem", sm: "inherit" };

  const getSegmentSx = (isHome: boolean, isLast: boolean) => ({
    display: "flex",
    alignItems: "center",
    px: isHome
      ? compact
        ? { xs: 0.25, sm: 1.75 }
        : { xs: 0.5, sm: 1.75 }
      : { xs: 1.25, sm: 1.75 },
    py: compact ? { xs: 0.25, sm: 0.4 } : { xs: 0.5, sm: 0.75 },
    borderRadius: g3BorderRadius(G3_PRESETS.breadcrumbItem),
    height: compact ? { xs: "24px", sm: "28px" } : { xs: "28px", sm: "36px" },
    minWidth: isHome ? { xs: compact ? "24px" : "28px", sm: "auto" } : "auto",
    justifyContent: isHome ? "center" : "flex-start",
    fontSize,
    boxSizing: "border-box" as const,
    maxWidth: isLast ? (isSmallScreen ? "120px" : "250px") : isSmallScreen ? "90px" : "220px",
    bgcolor: isLast
      ? alpha(theme.palette.primary.main, 0.06)
      : isHome
        ? alpha(theme.palette.primary.main, 0.08)
        : "transparent",
    fontWeight: isLast || isHome ? 500 : 400,
    ...(isLast
      ? {}
      : {
          position: "relative" as const,
          whiteSpace: "nowrap" as const,
          transition: "all 0.2s",
          "&:hover": {
            bgcolor: alpha(theme.palette.primary.main, isHome ? 0.12 : 0.04),
            color: isHome ? theme.palette.primary.main : alpha(theme.palette.primary.main, 0.9),
            transform: "translateY(-1px)",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
          },
        }),
  });

  const renderLabel = (name: string, isHome: boolean, isLast: boolean) =>
    isHome ? (
      <Box
        component="span"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: theme.palette.primary.main,
          width: { xs: 20, sm: 24 },
          height: { xs: 20, sm: 24 },
          borderRadius: "50%",
          flexShrink: 0,
          position: "relative",
          transition: "all 0.2s",
          ...(isLast ? {} : { ".MuiLink-root:hover &": { transform: "rotate(-5deg)" } }),
        }}
      >
        <HomeIcon sx={{ fontSize: { xs: "0.9rem", sm: "1.1rem" } }} />
      </Box>
    ) : (
      <Box
        component="span"
        sx={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          display: "block",
        }}
      >
        {name}
      </Box>
    );

  return (
    <Box
      sx={{
        mb: compact ? 0 : contentSectionSpacing,
        position: "relative",
        display: "flex",
        alignItems: "center",
        overflow: "visible",
        zIndex: 1,
        width: compact ? "100%" : "auto",
        minWidth: 0,
      }}
    >
      <Breadcrumbs
        aria-label="breadcrumb"
        separator={<ChevronRightIcon fontSize="small" color="action" />}
        maxItems={breadcrumbsMaxItems}
        itemsBeforeCollapse={isSmallScreen ? 1 : 2}
        itemsAfterCollapse={isSmallScreen ? 1 : 2}
        sx={{
          px: compact ? { xs: 0.75, sm: 1 } : { xs: 1, sm: 1.2 },
          py: compact ? { xs: 0.5, sm: 0.6 } : { xs: 0.75, sm: 1 },
          bgcolor: compact ? "transparent" : "background.paper",
          borderRadius: g3BorderRadius(G3_PRESETS.breadcrumb),
          boxShadow: compact ? "none" : "0px 2px 6px rgba(0, 0, 0, 0.05)",
          "& .MuiBreadcrumbs-ol": {
            alignItems: "center",
            flexWrap: "nowrap",
            width: "100%",
            overflow: "visible",
            position: "relative",
          },
          "& .MuiBreadcrumbs-li": {
            whiteSpace: "nowrap",
            maxWidth: isSmallScreen ? "90px" : "200px",
            overflow: "visible",
            textOverflow: "ellipsis",
            display: "inline-block",
            position: "relative",
            fontSize,
          },
          "& .MuiBreadcrumbs-separator": { mx: { xs: 0.5, sm: 1 } },
          "& .MuiBreadcrumbs-collapsed": {
            color: theme.palette.primary.main,
            bgcolor: alpha(theme.palette.primary.main, 0.07),
            borderRadius: g3BorderRadius(G3_PRESETS.breadcrumbItem),
            px: { xs: 0.5, sm: 1 },
            py: 0.2,
            mx: { xs: 0.25, sm: 0.5 },
            fontWeight: 500,
            fontSize: { xs: "0.7rem", sm: "0.75rem" },
            position: "relative",
            zIndex: 1,
            "&:hover": {
              bgcolor: alpha(theme.palette.primary.main, 0.12),
              transform: "scale(1.05)",
              transition: "all 0.2s",
            },
          },
          overflowX: "auto",
          overflowY: "visible",
          whiteSpace: "nowrap",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
          "&::-webkit-scrollbar": { display: "none" },
          flexGrow: 1,
          minWidth: 0,
          mr: { xs: 0.75, sm: 1.5 },
        }}
      >
        {breadcrumbSegments.map((segment, index) => {
          const isLast = index === breadcrumbSegments.length - 1;
          const isHome = segment.path === "";
          return isLast ? (
            <Typography key={segment.path} color="text.primary" sx={getSegmentSx(isHome, true)}>
              {renderLabel(segment.name, isHome, true)}
            </Typography>
          ) : (
            <Link
              key={segment.path}
              underline="none"
              color={isHome ? "primary" : "inherit"}
              href={routeHref({ path: segment.path })}
              onClick={(event) => {
                if (isPlainLinkClick(event)) {
                  event.preventDefault();
                  handleBreadcrumbClick(segment.path);
                }
              }}
              sx={getSegmentSx(isHome, false)}
              aria-label={
                isHome
                  ? t("ui.breadcrumb.toHome.aria")
                  : t("ui.breadcrumb.toSegment.aria", { name: segment.name })
              }
            >
              {renderLabel(segment.name, isHome, false)}
            </Link>
          );
        })}
      </Breadcrumbs>

      {(!compact || onBack !== undefined) &&
        (showBackButton ? (
          onBack !== undefined ? (
            <PreviewCloseButton
              onClick={onBack}
              isSmallScreen={isSmallScreen}
              ariaLabel={t("ui.breadcrumb.back.tooltip.closePreview")}
              tooltip={t("ui.breadcrumb.back.tooltip.closePreview")}
            />
          ) : (
            <Tooltip
              title={t(
                canGoUp
                  ? "ui.breadcrumb.back.tooltip.canGoUp"
                  : "ui.breadcrumb.back.tooltip.atRoot",
              )}
            >
              <span>
                <IconButton
                  onClick={() => {
                    if (parentSegment !== undefined) {
                      handleBreadcrumbClick(parentSegment.path);
                    }
                  }}
                  disabled={!canGoUp}
                  aria-label={t("ui.breadcrumb.back.aria")}
                  size={isSmallScreen ? "small" : "medium"}
                  sx={getNavActionButtonSx(theme, canGoUp, true)}
                >
                  <ArrowBackIcon
                    fontSize={isSmallScreen ? "small" : "medium"}
                    sx={{
                      transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                      ".MuiIconButton-root:active &": { transform: "translateX(-1px)" },
                    }}
                  />
                </IconButton>
              </span>
            </Tooltip>
          )
        ) : (
          <Box
            aria-hidden
            sx={{
              ...navigationActionButtonSize,
              borderRadius: "50%",
              flexShrink: 0,
              bgcolor: theme.palette.background.paper,
              boxShadow: "0px 2px 6px rgba(0, 0, 0, 0.05)",
              opacity: 0.45,
            }}
          />
        ))}
    </Box>
  );
}
