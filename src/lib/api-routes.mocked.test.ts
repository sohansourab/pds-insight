import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiObservation,
  ObservationPage,
  PeriodsApi,
  SummaryApi,
} from "@/lib/api-schemas";
import { DataModeError, DataSourceNotReadyError } from "@/lib/data-errors";
import {
  RATE_LIMIT_MAX_REQUESTS,
  resetRateLimitState,
} from "@/lib/rate-limit";
import type { Observation } from "@/lib/types";

vi.mock("@/lib/postgres-api", () => ({
  getPostgresApiSummary: vi.fn(),
  getPostgresApiPeriods: vi.fn(),
  getPostgresApiQuality: vi.fn(),
  getPostgresObservationPage: vi.fn(),
}));

vi.mock("@/lib/repository", () => ({
  checkReadiness: vi.fn(),
  getValidatedObservationsForExport: vi.fn(),
}));

import { GET as exportGET } from "@/app/api/v1/export/route";
import { GET as healthGET } from "@/app/api/v1/health/route";
import { GET as observationsGET } from "@/app/api/v1/observations/route";
import { GET as periodsGET } from "@/app/api/v1/periods/route";
import { GET as qualityGET } from "@/app/api/v1/quality/route";
import { GET as summaryGET } from "@/app/api/v1/summary/route";
import {
  getPostgresApiPeriods,
  getPostgresApiQuality,
  getPostgresApiSummary,
  getPostgresObservationPage,
} from "@/lib/postgres-api";
import {
  checkReadiness,
  getValidatedObservationsForExport,
} from "@/lib/repository";

const apiObservation: ApiObservation = {
  id: "obs-1",
  stateLabel: "Andhra Pradesh",
  normalizedStateKey: "andhra-pradesh",
  stateCode: "1",
  scheme: "NFSA",
  beneficiaryCategory: "AAY",
  measure: "allocation",
  originalQuantity: "31.796",
  originalUnit: "thousand tons",
  normalizedQuantity: "31.796",
  normalizedUnit: "thousand tons",
  reportingPeriodLabel: "May 2026",
  windowType: "month",
  reportingPeriodStatus: "confirmed",
  measureDefinitionStatus: "source-defined",
  sourceEdition: "May 2026",
  sourceUrl: "https://example.test/bulletin.pdf",
  printedPage: 18,
  pdfPage: 18,
  sourceRowNumber: "1",
  validationStatus: "validated",
  materialIssueCount: 0,
};

const observationPage: ObservationPage = {
  mode: "postgres",
  total: 1,
  count: 1,
  limit: 50,
  offset: 0,
  edition: null,
  windowType: null,
  observations: [apiObservation],
  printedTotal: null,
};

const summaryPayload: SummaryApi = {
  mode: "postgres",
  editionCount: 1,
  editions: ["May 2026"],
  states: 36,
  observationCountsByStatus: {
    validated: 396,
    provisional: 0,
    quarantined: 0,
    pending: 0,
    total: 396,
  },
  lastIngestion: "2026-12-10T00:00:00.000Z",
};

const periodsPayload: PeriodsApi = {
  mode: "postgres",
  count: 1,
  periods: [{
    edition: "May 2026",
    sha256Prefix: "78d1826eb344",
    sourceUrl: "https://example.test/bulletin.pdf",
    retrievedAt: "2026-12-10T00:00:00.000Z",
    windows: [
      { type: "month", printedPage: 18, pdfPage: 18, observationCount: 396 },
      { type: "cumulative", printedPage: 19, pdfPage: 19, observationCount: 396 },
    ],
  }],
};

const qualityPayload = {
  mode: "postgres" as const,
  editions: [{ edition: "May 2026", issueCount: 0, counts: [] }],
  distributionFlag: {
    active: false,
    message: null,
    matches: 0,
    mismatches: 0,
    notComparable: 0,
    comparisons: 0,
  },
  materialIssues: [],
  crossEditionIssues: [],
};

const exportObservation: Observation = {
  id: "obs-1",
  stateLabel: "Andhra Pradesh",
  normalizedStateKey: "andhra-pradesh",
  stateCode: "1",
  scheme: "NFSA",
  beneficiaryCategory: "AAY",
  measure: "allocation",
  originalQuantity: "31.796",
  originalUnit: "thousand tons",
  normalizedQuantity: "31.796",
  normalizedUnit: "thousand tons",
  reportingPeriodLabel: "May 2026",
  windowType: "month",
  materialIssueCount: 0,
  reportingPeriodStatus: "confirmed",
  measureDefinitionStatus: "source-defined",
  revisionStatus: "unknown",
  sourceEdition: "May 2026",
  sourceUrl: "https://example.test/bulletin.pdf",
  printedPage: 18,
  pdfPage: 18,
  sourceRowNumber: "1",
  validationStatus: "validated",
};

type RouteHandler = (request: Request) => Promise<Response>;

interface RouteCase {
  name: string;
  path: string;
  get: RouteHandler;
  setupForbidden: () => void;
  forbiddenCode: string;
  setupUnavailable: () => void;
}

const routeCases: RouteCase[] = [
  {
    name: "observations",
    path: "/api/v1/observations",
    get: observationsGET,
    setupForbidden: () => {
      vi.mocked(getPostgresObservationPage).mockRejectedValueOnce(
        new DataModeError("Observation API reads are disabled in local-review mode."),
      );
    },
    forbiddenCode: "MODE_FORBIDDEN",
    setupUnavailable: () => {
      vi.mocked(getPostgresObservationPage).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
  {
    name: "summary",
    path: "/api/v1/summary",
    get: summaryGET,
    setupForbidden: () => {
      vi.mocked(getPostgresApiSummary).mockRejectedValueOnce(
        new DataModeError("This read-only API requires PDS_DATA_MODE=postgres."),
      );
    },
    forbiddenCode: "MODE_FORBIDDEN",
    setupUnavailable: () => {
      vi.mocked(getPostgresApiSummary).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
  {
    name: "periods",
    path: "/api/v1/periods",
    get: periodsGET,
    setupForbidden: () => {
      vi.mocked(getPostgresApiPeriods).mockRejectedValueOnce(
        new DataModeError("This read-only API requires PDS_DATA_MODE=postgres."),
      );
    },
    forbiddenCode: "MODE_FORBIDDEN",
    setupUnavailable: () => {
      vi.mocked(getPostgresApiPeriods).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
  {
    name: "quality",
    path: "/api/v1/quality",
    get: qualityGET,
    setupForbidden: () => {
      vi.mocked(getPostgresApiQuality).mockRejectedValueOnce(
        new DataModeError("This read-only API requires PDS_DATA_MODE=postgres."),
      );
    },
    forbiddenCode: "MODE_FORBIDDEN",
    setupUnavailable: () => {
      vi.mocked(getPostgresApiQuality).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
  {
    name: "health",
    path: "/api/v1/health",
    get: healthGET,
    setupForbidden: () => {
      vi.mocked(checkReadiness).mockRejectedValueOnce(
        new DataModeError("PDS_DATA_MODE=local-review is unavailable in production."),
      );
    },
    forbiddenCode: "MODE_FORBIDDEN",
    setupUnavailable: () => {
      vi.mocked(checkReadiness).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
  {
    name: "export",
    path: "/api/v1/export",
    get: exportGET,
    setupForbidden: () => {
      vi.stubEnv("PDS_DATA_MODE", "demo");
    },
    forbiddenCode: "EXPORT_NOT_ALLOWED",
    setupUnavailable: () => {
      vi.mocked(getValidatedObservationsForExport).mockRejectedValueOnce(
        new DataSourceNotReadyError("database unavailable"),
      );
    },
  },
];

function request(path: string, ip = "192.0.2.10") {
  return new Request(`http://localhost${path}`, {
    headers: { "x-forwarded-for": ip },
  });
}

beforeEach(() => {
  resetRateLimitState();
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("PDS_DATA_MODE", "postgres");
  vi.stubEnv("PDS_ALLOW_EXPORT", "true");
  vi.stubEnv("PDS_REUSE_PERMISSION_CONFIRMED", "true");
  vi.mocked(getPostgresObservationPage).mockResolvedValue(observationPage);
  vi.mocked(getPostgresApiSummary).mockResolvedValue(summaryPayload);
  vi.mocked(getPostgresApiPeriods).mockResolvedValue(periodsPayload);
  vi.mocked(getPostgresApiQuality).mockResolvedValue(qualityPayload);
  vi.mocked(checkReadiness).mockResolvedValue("postgres");
  vi.mocked(getValidatedObservationsForExport).mockResolvedValue([exportObservation]);
});

afterEach(() => {
  resetRateLimitState();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("API route behavior with mocked data access", () => {
  it.each(routeCases.map((route) => [route.name, route] as const))(
    "%s returns 200 with a valid payload",
    async (_name, route) => {
      const response = await route.get(request(route.path));
      expect(response.status).toBe(200);
      if (route.name === "export") {
        expect(response.headers.get("content-type")).toContain("text/csv");
        expect(await response.text()).toContain("Andhra Pradesh");
      } else {
        const body = await response.json();
        expect(body).toMatchObject(route.name === "health"
          ? { status: "ready", mode: "postgres" }
          : { mode: "postgres" });
      }
    },
  );

  it("observations returns 400 INVALID_FILTERS for invalid query parameters", async () => {
    const response = await observationsGET(request("/api/v1/observations?limit=500"));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "INVALID_FILTERS",
      error: "Invalid observation filters.",
    });

    const invalidSort = await observationsGET(
      request("/api/v1/observations?sort=not-a-field"),
    );
    expect(invalidSort.status).toBe(400);
    await expect(invalidSort.json()).resolves.toMatchObject({ code: "INVALID_FILTERS" });
  });

  it("observations forwards validated sort and order parameters", async () => {
    const response = await observationsGET(
      request("/api/v1/observations?sort=quantity&order=desc"),
    );
    expect(response.status).toBe(200);
    expect(getPostgresObservationPage).toHaveBeenCalledWith(expect.objectContaining({
      sort: "quantity",
      order: "desc",
      limit: 50,
      offset: 0,
    }));
  });

  it.each(routeCases.map((route) => [route.name, route] as const))(
    "%s returns 403 when the mode is forbidden",
    async (_name, route) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      route.setupForbidden();
      const response = await route.get(request(route.path));
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        code: route.forbiddenCode,
      });
    },
  );

  it.each(routeCases.map((route) => [route.name, route] as const))(
    "%s returns 429 with Retry-After after 60 requests from one IP",
    async (_name, route) => {
      const ip = "203.0.113.7";
      for (let index = 0; index < RATE_LIMIT_MAX_REQUESTS; index += 1) {
        const response = await route.get(request(route.path, ip));
        expect(response.status).toBe(200);
      }
      const limited = await route.get(request(route.path, ip));
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
      await expect(limited.json()).resolves.toEqual({
        error: "Too many requests. Try again later.",
        code: "RATE_LIMITED",
      });
    },
  );

  it.each(routeCases.map((route) => [route.name, route] as const))(
    "%s returns 503 NOT_READY when the data source is unavailable",
    async (_name, route) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      route.setupUnavailable();
      const response = await route.get(request(route.path));
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ code: "NOT_READY" });
    },
  );
});
