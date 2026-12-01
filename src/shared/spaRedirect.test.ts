import { describe, expect, it } from "vite-plus/test";
import { buildSpaRedirectTarget, generate404Html, resolveRestoredSpaUrl } from "./spaRedirect";

describe("spaRedirect", () => {
  it("encodes and restores deep links for root base path", () => {
    const redirect = buildSpaRedirectTarget(
      "/src/components",
      "?branch=dev",
      "#preview=App.tsx",
      "/",
    );
    expect(redirect).toBe("/?__rv_redirect=%2Fsrc%2Fcomponents%3Fbranch%3Ddev#preview=App.tsx");

    const parsed = new URL(`https://example.com${redirect}`);
    expect(resolveRestoredSpaUrl(parsed.search, parsed.hash, "/")).toBe(
      "/src/components?branch=dev#preview=App.tsx",
    );
  });

  it("encodes and restores deep links with CJK paths under a subpath", () => {
    const redirect = buildSpaRedirectTarget(
      "/Repo-Viewer/docs/%E6%8C%87%E5%8D%97",
      "?branch=feature%2Fdocs",
      "#preview=README.md",
      "/Repo-Viewer/",
    );
    expect(redirect).toBe(
      "/Repo-Viewer/?__rv_redirect=%2Fdocs%2F%25E6%258C%2587%25E5%258D%2597%3Fbranch%3Dfeature%252Fdocs#preview=README.md",
    );

    const parsed = new URL(`https://example.com${redirect}`);
    expect(resolveRestoredSpaUrl(parsed.search, parsed.hash, "/Repo-Viewer/")).toBe(
      "/Repo-Viewer/docs/%E6%8C%87%E5%8D%97?branch=feature%2Fdocs#preview=README.md",
    );
  });

  it("rejects open redirect attempts", () => {
    expect(resolveRestoredSpaUrl("?__rv_redirect=//evil.com", "", "/")).toBeNull();
    expect(resolveRestoredSpaUrl("?__rv_redirect=https://evil.com", "", "/")).toBeNull();
    expect(resolveRestoredSpaUrl("?__rv_redirect=/\\evil.com", "", "/")).toBeNull();
    expect(resolveRestoredSpaUrl("?other=1", "", "/")).toBeNull();
  });

  it("generates escaped 404.html with configured base path", () => {
    const html = generate404Html("/Repo-Viewer/", "My <Repo> & Docs");
    expect(html).toContain("<title>My &lt;Repo&gt; &amp; Docs</title>");
    expect(html).toContain('var base = "/Repo-Viewer/";');
    expect(html).toContain('href="/Repo-Viewer/"');
  });
});
