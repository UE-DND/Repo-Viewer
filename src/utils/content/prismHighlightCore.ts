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

/**
 * 高亮文本文件的每一行
 *
 * 为了保持 HTML 标签的完整性并确保每行都能正确高亮，
 * 我们先将整个代码块高亮，然后使用标记来分割行。
 *
 * @param html - 高亮后的 HTML 字符串
 * @returns 每行高亮后的 HTML 字符串数组
 */
function splitHighlightedHtml(html: string): string[] {
  const result: string[] = [];
  let currentLine = "";
  let inTag = false;
  let tagBuffer = "";
  const openTags: string[] = [];

  for (const char of html) {
    if (char === "<") {
      inTag = true;
      tagBuffer = "<";
    } else if (char === ">") {
      tagBuffer += ">";
      inTag = false;
      currentLine += tagBuffer;

      if (tagBuffer.startsWith("</")) {
        openTags.pop();
      } else {
        openTags.push(tagBuffer);
      }

      tagBuffer = "";
    } else if (inTag) {
      tagBuffer = tagBuffer + char;
    } else if (char === "\n") {
      result.push(currentLine || "\u00A0");
      currentLine = openTags.join("");
    } else {
      currentLine = currentLine + char;
    }
  }

  result.push(currentLine || "\u00A0");
  return result;
}

function highlightLines(lines: string[], language: string | null): string[] {
  if (language === null) {
    return encodeLines(lines);
  }

  const grammar = Prism.languages[language];
  if (grammar === undefined) {
    return encodeLines(lines);
  }

  const fullCode = lines.join("\n");

  let tokens: Prism.TokenStream;
  try {
    tokens = Prism.tokenize(fullCode, grammar);
  } catch (error) {
    logger.debug(
      `Prism tokenize failed for language "${language}", falling back to plain text`,
      error,
    );
    return encodeLines(lines);
  }

  return splitHighlightedHtml(tokensToHtml(tokens));
}

export function highlightContent(content: string, language: string | null): string[] {
  return highlightLines(normalizeContentLines(content), language);
}
