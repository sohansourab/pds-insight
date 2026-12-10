import { describe, expect, it } from "vitest";
import { calculateOfftakeToAllocationRatio } from "@/lib/metrics";

const alignedInputs = {
  allocation: "200",
  offtake: "150",
  allocationUnit: "thousand tons",
  offtakeUnit: "thousand tons",
  periodStatus: "confirmed" as const,
};

describe("calculateOfftakeToAllocationRatio", () => {
  it("calculates a ratio only for aligned, confirmed quantities", () => {
    expect(calculateOfftakeToAllocationRatio(alignedInputs)).toEqual({
      value: 75,
      reason: null,
    });
  });

  it.each([
    [{ ...alignedInputs, allocation: null }, "missing-input"],
    [{ ...alignedInputs, allocation: "0" }, "zero-denominator"],
    [{ ...alignedInputs, periodStatus: "conflicting" as const }, "period-unconfirmed"],
    [{ ...alignedInputs, offtakeUnit: "metric tonnes" }, "unit-mismatch"],
    [{ ...alignedInputs, offtake: "invalid" }, "missing-input"],
  ] as const)("withholds a ratio when the inputs are not comparable", (input, reason) => {
    expect(calculateOfftakeToAllocationRatio(input)).toEqual({
      value: null,
      reason,
    });
  });
});
