export type MetricResult =
  | { value: number; reason: null }
  | { value: null; reason: "missing-input" | "period-unconfirmed" | "unit-mismatch" | "zero-denominator" };

export function calculateOfftakeToAllocationRatio(input: {
  allocation: string | null;
  offtake: string | null;
  allocationUnit: string;
  offtakeUnit: string;
  periodStatus: "conflicting" | "confirmed" | "unknown";
}): MetricResult {
  if (input.periodStatus !== "confirmed") {
    return { value: null, reason: "period-unconfirmed" };
  }
  if (input.allocationUnit !== input.offtakeUnit) {
    return { value: null, reason: "unit-mismatch" };
  }
  if (input.allocation === null || input.offtake === null) {
    return { value: null, reason: "missing-input" };
  }

  const allocation = Number(input.allocation);
  const offtake = Number(input.offtake);
  if (!Number.isFinite(allocation) || !Number.isFinite(offtake) || allocation < 0 || offtake < 0) {
    return { value: null, reason: "missing-input" };
  }
  if (allocation === 0) {
    return { value: null, reason: "zero-denominator" };
  }

  return { value: (offtake / allocation) * 100, reason: null };
}
