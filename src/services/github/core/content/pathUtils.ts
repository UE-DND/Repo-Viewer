export const normalizeDirectoryPath = (path: string): string =>
  path === "" || path === "/" ? "/" : path.replace(/^\/+/u, "").replace(/\/+/gu, "/");

export const normalizeFilePath = (path: string): string => path.replace(/^\/+/u, "");
