import type { ErrorManager } from "./ErrorManager";

const ERROR_THROTTLE_MS = 1000;

export function setupGlobalErrorHandlers(errorManager: typeof ErrorManager): void {
  let errorThrottled = false;
  window.addEventListener("error", (event) => {
    if (errorThrottled) {
      return;
    }
    errorThrottled = true;
    setTimeout(() => {
      errorThrottled = false;
    }, ERROR_THROTTLE_MS);

    const reason: unknown = event.error;
    const error = reason instanceof Error ? reason : new Error(String(reason));
    errorManager.captureError(error, {
      component: "window",
      action: "global_error",
      metadata: {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      },
    });
  });

  let promiseRejectionThrottled = false;
  window.addEventListener("unhandledrejection", (event) => {
    if (promiseRejectionThrottled) {
      return;
    }
    promiseRejectionThrottled = true;
    setTimeout(() => {
      promiseRejectionThrottled = false;
    }, ERROR_THROTTLE_MS);

    const reason: unknown = event.reason;
    const error = reason instanceof Error ? reason : new Error(String(reason));
    errorManager.captureError(error, {
      component: "window",
      action: "unhandled_promise_rejection",
    });
  });
}
