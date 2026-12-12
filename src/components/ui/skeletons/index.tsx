import {
  Box,
  List,
  ListItem,
  ListItemIcon,
  Paper,
  Skeleton,
  alpha,
  useTheme,
  type Theme,
} from "@mui/material";
import type { CSSObject } from "@mui/material/styles";
import { fadeAnimation } from "@/theme/animations";
import { G3_PRESETS, g3BorderRadius, responsiveG3Styles } from "@/theme/g3Curves";

const getSkeletonStyles = (theme: Theme): CSSObject => ({
  backgroundColor: alpha(theme.palette.primary.main, 0.08),
  "&::after": { backgroundColor: alpha(theme.palette.primary.main, 0.12) },
  animation: `$pulse 1.5s ease-in-out 0.5s infinite, ${fadeAnimation} 0.5s ease-in-out`,
  "@keyframes pulse": {
    "0%": { opacity: 1 },
    "50%": { opacity: 0.5 },
    "100%": { opacity: 1 },
  },
});

const FADE_IN_SX: CSSObject = {
  animation: `${fadeAnimation} 0.5s ease-in-out`,
  transition: "all 0.3s ease-in-out",
  transitionDelay: "0.1s",
};

export function FileListSkeleton({
  itemCount = 10,
  isSmallScreen = false,
}: {
  itemCount?: number;
  isSmallScreen?: boolean;
}) {
  const theme = useTheme();
  const skeletonSx = getSkeletonStyles(theme);
  const actionSize = isSmallScreen ? 28 : 32;
  const iconSize = isSmallScreen ? 24 : 28;

  return (
    <List
      sx={[
        {
          width: "100%",
          bgcolor: "background.paper",
          borderRadius: g3BorderRadius(G3_PRESETS.fileListContainer),
          mb: { xs: 1.5, sm: 2.25 },
          overflow: "hidden",
          boxShadow: "0px 2px 4px rgba(0, 0, 0, 0.05)",
          border: "1px solid",
          borderColor: "divider",
          p: { xs: 1, sm: 2 },
        },
        FADE_IN_SX,
      ]}
    >
      {Array.from({ length: itemCount }, (_, i) => (
        <ListItem
          key={i}
          disablePadding
          sx={[
            {
              mb: 0.6,
              "&:last-child": { mb: 0 },
              overflow: "visible",
              width: "100%",
              position: "relative",
              minHeight: { xs: "40px", sm: "48px" },
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "center",
            },
            FADE_IN_SX,
          ]}
          secondaryAction={
            <Box
              sx={{
                position: "absolute",
                right: "12px",
                top: "50%",
                transform: "translateY(-50%)",
              }}
            >
              <Skeleton
                variant="circular"
                width={actionSize}
                height={actionSize}
                animation="wave"
                sx={skeletonSx}
              />
            </Box>
          }
        >
          <Box
            sx={{
              borderRadius: g3BorderRadius(G3_PRESETS.fileListItem),
              py: { xs: 1, sm: 1.5 },
              pr: { xs: 6, sm: 8 },
              display: "flex",
              alignItems: "center",
              flex: 1,
              width: "100%",
              minWidth: 0,
            }}
          >
            <ListItemIcon
              sx={{ minWidth: { xs: "32px", sm: "40px" }, mt: "2px", mr: { xs: 1, sm: 1.5 } }}
            >
              <Skeleton
                variant="circular"
                width={iconSize}
                height={iconSize}
                animation="wave"
                sx={skeletonSx}
              />
            </ListItemIcon>
            <Skeleton
              variant="rectangular"
              width="100%"
              height={iconSize}
              animation="wave"
              sx={[{ borderRadius: g3BorderRadius(G3_PRESETS.skeletonLine) }, skeletonSx]}
            />
          </Box>
        </ListItem>
      ))}
    </List>
  );
}

export function ImagePreviewSkeleton({
  isSmallScreen = false,
  targetWidth,
  targetHeight,
  aspectRatio,
}: {
  isSmallScreen?: boolean;
  targetWidth?: number;
  targetHeight?: number;
  aspectRatio?: number;
}) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
        bgcolor: theme.palette.mode === "dark" ? "#1a1a1a" : "#f5f5f5",
        zIndex: 10,
        ...FADE_IN_SX,
      }}
    >
      <Skeleton
        variant="rectangular"
        width={
          targetWidth === undefined ? (isSmallScreen ? "88%" : "60%") : Math.round(targetWidth)
        }
        height={
          targetHeight === undefined ? (isSmallScreen ? "54%" : "60%") : Math.round(targetHeight)
        }
        animation="wave"
        sx={{
          borderRadius: g3BorderRadius(G3_PRESETS.image),
          ...getSkeletonStyles(theme),
          maxWidth: "100%",
          maxHeight: "100%",
          aspectRatio: aspectRatio?.toString(),
        }}
      />
    </Box>
  );
}

const MARKDOWN_SKELETON_ROWS: ReadonlyArray<{
  variant: "text" | "rectangular";
  width: string;
  smH: number;
  lgH: number;
  mb: number;
  card?: boolean;
}> = [
  { variant: "text", width: "60%", smH: 32, lgH: 40, mb: 2 },
  { variant: "text", width: "40%", smH: 24, lgH: 32, mb: 3 },
  { variant: "text", width: "100%", smH: 16, lgH: 20, mb: 1 },
  { variant: "text", width: "95%", smH: 16, lgH: 20, mb: 1 },
  { variant: "text", width: "98%", smH: 16, lgH: 20, mb: 3 },
  { variant: "rectangular", width: "100%", smH: 80, lgH: 100, mb: 3, card: true },
  { variant: "text", width: "90%", smH: 16, lgH: 20, mb: 1 },
  { variant: "text", width: "100%", smH: 16, lgH: 20, mb: 1 },
  { variant: "text", width: "92%", smH: 16, lgH: 20, mb: 3 },
];

export function MarkdownPreviewSkeleton({ isSmallScreen = false }: { isSmallScreen?: boolean }) {
  const theme = useTheme();
  const skeletonSx = getSkeletonStyles(theme);
  return (
    <Box sx={{ position: "relative", width: "100%", height: "100%", ...FADE_IN_SX }}>
      <Paper
        elevation={0}
        sx={{
          py: 2,
          px: { xs: 2, sm: 3, md: 4 },
          mb: 3,
          borderRadius: responsiveG3Styles.readmeContainer(isSmallScreen),
          bgcolor: "background.paper",
          overflowX: "auto",
          border: "1px solid",
          borderColor: "divider",
        }}
      >
        {MARKDOWN_SKELETON_ROWS.map((row, idx) => (
          <Skeleton
            key={idx}
            variant={row.variant}
            width={row.width}
            height={isSmallScreen ? row.smH : row.lgH}
            animation="wave"
            sx={{
              mb: row.mb,
              borderRadius: g3BorderRadius(
                row.card === true ? G3_PRESETS.card : G3_PRESETS.breadcrumbItem,
              ),
              ...skeletonSx,
            }}
          />
        ))}
      </Paper>
    </Box>
  );
}
