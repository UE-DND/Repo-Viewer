import { describe, expect, it } from "vite-plus/test";
import { shouldLog } from "./filters";

describe("shouldLog", () => {
  it("allows all levels when LOG_LEVEL is debug", () => {
    expect(shouldLog("debug", "debug")).toBe(true);
    expect(shouldLog("info", "debug")).toBe(true);
    expect(shouldLog("warn", "debug")).toBe(true);
    expect(shouldLog("error", "debug")).toBe(true);
  });

  it("allows warn and error logs when LOG_LEVEL is warn", () => {
    expect(shouldLog("debug", "warn")).toBe(false);
    expect(shouldLog("info", "warn")).toBe(false);
    expect(shouldLog("warn", "warn")).toBe(true);
    expect(shouldLog("error", "warn")).toBe(true);
  });

  it("allows only error logs in the default error level", () => {
    expect(shouldLog("debug", "error")).toBe(false);
    expect(shouldLog("info", "error")).toBe(false);
    expect(shouldLog("warn", "error")).toBe(false);
    expect(shouldLog("error", "error")).toBe(true);
  });

  it("suppresses all logs when LOG_LEVEL is silent", () => {
    expect(shouldLog("debug", "silent")).toBe(false);
    expect(shouldLog("info", "silent")).toBe(false);
    expect(shouldLog("warn", "silent")).toBe(false);
    expect(shouldLog("error", "silent")).toBe(false);
  });
});
