import { ErrorManager } from "./ErrorManager";

/** Capture + log. UI notify is done by call sites via snackbar. */
export function handleError(error: unknown, context: string): void {
  ErrorManager.captureError(error instanceof Error ? error : new Error(String(error)), {
    component: context,
  });
}
