import { escapeRegExp } from "@/utils/string/escapeRegExp";

export function getHighlightRegex(keyword: string): RegExp | null {
  const tokens = [...new Set(keyword.trim().split(/\s+/).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return tokens.length > 0 ? new RegExp(`(${tokens.join("|")})`, "gi") : null;
}

export function highlightText(
  text: string,
  regex: RegExp | null,
): Array<{ text: string; highlight: boolean }> {
  if (regex === null) {
    return [{ text, highlight: false }];
  }
  regex.lastIndex = 0;
  const parts: Array<{ text: string; highlight: boolean }> = [];
  let lastIndex = 0;
  let match = regex.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), highlight: false });
    }
    parts.push({ text: match[0], highlight: true });
    lastIndex = match.index + match[0].length;
    match = regex.exec(text);
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), highlight: false });
  }
  return parts;
}
