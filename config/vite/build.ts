import type { BuildOptions } from "vite";

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createPackageGroupPattern = (packages: readonly string[]): RegExp => {
  const alternation = packages
    .map((pkg) => pkg.split("/").map(escapeRegex).join("[\\\\/]"))
    .join("|");
  return new RegExp(`[\\\\/]node_modules[\\\\/](?:${alternation})[\\\\/]`);
};

const CODE_SPLITTING_GROUPS = [
  { name: "react-vendor", packages: ["react", "react-dom"] },
  { name: "mui-core", packages: ["@mui/material", "@emotion/react", "@emotion/styled"] },
  { name: "mui-icons", packages: ["@mui/icons-material"] },
  {
    name: "markdown-core",
    packages: ["react-markdown", "remark-gfm", "remark-github-blockquote-alert", "rehype-raw"],
  },
  { name: "markdown-math", packages: ["katex", "rehype-katex", "remark-math"] },
  { name: "animation-vendor", packages: ["framer-motion"] },
  { name: "interaction-vendor", packages: ["react-zoom-pan-pinch"] },
  { name: "http-vendor", packages: ["axios"] },
  { name: "file-vendor", packages: ["file-saver"] },
  { name: "react-utils", packages: ["notistack"] },
  { name: "virtualization", packages: ["react-virtualized-auto-sizer", "react-window"] },
  { name: "validation", packages: ["zod"] },
].map(({ name, packages }, index, list) => ({
  name,
  test: createPackageGroupPattern(packages),
  priority: (list.length - index) * 10,
}));

type RolldownOutputOptions = NonNullable<NonNullable<BuildOptions["rolldownOptions"]>["output"]>;

export const ROLLDOWN_OUTPUT_OPTIONS: RolldownOutputOptions = {
  codeSplitting: {
    groups: CODE_SPLITTING_GROUPS,
  },
  chunkFileNames: (chunkInfo) => {
    if (chunkInfo.name.includes("preview")) {
      return "assets/preview/[name]-[hash].js";
    }
    if (chunkInfo.name.includes("vendor")) {
      return "assets/vendor/[name]-[hash].js";
    }
    return "assets/js/[name]-[hash].js";
  },
  assetFileNames: (assetInfo) => {
    const assetName = assetInfo.names[0] ?? "";
    if (assetName.endsWith(".css")) {
      if (assetName.includes("katex")) {
        return "assets/css/vendor/katex-[hash][extname]";
      }
      return "assets/css/[name]-[hash][extname]";
    }
    return "assets/[ext]/[name]-[hash][extname]";
  },
};
