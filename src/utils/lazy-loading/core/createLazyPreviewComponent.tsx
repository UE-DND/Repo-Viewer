import { Suspense, lazy, type ComponentType, type ReactNode } from "react";
import { DefaultLoadingFallback } from "../components/DefaultLoadingFallback";
import { LazyLoadErrorBoundary, PreviewImportError } from "../components/LazyLoadErrorBoundary";

export function createLazyPreviewComponent<P extends object>(
  importFn: () => Promise<{ default: ComponentType<P> }>,
  renderFallback?: (props: P) => ReactNode,
) {
  const LazyComponent = lazy(() =>
    importFn().catch((error: unknown) => {
      throw new PreviewImportError(error);
    }),
  );

  return function LazyPreview(props: P) {
    const fallback =
      renderFallback === undefined ? <DefaultLoadingFallback /> : renderFallback(props);
    return (
      <LazyLoadErrorBoundary>
        <Suspense fallback={fallback}>
          <LazyComponent {...props} />
        </Suspense>
      </LazyLoadErrorBoundary>
    );
  };
}
