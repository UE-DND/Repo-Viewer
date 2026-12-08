import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import * as path from "path";
import { fileURLToPath } from "url";
import { ROLLDOWN_OUTPUT_OPTIONS } from "./config/vite/build";
import { applyDevServerProcessEnv, loadRepoViewerConfigFile } from "./config/vite/env";
import { createViteLogger } from "./config/vite/logger";
import {
  createBuildArtifactsPlugin,
  createConfigWatchPlugin,
  createHtmlMetadataPlugin,
  createStaticHostingPlugin,
  createVercelApiHandlerPlugin,
} from "./config/vite/plugins";
import { normalizeBaseUrl, resolvePublicAppConfig } from "./src/shared/repoConfig";
import packageJson from "./package.json";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, rootDir, "");
  const isTestMode = mode === "test" || process.env["VITEST"] === "true";
  const fileConfig = isTestMode ? null : loadRepoViewerConfigFile(rootDir);
  const publicConfig = resolvePublicAppConfig({ env, fileConfig });

  if (!isTestMode && command === "serve") {
    applyDevServerProcessEnv(env);
  }

  const dataMode = publicConfig.data.mode;
  const appBaseUrl = normalizeBaseUrl(env["BASE_PATH"] ?? process.env["BASE_PATH"]);
  const logger = createViteLogger(publicConfig.logging.level);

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
      createHtmlMetadataPlugin({
        siteTitle: publicConfig.site.title,
        siteDescription: publicConfig.site.description,
        siteKeywords: publicConfig.site.keywords,
      }),
      !isTestMode && createConfigWatchPlugin(rootDir, logger),
      !isTestMode && createBuildArtifactsPlugin(rootDir, logger, dataMode),
      dataMode === "api" && createVercelApiHandlerPlugin(logger),
      dataMode === "static" &&
        !isTestMode &&
        createStaticHostingPlugin(rootDir, appBaseUrl, publicConfig.site.title),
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
      __APP_VERSION__: JSON.stringify(packageJson.version),
      ...(!isTestMode ? { __REPO_VIEWER_CONFIG__: JSON.stringify(publicConfig) } : {}),
    },
  };
});
