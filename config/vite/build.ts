import type { BuildOptions } from "vite";

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CODE_SPLITTING_GROUPS = (
  [
    ["react-vendor", ["react", "react-dom"]],
    ["mui-core", ["@mui/material", "@emotion/react", "@emotion/styled"]],
    ["mui-icons", ["@mui/icons-material"]],
    [
      "markdown-core",
      ["react-markdown", "remark-gfm", "remark-github-blockquote-alert", "rehype-raw"],
    ],
    ["markdown-math", ["katex", "rehype-katex", "remark-math"]],
    ["animation-vendor", ["framer-motion"]],
    ["interaction-vendor", ["react-zoom-pan-pinch"]],
    ["http-vendor", ["axios"]],
    ["file-vendor", ["file-saver"]],
    ["react-utils", ["notistack"]],
    ["virtualization", ["react-virtualized-auto-sizer", "react-window"]],
    ["validation", ["zod"]],
  ] as const
).map(([name, packages], index, list) => ({
  name,
  test: new RegExp(
    `[\\\\/]node_modules[\\\\/](?:${packages.map((p) => p.split("/").map(escapeRegex).join("[\\\\/]")).join("|")})[\\\\/]`,
  ),
  priority: (list.length - index) * 10,
}));

type RolldownOutputOptions = NonNullable<NonNullable<BuildOptions["rolldownOptions"]>["output"]>;

export const ROLLDOWN_OUTPUT_OPTIONS: RolldownOutputOptions = {
  codeSplitting: { groups: CODE_SPLITTING_GROUPS },
  chunkFileNames: ({ name }) =>
    name.includes("preview")
      ? "assets/preview/[name]-[hash].js"
      : name.includes("vendor")
        ? "assets/vendor/[name]-[hash].js"
        : "assets/js/[name]-[hash].js",
  assetFileNames: ({ names }) => {
    const name = names[0] ?? "";
    if (name.endsWith(".css")) {
      return name.includes("katex")
        ? "assets/css/vendor/katex-[hash][extname]"
        : "assets/css/[name]-[hash][extname]";
    }
    return "assets/[ext]/[name]-[hash][extname]";
  },
};
