import { highlightContent } from "./prismHighlightCore";

interface PrismHighlightRequest {
  id: number;
  content: string;
  language: string | null;
}

interface PrismHighlightSuccessResponse {
  id: number;
  highlightedLines: string[];
}

interface HighlightWorkerScope {
  onmessage: ((event: MessageEvent<PrismHighlightRequest>) => void) | null;
  postMessage: (message: PrismHighlightSuccessResponse) => void;
}

const workerScope = self as unknown as HighlightWorkerScope;

workerScope.onmessage = (event: MessageEvent<PrismHighlightRequest>): void => {
  const { id, content, language } = event.data;
  const highlightedLines = highlightContent(content, language);
  workerScope.postMessage({ id, highlightedLines });
};
