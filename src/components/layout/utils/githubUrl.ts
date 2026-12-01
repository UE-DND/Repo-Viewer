import type { RepoRoute } from "@/utils/routing/urlManager";

function encodeSegments(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export function buildGitHubUrl(
  repo: { repoOwner: string; repoName: string; repoBranch: string },
  route: RepoRoute,
): string {
  const base = `https://github.com/${encodeURIComponent(repo.repoOwner)}/${encodeURIComponent(repo.repoName)}`;
  const branch = encodeSegments(repo.repoBranch);
  const path = route.path === "" ? "" : `/${encodeSegments(route.path)}`;
  if (route.preview !== undefined) {
    const anchor = route.anchor === undefined ? "" : `#${encodeURIComponent(route.anchor)}`;
    return `${base}/blob/${branch}${path}/${encodeURIComponent(route.preview)}${anchor}`;
  }
  return `${base}/tree/${branch}${path}`;
}
