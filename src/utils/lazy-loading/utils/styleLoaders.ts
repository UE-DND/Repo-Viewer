const KATEX_CDN_URL = "https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css";
let katexStyles: Promise<void> | undefined;

function loadStylesheet(href: string, crossOrigin?: "anonymous"): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    if (crossOrigin !== undefined) {
      link.crossOrigin = crossOrigin;
    }
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`Failed to load stylesheet: ${href}`));
    };
    document.head.append(link);
  });
}

export function loadKatexStyles(): Promise<void> {
  katexStyles ??= loadStylesheet(KATEX_CDN_URL, "anonymous")
    .catch(async () => {
      const { default: href } = await import("katex/dist/katex.min.css?url");
      await loadStylesheet(href);
    })
    .catch((error: unknown) => {
      katexStyles = undefined;
      throw error;
    });
  return katexStyles;
}
