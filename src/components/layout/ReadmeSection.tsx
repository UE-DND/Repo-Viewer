import { Box, Typography } from "@mui/material";
import { LazyMarkdownPreview } from "@/utils/lazy-loading";
import { MarkdownPreviewSkeleton } from "@/components/ui/skeletons";
import type { DirectoryReadme } from "@/hooks/github/types";
import { useI18n } from "@/contexts/I18nContext";

interface ReadmeSectionProps {
  readme: DirectoryReadme;
  isSmallScreen: boolean;
}

export default function ReadmeSection({
  readme: { item, content, loading },
  isSmallScreen,
}: ReadmeSectionProps) {
  const { t } = useI18n();

  return (
    <Box
      className="readme-container"
      sx={{
        position: "relative",
        width: "100%",
        mb: 4,
        pt: 2,
        display: "flex",
        flexDirection: "column",
      }}
    >
      {content?.trim() ? (
        <LazyMarkdownPreview
          readmeContent={content}
          loadingReadme={false}
          isSmallScreen={isSmallScreen}
          lazyLoad={false}
          previewingItem={item}
          withTopMargin={false}
        />
      ) : loading ? (
        <MarkdownPreviewSkeleton isSmallScreen={isSmallScreen} withTopMargin={false} />
      ) : (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            px: { xs: 2, sm: 3, md: 4 },
            py: { xs: 2, sm: 3 },
            borderRadius: 2,
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          {t("ui.readme.empty")}
        </Typography>
      )}
    </Box>
  );
}
