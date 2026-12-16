import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as exportGET } from "@/app/api/v1/export/route";
import { GET as healthGET } from "@/app/api/v1/health/route";
import { GET as observationsGET } from "@/app/api/v1/observations/route";
import { GET as periodsGET } from "@/app/api/v1/periods/route";
import { GET as qualityGET } from "@/app/api/v1/quality/route";
import { GET as summaryGET } from "@/app/api/v1/summary/route";
import { resetRateLimitState } from "@/lib/rate-limit";

afterEach(() => {
  resetRateLimitState();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function request(path: string, ip = "192.0.2.1") {
  return new Request(`http://localhost${path}`, {
    headers: { "x-forwarded-for": ip },
  });
}

describe("API error responses by data mode", () => {
  it("returns 403 MODE_FORBIDDEN for local-review in production", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PDS_DATA_MODE", "local-review");
    const expected = {
      error: "PDS_DATA_MODE=local-review is unavailable in production.",
      code: "MODE_FORBIDDEN",
    };

    for (const response of [
      await observationsGET(request("/api/v1/observations")),
      await summaryGET(request("/api/v1/summary")),
      await periodsGET(request("/api/v1/periods")),
      await qualityGET(request("/api/v1/quality")),
    ]) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual(expected);
    }

    const health = await healthGET(request("/api/v1/health"));
    expect(health.status).toBe(403);
    await expect(health.json()).resolves.toEqual({
      status: "not-ready",
      ...expected,
    });
  });

  it("rejects invalid window and pagination filters with typed Zod errors", async () => {
    vi.stubEnv("PDS_DATA_MODE", "postgres");
    const invalidWindow = await observationsGET(request("/api/v1/observations?window=yearly"));
    expect(invalidWindow.status).toBe(400);
    await expect(invalidWindow.json()).resolves.toMatchObject({
      code: "INVALID_FILTERS",
      error: "Invalid observation filters.",
    });
    const invalidOffset = await observationsGET(request("/api/v1/observations?offset=-1"));
    expect(invalidOffset.status).toBe(400);
    await expect(invalidOffset.json()).resolves.toMatchObject({ code: "INVALID_FILTERS" });
  });

  it("returns 403 for local-review observation reads in development", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PDS_DATA_MODE", "local-review");
    const response = await observationsGET(request("/api/v1/observations"));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "Observation API reads are disabled in local-review mode.",
      code: "MODE_FORBIDDEN",
    });
  });

  it("returns 503 NOT_READY when postgres mode lacks DATABASE_URL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("PDS_DATA_MODE", "postgres");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("DATABASE_URL_POOLED", "");

    for (const response of [
      await observationsGET(request("/api/v1/observations")),
      await summaryGET(request("/api/v1/summary")),
      await periodsGET(request("/api/v1/periods")),
      await qualityGET(request("/api/v1/quality")),
    ]) {
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({
        error: "The configured dataset is not ready. Check the server's data configuration.",
        code: "NOT_READY",
      });
    }

    const health = await healthGET(request("/api/v1/health"));
    expect(health.status).toBe(503);
    await expect(health.json()).resolves.toEqual({
      status: "not-ready",
      error: "The configured dataset is not ready.",
      code: "NOT_READY",
    });
  });

  it("keeps exports gated unless reuse permission is confirmed", async () => {
    vi.stubEnv("PDS_ALLOW_EXPORT", "true");
    vi.stubEnv("PDS_REUSE_PERMISSION_CONFIRMED", "true");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PDS_DATA_MODE", "local-review");
    const response = await exportGET(request("/api/v1/export"));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "PDS_DATA_MODE=local-review is unavailable in production.",
      code: "MODE_FORBIDDEN",
    });
  });

  it("returns 403 when export is allowed but reuse permission is not confirmed", async () => {
    vi.stubEnv("PDS_ALLOW_EXPORT", "true");
    vi.stubEnv("PDS_DATA_MODE", "postgres");

    for (const confirmation of ["", "false"]) {
      resetRateLimitState();
      vi.stubEnv("PDS_REUSE_PERMISSION_CONFIRMED", confirmation);
      const response = await exportGET(request("/api/v1/export"));
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "Exports are disabled until reuse permission is confirmed.",
        code: "EXPORT_DISABLED",
      });
    }
  });
});
