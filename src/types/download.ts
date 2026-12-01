export type DownloadState =
  | { name: string; phase: "preparing" | "downloading" | "saving" | "cancelling" }
  | { name: string; phase: "archiving"; completed: number; total: number }
  | null;
