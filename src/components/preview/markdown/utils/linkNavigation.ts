import { getParentDirectory, type RepoRoute } from "@/utils/routing/urlManager";

export type DocumentLink =
  | { kind: "external"; href: string }
  | { kind: "repo"; target: RepoRoute }
  | { kind: "invalid" };

export function resolveDocumentLink(
  href: string,
  sourcePath: string,
  route: RepoRoute,
): DocumentLink {
  const link = href.trim();
  if (link === "") {
    return { kind: "invalid" };
  }
  if (/^(?:(?:https?|mailto|tel|ftp):|\/\/)/iu.test(link)) {
    return { kind: "external", href: link };
  }
  if (/^[a-z][\w+.-]*:/iu.test(link)) {
    return { kind: "invalid" };
  }

  const hashIndex = link.indexOf("#");
  const rawAnchor = hashIndex < 0 ? "" : link.slice(hashIndex + 1);
  const rawPath = (hashIndex < 0 ? link : link.slice(0, hashIndex)).split("?")[0] ?? "";
  try {
    const anchor = rawAnchor === "" ? {} : { anchor: decodeURIComponent(rawAnchor) };
    if (rawPath === "") {
      return {
        kind: "repo",
        target: {
          path: route.path,
          branch: route.branch,
          ...(route.preview !== undefined ? { preview: route.preview } : {}),
          ...anchor,
        },
      };
    }

    const parent = getParentDirectory(sourcePath);
    const parts = rawPath.startsWith("/") || parent === "" ? [] : parent.split("/");
    for (const segment of rawPath.split("/")) {
      const decoded = decodeURIComponent(segment);
      if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) {
        return { kind: "invalid" };
      }
      if (decoded === "..") {
        parts.pop();
      } else if (decoded !== "." && decoded !== "") {
        parts.push(decoded);
      }
    }

    const entry = parts.join("/");
    if (entry === "") {
      return { kind: "repo", target: { path: "", branch: route.branch, ...anchor } };
    }
    return {
      kind: "repo",
      target: { path: getParentDirectory(entry), branch: route.branch, entry, ...anchor },
    };
  } catch {
    return { kind: "invalid" };
  }
}

export function headingId(anchor: string): string {
  return `rv-md-${anchor}`;
}

interface MarkdownNode {
  type: string;
  tagName?: string;
  value?: unknown;
  properties?: Record<string, unknown>;
  children?: MarkdownNode[];
}

function getHeadingText(node: MarkdownNode): string {
  if (node.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  return node.children?.map(getHeadingText).join("") ?? "";
}

export function rehypeHeadingIds() {
  return (root: MarkdownNode) => {
    const usedIds = new Set<string>();
    const visit = (node: MarkdownNode) => {
      if (
        node.type === "element" &&
        node.tagName !== undefined &&
        /^h[1-6]$/u.test(node.tagName) &&
        node.properties !== undefined
      ) {
        const slug = getHeadingText(node)
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
          .replace(/\s/gu, "-");
        if (slug !== "") {
          let unique = slug;
          let suffix = 0;
          while (usedIds.has(unique)) {
            suffix += 1;
            unique = `${slug}-${String(suffix)}`;
          }
          usedIds.add(unique);
          node.properties["id"] = headingId(unique);
        }
      }
      node.children?.forEach(visit);
    };
    visit(root);
  };
}
