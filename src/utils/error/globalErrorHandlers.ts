import { logger } from "@/utils/logging/logger";

export function setupGlobalErrorHandlers(): void {
  window.addEventListener("error", (event) => {
    const reason: unknown = event.error;
    const error =
      reason instanceof Error
        ? reason
        : new Error(event.message !== "" ? event.message : String(reason));
    logger.error("[window] global_error", error, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason: unknown = event.reason;
    const error = reason instanceof Error ? reason : new Error(String(reason));
    logger.error("[window] unhandled_promise_rejection", error);
  });
}
