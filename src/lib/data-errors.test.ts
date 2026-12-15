import { afterEach, describe, expect, it, vi } from "vitest";
import { apiErrorFromUnknown, apiErrorResponse } from "@/lib/api-errors";
import {
  DataModeError,
  DataSourceNotReadyError,
  describeDataError,
  isDataSourceNotReadyError,
} from "@/lib/data-errors";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("data error classification", () => {
  it("classifies disallowed data modes", () => {
    const error = new DataModeError("PDS_DATA_MODE=local-review is unavailable in production.");
    expect(isDataSourceNotReadyError(error)).toBe(false);
    expect(describeDataError(error)).toMatchObject({
      kind: "mode",
      title: "Data mode is not available",
      message: "PDS_DATA_MODE=local-review is unavailable in production.",
    });
  });

  it("classifies not-ready data sources", () => {
    expect(isDataSourceNotReadyError(
      new DataSourceNotReadyError("DATABASE_URL is required when PDS_DATA_MODE=postgres."),
    )).toBe(true);
    expect(isDataSourceNotReadyError({ code: "ECONNREFUSED" })).toBe(true);
    expect(describeDataError(
      new DataSourceNotReadyError("Database schema is not initialized."),
    )).toMatchObject({
      kind: "not-ready",
      title: "The dataset is not ready",
      message: "Database schema is not initialized.",
    });
  });

  it("falls back to an unexpected generic error", () => {
    expect(describeDataError(new Error("secret internal detail"))).toMatchObject({
      kind: "unexpected",
      title: "Unable to load this page",
    });
    expect(describeDataError(new Error("secret internal detail")).message)
      .not.toContain("secret internal detail");
  });
});

describe("API error responses", () => {
  it("returns 403 for disallowed data modes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = apiErrorFromUnknown(
      new DataModeError("PDS_DATA_MODE=local-review is unavailable in production."),
      "test",
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "PDS_DATA_MODE=local-review is unavailable in production.",
      code: "MODE_FORBIDDEN",
    });
  });

  it("returns 503 for data sources that are not ready", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = apiErrorFromUnknown(
      new DataSourceNotReadyError("DATABASE_URL is required when PDS_DATA_MODE=postgres."),
      "test",
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "The configured dataset is not ready. Check the server's data configuration.",
      code: "NOT_READY",
    });
  });

  it("returns a typed 500 for unexpected failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = apiErrorFromUnknown(new Error("boom"), "test", "Unable to load.");
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Unable to load.",
      code: "INTERNAL_ERROR",
    });
  });

  it("includes validation issues when provided", async () => {
    const response = apiErrorResponse(400, "INVALID_FILTERS", "Invalid filters.", [
      { path: ["limit"], message: "Too big" },
    ]);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Invalid filters.",
      code: "INVALID_FILTERS",
      issues: [{ path: ["limit"], message: "Too big" }],
    });
  });
});
