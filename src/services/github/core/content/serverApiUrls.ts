import { GITHUB_REPO_BRANCH, GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from "../Config";

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

export function buildRepoFileContentApiUrl(
  filePath: string,
  branch?: string,
  options?: { inlinePdf?: boolean },
): string {
  const params = new URLSearchParams({
    action: "getFileContent",
    path: filePath.trim().replace(/^\/+/, ""),
  });
  const branchToUse = (branch ?? GITHUB_REPO_BRANCH).trim();
  if (branchToUse.length > 0) {
    params.set("branch", branchToUse);
  }
  if (options?.inlinePdf === true) {
    params.set("inline", "pdf");
  }
  return `/api/github?${params.toString()}`;
}

export function buildServerApiUrlForGitHubResource(
  url: string,
  preferredBranch = GITHUB_REPO_BRANCH,
): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "raw.githubusercontent.com") {
      const segments = parsed.pathname.split("/").filter(Boolean).map(decodeSegment);
      if (
        segments.length >= 4 &&
        segments[0] === GITHUB_REPO_OWNER &&
        segments[1] === GITHUB_REPO_NAME
      ) {
        const rest = segments.slice(2);
        const prefSegs = preferredBranch.trim().split("/").filter(Boolean);
        if (
          prefSegs.length > 0 &&
          rest.length > prefSegs.length &&
          prefSegs.every((s, i) => rest[i] === s)
        ) {
          return buildRepoFileContentApiUrl(rest.slice(prefSegs.length).join("/"), preferredBranch);
        }
        const [fallbackBranch, ...pathSegs] = rest;
        if (fallbackBranch !== undefined && pathSegs.length > 0) {
          return buildRepoFileContentApiUrl(pathSegs.join("/"), fallbackBranch);
        }
      }
    }
  } catch {
    // Fall through to generic asset endpoint
  }
  return `/api/github?${new URLSearchParams({ action: "getGitHubAsset", url }).toString()}`;
}
