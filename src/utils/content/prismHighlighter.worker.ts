import { highlightContent } from "./prismHighlightCore";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<{ content: string; language: string | null }>) => void) | null;
  postMessage: (lines: string[]) => void;
};

workerScope.onmessage = ({ data }) => {
  workerScope.postMessage(highlightContent(data.content, data.language));
};
