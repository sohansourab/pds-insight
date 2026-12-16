import { describe, expect, it } from "vitest";
import { demoDataset, getDemoObservations, observationsToRows } from "@/lib/demo-data";
import { calculateOfftakeToAllocationRatio } from "@/lib/metrics";
import { observationFilterSchema } from "@/lib/types";

describe("May 2026 demo excerpt", () => {
  it("keeps the sample limited and carries unresolved provenance", () => {
    const observations = getDemoObservations();
    expect(demoDataset.rows).toHaveLength(3);
    expect(observations).toHaveLength(33);
    expect(demoDataset.source.extractedStateRows).toBe(3);
    expect(demoDataset.source.stateRowsInSource).toBe(36);
    expect(observations.every((item) => item.validationStatus === "demo-only")).toBe(true);
    expect(observations.every((item) => item.reportingPeriodStatus === "conflicting")).toBe(true);
  });

  it("does not create a Tide Over Distribution observation", () => {
    const observations = getDemoObservations();
    expect(observations.some(
      (item) => item.measure === "distribution" && item.beneficiaryCategory === "TIDE_OVER",
    )).toBe(false);
    expect(observations.filter((item) => item.measure === "distribution")
      .every((item) => item.measureDefinitionStatus === "unresolved")).toBe(true);
  });

  it("preserves source totals and the printed unit in grouped rows", () => {
    const rows = observationsToRows(getDemoObservations());
    expect(rows.map((row) => row.stateLabel)).toEqual(["Andhra Pradesh", "Bihar", "Goa"]);
    expect(rows[0]?.allocation.total).toBe("155.987");
    expect(rows[1]?.offtake.total).toBe("647.809");
    expect(rows[2]?.distribution.total).toBe("0.050");
    expect(getDemoObservations().every((item) => item.originalUnit === "thousand tons")).toBe(true);
  });

  it("does not calculate an offtake ratio for the disputed source period", () => {
    expect(calculateOfftakeToAllocationRatio({
      allocation: "100",
      offtake: "50",
      allocationUnit: "thousand tons",
      offtakeUnit: "thousand tons",
      periodStatus: "conflicting",
    })).toEqual({ value: null, reason: "period-unconfirmed" });
  });
});

describe("observation filters", () => {
  it("defaults the limit and rejects an out-of-range limit", () => {
    expect(observationFilterSchema.parse({}).limit).toBe(50);
    expect(observationFilterSchema.safeParse({ limit: 101 }).success).toBe(false);
  });

  it("accepts whitelisted sort fields and rejects unknown ones", () => {
    expect(observationFilterSchema.parse({}).order).toBe("asc");
    expect(observationFilterSchema.parse({ sort: "state", order: "desc" }))
      .toMatchObject({ sort: "state", order: "desc" });
    expect(observationFilterSchema.safeParse({ sort: "id; DROP TABLE observations" }).success)
      .toBe(false);
  });

  it("handles missing and zero denominators without manufacturing a ratio", () => {
    const common = {
      allocationUnit: "MT",
      offtakeUnit: "MT",
      periodStatus: "confirmed" as const,
    };
    expect(calculateOfftakeToAllocationRatio({
      ...common,
      allocation: null,
      offtake: "10",
    })).toEqual({ value: null, reason: "missing-input" });
    expect(calculateOfftakeToAllocationRatio({
      ...common,
      allocation: "0",
      offtake: "10",
    })).toEqual({ value: null, reason: "zero-denominator" });
    expect(calculateOfftakeToAllocationRatio({
      ...common,
      allocation: "100",
      offtake: "50",
    })).toEqual({ value: 50, reason: null });
  });
});
