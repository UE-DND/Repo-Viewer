import * as Prism from "prismjs";
import { logger } from "@/utils/logging/logger";
import { encodeLines, escapeHtml, normalizeContentLines } from "./textPreviewLines";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-jsx";
import "prismjs/components/prism-tsx";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-scss";
import "prismjs/components/prism-sass";
import "prismjs/components/prism-json";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-python";
import "prismjs/components/prism-java";
import "prismjs/components/prism-kotlin";
import "prismjs/components/prism-scala";
import "prismjs/components/prism-csharp";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-objectivec";
import "prismjs/components/prism-swift";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-go";
import "prismjs/components/prism-ruby";
import "prismjs/components/prism-php";
import "prismjs/components/prism-lua";
import "prismjs/components/prism-perl";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-powershell";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-ini";
import "prismjs/components/prism-properties";
import "prismjs/components/prism-toml";
import "prismjs/components/prism-clojure";
import "prismjs/components/prism-elixir";
import "prismjs/components/prism-erlang";
import "prismjs/components/prism-haskell";
import "prismjs/components/prism-markdown";
import "prismjs/components/prism-latex";
import "prismjs/components/prism-docker";
import "prismjs/components/prism-gradle";
import "prismjs/components/prism-cmake";
import "prismjs/components/prism-makefile";
import "prismjs/components/prism-nix";
import "prismjs/components/prism-dart";
import "prismjs/components/prism-git";
import "prismjs/components/prism-batch";

function tokensToHtml(tokens: Prism.TokenStream): string {
  if (typeof tokens === "string") {
    return escapeHtml(tokens).replace(/\u00a0/gu, " ");
  }
  if (Array.isArray(tokens)) {
    return tokens.map(tokensToHtml).join("");
  }
  return `<span class="token ${tokens.type}">${tokensToHtml(tokens.content)}</span>`;
}

function splitHighlightedHtml(html: string): string[] {
  const result: string[] = [];
  let line = "";
  let inTag = false;
  let tag = "";
  const openTags: string[] = [];

  for (const ch of html) {
    if (ch === "<") {
      inTag = true;
      tag = "<";
    } else if (ch === ">") {
      tag += ">";
      inTag = false;
      line += tag;
      if (tag.startsWith("</")) {
        openTags.pop();
      } else {
        openTags.push(tag);
      }
      tag = "";
    } else if (inTag) {
      tag += ch;
    } else if (ch === "\n") {
      result.push(line || "\u00A0");
      line = openTags.join("");
    } else {
      line += ch;
    }
  }
  result.push(line || "\u00A0");
  return result;
}

export function highlightContent(content: string, language: string | null): string[] {
  const lines = normalizeContentLines(content);
  const grammar = language !== null ? Prism.languages[language] : undefined;
  if (grammar === undefined) {
    return encodeLines(lines);
  }
  try {
    return splitHighlightedHtml(tokensToHtml(Prism.tokenize(lines.join("\n"), grammar)));
  } catch (error) {
    logger.debug(
      `Prism tokenize failed for language "${language}", falling back to plain text`,
      error,
    );
    return encodeLines(lines);
  }
}
