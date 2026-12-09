# Repo-Viewer

Repo-Viewer is a Material Design 3 GitHub repository browser built with React 19, TypeScript, MUI v7, Lightning CSS and Vite+ (`vp`, `pnpm`) on Node `24.x`, paired with a Vercel serverless proxy (`/api/github`). `src/App.tsx`, `src/contexts/unified/` and `src/providers/` own the app shell, global state (`ContentContext`, `PreviewContext`, `DownloadContext`) and theming (`src/theme/`), while `src/components/` and `src/hooks/` own UI and view workflows. `src/services/github.ts` exposes the `GitHub` facade over `src/services/github/` (`core/`, `cache/`, `proxy/`, `schemas/`), and `src/config/` resolves runtime configuration through `ConfigManager` backed by `src/shared/repoConfig.ts` and optional `repo-viewer.config.json`. `api/github.ts` handles serverless GitHub API proxying and token rotation. `scripts/` generates repository snapshots (`generateStaticSnapshot.ts`) and initial-content hydration payloads (`generateInitialContent.ts`).

## Proxy, data and stability contracts

- Resolve runtime and build configuration through `src/shared/repoConfig.ts` with precedence `env > repo-viewer.config.json > defaults` (see `.env.example` and `docs/configuration.md`). Vite injects resolved public config into the client via `__REPO_VIEWER_CONFIG__` (plain env keys without `VITE_` prefixes); `GITHUB_TOKEN` is strictly server/script-only and must never be injected into client bundles, returned in API responses, or attached to arbitrary asset fetches.
- Route all API-mode (`DATA_MODE=api`) GitHub requests through `/api/github` in both dev (via Vite middleware) and production. In `api/github.ts`, resolve `GITHUB_REPO` (env > `repo-viewer.config.json`, `owner/repo[@branch]`, omitting branch defaults to `main`) and multi-token `GITHUB_TOKEN`, keep `getFileContent` scoped to the configured repo (`path` and optional `branch`, rejecting the deprecated `url` parameter), restrict `getGitHubAsset` to `https:`, `GITHUB_ASSET_ALLOWED_HOSTS`, `maxRedirects: 0` and unauthenticated headers, and keep `TokenRotator` 5-minute backoff (`300000` ms) aligned with `src/shared/tokenRotator.ts`.
- Guard directory responses with `assertGitHubContentsPayload` and validate payloads with `safeValidateGitHubContentsResponse` before normalizing or caching. Keep `CachePersistence` resilient to IndexedDB/LocalStorage errors (falling back to the in-memory `SmartCache` in `cacheState.ts`), and ensure `clearCaches()` resets persistent, fallback, branch-tree, static-provider and proxy health state.
- Gate `loadInitialContentPayload` on matching `repoOwner`, `repoName` and `repoBranch`, and gate README hydration on explicit payload metadata (`allowReadmeHydration: true`). Treat `public/static-repo/` and `public/initial-content/` as generated build artifacts.
- The site browses one deployment branch. API mode uses the configured `GITHUB_REPO` branch (defaulting to `main` when omitted) and static mode uses the snapshot manifest's default branch. Browser routing ignores `?branch=`. Preserve backward compatibility for `/api/github` query contracts, directory and preview routing (`urlManager.ts`, `basePath.ts`, `#preview=`, `BASE_PATH`) and persistent cache keys (`repo_viewer_content_cache_v2`, `repo_viewer_file_cache_v2`) unless a breaking change is explicitly authorized.

## TypeScript, React and localization

- Target strict TypeScript (`tsconfig.json`: `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `noImplicitOverride`, `useUnknownInCatchVariables`) using the `@/` alias for `src/`. Follow the `fmt` rules in `vite.config.ts` (`vp fmt`: UTF-8, LF, 2-space indentation, 100-character print width), using `PascalCase` for components, `camelCase` for hooks and utilities, and feature-grouped folders.
- React Compiler (`babel-plugin-react-compiler`) is enabled and `vite.config.ts` lint forbids importing `memo` or `useCallback` from `"react"`. Write plain functions and functional components, using `React.useCallback` only for documented semantic identity requirements. Keep `typeAware` oxlint clean (no `!` assertions, floating/misused promises, `==`, braceless blocks or unguarded `console.log`/`info`/`debug`). Keep comments concise and focused on non-obvious intent.
- Route user-facing UI copy through `useI18n()` / `I18N.t` and `src/locales/{zh-CN,en-US,ja-JP}/translations.json`. Match keys and `@@...@@` interpolation placeholders across all three locales, and provide `one`/`other` plural forms in `en-US` when interpolating `count`.

## Code discipline and testing

- **Minimal design**: Reuse `src/shared/` and `src/utils/`; avoid speculative abstractions, pass-through wrappers/re-exports, logger-wrapping singletons, deep clones of read-only data, or wrappers over native APIs (`import()`, `atob`). Delete dead exports, props and refs when refactoring.
- **Boundary-only defense**: Trust strict TypeScript and validated entry boundaries—skip repeated internal `typeof`/empty-string/normalization checks and client-SPA SSR/legacy guards (`window`/`document`/`navigator`/`ResizeObserver`/`IntersectionObserver`/`Worker`). Keep guards only for Vitest Node modules (`basePath.ts`, `staticAssetUrl.ts`, `ConfigLoader.ts`, `AdvancedCache.ts`), Safari `requestIdleCallback`, non-HTTPS `crypto.subtle`, `showSaveFilePicker` and restricted `localStorage`.
- **Fail fast, preserve real resilience**: Narrow `try/catch` to expected failures (`ENOENT`, `SyntaxError`) and propagate unexpected/I/O/`AbortError` failures as `Error` subclasses with `cause` instead of returning fabricated defaults. Keep `I18nProvider` fallback (outside `PageErrorBoundary`), per-record cache corruption skipping, non-fatal `generateInitialContent.ts` API failures, and mid-request offline detection in both API and static modes.
- **High-value tests**: Test contracts, security boundaries, concurrency/cache invalidation, fallbacks and real regressions. Skip mirror tests, weak assertions (`toBeDefined`/`not.toBeNull`), language/lookup/wrapper tests, Node fake-DOM tests and call-count/logger spies. Never add `__*TestUtils` or test-only exports; name tests for expected behavior, not old bugs.

## Validation

Run checks from the repository root using Vite+ (`vp`, Node `24.x`). Copy `.env.example` to `.env` before local work when needed. For TypeScript, CSS and app changes, run formatting, lint and type checks:

```bash
vp check
```

`vite.config.ts` excludes `scripts/` from `vp check` lint rules; when editing `scripts/`, also run `vp exec tsc -p scripts/tsconfig.json`. Run focused tests during development and the full Vitest suite (`src/**/*.test.ts` and `api/**/*.test.ts`, Node environment) at completion:

```bash
vp test
```

For changes affecting `vite.config.ts`, `scripts/`, `api/`, or bundling, also verify the production build:

```bash
vp build
```

For UI-heavy changes without automated DOM coverage, verify manually in `vp dev` (or `vp preview`) and include manual verification notes or screenshots in the PR. Docs-only changes may skip tests with a note. After further edits, failures or new evidence, rerun affected checks only. Fix regressions introduced by the change and report unrelated failures or remaining limitations.

## Workflow and Git

- Implement and validate without waiting for plan approval. Decide reversible details independently. Ask only when ambiguity materially affects acceptance or a decision about data loss, external protocol breaks or new dependencies lacks authorization. Continue independent work while waiting. Report authorized breaking changes.
- Commit or push only on explicit request. Give each commit one logical change and a Gitmoji title of the form `<emoji> <concise Chinese summary>`. Gitmoji is optional for PR titles.
- Prefer stacked PRs for dependent, independently reviewable changes. Keep each stack in one repository. Target `master` trunk with the first PR and the preceding branch with each subsequent PR. Open separate PRs against `master` for unrelated changes.
