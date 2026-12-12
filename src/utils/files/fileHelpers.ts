import {
  PictureAsPdf as PdfIcon,
  Article as MarkdownIcon,
  TextSnippet as TxtIcon,
  InsertDriveFile as DocIcon,
  Calculate as SpreadsheetIcon,
  Slideshow as PresentationIcon,
  Image as ImageIcon,
  Movie as VideoIcon,
  MusicNote as AudioIcon,
  Code as CodeIcon,
  Archive as ArchiveIcon,
} from "@mui/icons-material";
import type { ElementType } from "react";

const ICON_GROUPS: ReadonlyArray<readonly [ElementType, string]> = [
  [ArchiveIcon, "zip rar 7z tar gz"],
  [PdfIcon, "pdf"],
  [DocIcon, "doc docx"],
  [TxtIcon, "txt"],
  [MarkdownIcon, "md"],
  [SpreadsheetIcon, "xls xlsx csv"],
  [PresentationIcon, "ppt pptx"],
  [ImageIcon, "jpg jpeg png gif bmp svg"],
  [AudioIcon, "mp3 wav ogg"],
  [VideoIcon, "mp4 avi mov mkv"],
  [
    CodeIcon,
    "js ts jsx tsx html css mjs cjs json jsonc json5 yml yaml xml py pyw rb php java kt kts scala swift c h cpp cc cxx hpp hh hxx m mm go rs dart lua sh bash zsh fish ps1 bat cmd sql cs fs fsx vb",
  ],
];

export const fileExtensionIcons: Record<string, ElementType> = {};
for (const [icon, exts] of ICON_GROUPS) {
  for (const ext of exts.split(" ")) {
    fileExtensionIcons[ext] = icon;
  }
}

const IMAGE_EXTENSIONS = new Set("jpg jpeg png gif bmp svg webp".split(" "));
const MARKDOWN_EXTENSIONS = new Set("md markdown mdx".split(" "));
const TEXT_EXTENSIONS = new Set(
  "txt text log adoc asciidoc rst json json5 jsonc yml yaml xml xaml ini cfg conf config properties prop toml lock csv tsv js mjs cjs jsx ts tsx css scss sass less styl pcss html htm xhtml vue svelte py pyw rb erb java kt kts scala groovy cs fs fsx vb c h cpp cc cxx hpp hh hxx m mm rs go swift dart php sql prisma sh bash zsh fish ps1 bat cmd lua pl pm r jl tex clj cljs edn ex exs erl dockerfile gradle cmake make mk nix".split(
    " ",
  ),
);
const TEXT_FILE_NAMES = new Set(
  "dockerfile makefile cmakelists.txt gemfile procfile rakefile todo changelog license copying authors build.gradle gradlew gradlew.bat pom.xml package.json package-lock.json pnpm-lock.yaml yarn.lock cargo.toml go.mod go.sum poetry.lock pyproject.toml requirements.txt tsconfig.json jsconfig.json .gitignore .gitmodules .gitattributes .npmignore .npmrc .editorconfig .eslintrc .eslintrc.json .eslintrc.js .prettierrc .prettierrc.json .prettierrc.js .stylelintrc .babelrc browserslist .env .env.example .env.local .env.development .env.production .env.test readme".split(
    " ",
  ),
);

function getExtension(lowerName: string): string {
  const dot = lowerName.lastIndexOf(".");
  return dot > 0 ? lowerName.slice(dot + 1) : "";
}

function isTextFileLower(lowerName: string, ext: string): boolean {
  if (ext === "pdf" || MARKDOWN_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext)) {
    return false;
  }
  if ((ext !== "" && TEXT_EXTENSIONS.has(ext)) || TEXT_FILE_NAMES.has(lowerName)) {
    return true;
  }
  if (lowerName.startsWith(".")) {
    const unpointed = lowerName.slice(1);
    return unpointed.length > 0 && (TEXT_FILE_NAMES.has(unpointed) || !unpointed.includes("."));
  }
  return false;
}

export type PreviewFileType = "markdown" | "text" | "pdf" | "image";

export function getPreviewType(filename: string): PreviewFileType | null {
  const lower = filename.toLowerCase();
  const ext = getExtension(lower);
  if (MARKDOWN_EXTENSIONS.has(ext)) {
    return "markdown";
  }
  if (isTextFileLower(lower, ext)) {
    return "text";
  }
  if (ext === "pdf") {
    return "pdf";
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    return "image";
  }
  return null;
}
