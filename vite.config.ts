import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import * as path from "path";
import { fileURLToPath } from "url";
import { ROLLDOWN_OUTPUT_OPTIONS } from "./config/vite/build";
import {
  applyEnvMappingForVite,
  getPackageVersion,
  normalizeBaseUrl,
  normalizeEnvValue,
} from "./config/vite/env";
import { createViteLogger } from "./config/vite/logger";
import {
  createBuildArtifactsPlugin,
  createHtmlMetadataPlugin,
  createStaticHostingPlugin,
  createVercelApiHandlerPlugin,
} from "./config/vite/plugins";
import { createProxyConfig } from "./config/vite/proxy";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, rootDir, "");
  const isProdLike =
    command === "build" || mode === "production" || process.env.NODE_ENV === "production";
  const isTestMode = mode === "test" || process.env.VITEST === "true";
  const rawDataMode =
    env.VITE_DATA_MODE ?? env.DATA_MODE ?? process.env.VITE_DATA_MODE ?? process.env.DATA_MODE;
  const dataMode: "api" | "static" =
    rawDataMode?.trim().toLowerCase() === "static" ? "static" : "api";

  applyEnvMappingForVite(env, isProdLike || dataMode === "static");

  const developerMode = (env.VITE_DEVELOPER_MODE ?? env.DEVELOPER_MODE) === "true";
  const appBaseUrl = normalizeBaseUrl(env.VITE_BASE_PATH ?? process.env.VITE_BASE_PATH);
  const siteTitle = normalizeEnvValue(env.VITE_SITE_TITLE ?? env.SITE_TITLE) ?? "Repo-Viewer";
  const siteDescription =
    normalizeEnvValue(env.VITE_SITE_DESCRIPTION ?? env.SITE_DESCRIPTION) ??
    "基于MD3设计语言的GitHub仓库浏览应用";
  const siteKeywords =
    normalizeEnvValue(env.VITE_SITE_KEYWORDS ?? env.SITE_KEYWORDS) ??
    "GitHub, 仓库, 浏览器, 代码, 查看器";
  const logger = createViteLogger(developerMode);

  return {
    base: appBaseUrl,
    fmt: {
      endOfLine: "lf",
      insertFinalNewline: true,
      useTabs: false,
      tabWidth: 2,
      printWidth: 100,
      proseWrap: "preserve",
      sortPackageJson: false,
      ignorePatterns: [
        "pnpm-lock.yaml",
        "dist/**",
        "public/pwa/**",
        "public/initial-content/**",
        "public/static-repo/**",
      ],
    },
    lint: {
      plugins: ["typescript", "unicorn", "react"],
      ignorePatterns: [".vite/**", "dist/**", "node_modules/**", "scripts/**"],
      rules: {
        "@typescript-eslint/no-explicit-any": "warn",
        "@typescript-eslint/no-floating-promises": "error",
        "@typescript-eslint/no-misused-promises": "error",
        "@typescript-eslint/no-non-null-assertion": "error",
        "@typescript-eslint/return-await": ["error", "in-try-catch"],
        "@typescript-eslint/prefer-nullish-coalescing": "warn",
        "@typescript-eslint/prefer-optional-chain": "warn",
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "error",
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "react",
                importNames: ["memo", "useCallback"],
                message:
                  "React Compiler is enabled for this project. Prefer plain functions and component declarations; use React.useCallback only for documented semantic identity requirements.",
              },
            ],
          },
        ],
        eqeqeq: ["error", "always"],
        curly: ["error", "all"],
        "no-console": ["warn", { allow: ["warn", "error"] }],
        "no-unused-vars": [
          "warn",
          {
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrorsIgnorePattern: "^_",
          },
        ],
        "no-unassigned-vars": "off",
        "no-debugger": "error",
      },
      overrides: [
        {
          files: ["**/*.{js,jsx}"],
          rules: {
            "@typescript-eslint/no-explicit-any": "warn",
          },
        },
      ],
      options: {
        typeAware: true,
        typeCheck: true,
      },
    },
    test: {
      expect: {
        requireAssertions: true,
      },
      include: ["src/**/*.test.ts", "api/**/*.test.ts"],
      environment: "node",
    },
    staged: {
      "*": "vp check --fix",
    },
    plugins: lazyPlugins(() => [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      createHtmlMetadataPlugin({ siteTitle, siteDescription, siteKeywords }),
      !isTestMode && createBuildArtifactsPlugin(rootDir, logger, dataMode),
      dataMode === "api" && createVercelApiHandlerPlugin(logger),
      dataMode === "static" &&
        !isTestMode &&
        createStaticHostingPlugin(rootDir, appBaseUrl, siteTitle),
    ]),
    build: {
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        output: ROLLDOWN_OUTPUT_OPTIONS,
      },
    },
    server: {
      port: 3000,
      open: true,
      proxy: createProxyConfig(logger),
    },
    css: {
      transformer: "lightningcss",
    },
    resolve: {
      tsconfigPaths: true,
    },
    optimizeDeps: {
      exclude: ["katex"],
    },
    define: {
      __APP_VERSION__: JSON.stringify(getPackageVersion(rootDir)),
    },
  };
});
