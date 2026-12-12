export const createAbortError = (message = "Request aborted"): DOMException =>
  new DOMException(message, "AbortError");

export const throwIfAborted = (signal?: AbortSignal, message = "Request aborted"): void => {
  if (signal?.aborted === true) {
    throw createAbortError(message);
  }
};

export const isAbortError = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === "AbortError" ||
    error.name === "CanceledError" ||
    ("code" in error && error.code === "ERR_CANCELED"));
