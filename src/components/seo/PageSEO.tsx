import { getSiteConfig } from "@/config";
import { useI18n } from "@/contexts/I18nContext";
import { buildAbsoluteAppUrl } from "@/utils/routing/basePath";
import { getLanguageCode } from "@/utils/i18n/locale";

interface PageSEOProps {
  title?: string;
  filePath?: string;
  fileType?: string;
  isDirectory?: boolean;
  repoOwner?: string;
  repoName?: string;
}

export default function PageSEO({
  title = "",
  filePath = "",
  fileType = "",
  isDirectory = false,
  repoOwner = "",
  repoName = "",
}: PageSEOProps) {
  const { t, locale } = useI18n();
  const site = getSiteConfig();
  const trimmedTitle = title.trim();
  const trimmedPath = filePath.trim();
  const trimmedType = fileType.trim();
  const trimmedOwner = repoOwner.trim();
  const trimmedRepo = repoName.trim();

  let pageTitle = site.title;
  let description = site.description;
  if (trimmedPath.length > 0 || trimmedTitle.length > 0) {
    const label = trimmedTitle || (/([^/]+)$/.exec(trimmedPath)?.[1] ?? trimmedPath);
    pageTitle = `${label} | Repo-Viewer`;
    description = isDirectory
      ? t("ui.seo.directoryDescription", { path: trimmedPath || t("ui.seo.repository") })
      : t("ui.seo.fileDescription", { path: trimmedPath || t("ui.seo.file") }) +
        (trimmedType ? t("ui.seo.fileTypeSuffix", { fileType: trimmedType }) : "");
    if (trimmedOwner && trimmedRepo) {
      description += t("ui.seo.repoSuffix", { owner: trimmedOwner, repo: trimmedRepo });
    }
  }

  const canonical = window.location.href;
  const ogImage = site.ogImage.startsWith("http")
    ? site.ogImage
    : buildAbsoluteAppUrl(site.ogImage);
  const langCode = getLanguageCode(locale);
  const htmlLang = langCode === "zh" ? "Chinese" : langCode === "ja" ? "Japanese" : "English";

  return (
    <>
      <title>{pageTitle}</title>
      <meta name="description" content={description} />
      {site.keywords.length > 0 && <meta name="keywords" content={site.keywords} />}
      <link rel="canonical" href={canonical} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:url" content={canonical} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={pageTitle} />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta httpEquiv="Content-Type" content="text/html; charset=utf-8" />
      <meta name="language" content={htmlLang} />
    </>
  );
}
