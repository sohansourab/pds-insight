import { afterEach, describe, expect, it, vi } from "vitest";
import { getDataMode } from "@/lib/data-mode";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("local-review data mode", () => {
  it("is available for development review", () => {
    vi.stubEnv("PDS_DATA_MODE", "local-review");
    vi.stubEnv("NODE_ENV", "development");
    expect(getDataMode()).toBe("local-review");
  });

  it("cannot be enabled in production", () => {
    vi.stubEnv("PDS_DATA_MODE", "local-review");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getDataMode()).toThrow(
      "PDS_DATA_MODE=local-review is unavailable in production.",
    );
  });

  it("rejects unsupported data modes", () => {
    vi.stubEnv("PDS_DATA_MODE", "staging");
    expect(() => getDataMode()).toThrow(
      "PDS_DATA_MODE must be one of: demo, local-review, postgres.",
    );
  });
});
