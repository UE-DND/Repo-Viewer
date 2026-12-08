export const createAbortError = (message = "Request aborted"): DOMException =>
  new DOMException(message, "AbortError");

export const isAbortError = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.name === "AbortError" ||
    error.name === "CanceledError" ||
    ("code" in error && error.code === "ERR_CANCELED")
  );
};
