import { describe, expect, it } from "vitest";
import { toPrintedTotals } from "@/lib/postgres-ui";

describe("toPrintedTotals", () => {
  it("maps reported totals from the ingestion report shape", () => {
    expect(toPrintedTotals({
      allocation: {
        aay: "1.000",
        phh: "2.000",
        tideOver: "0.000",
        total: "3.000",
      },
      offtake: {
        aay: "4.000",
        phh: "5.000",
        tideOver: "0.000",
        total: "9.000",
      },
      distribution: {
        aay: null,
        phh: "6.000",
        tideOver: null,
        total: null,
      },
    })).toEqual({
      allocation: { AAY: "1.000", PHH: "2.000", TIDE_OVER: "0.000", TOTAL: "3.000" },
      offtake: { AAY: "4.000", PHH: "5.000", TIDE_OVER: "0.000", TOTAL: "9.000" },
      distribution: { AAY: null, PHH: "6.000", TIDE_OVER: null, TOTAL: null },
    });
  });

  it("returns null when the report totals are absent or malformed", () => {
    expect(toPrintedTotals(null)).toBeNull();
    expect(toPrintedTotals(["allocation"])).toBeNull();
    expect(toPrintedTotals("allocation")).toBeNull();
  });

  it("leaves missing measures and non-string values null", () => {
    expect(toPrintedTotals({ allocation: { aay: 1, phh: "2.000" } })).toEqual({
      allocation: { AAY: null, PHH: "2.000", TIDE_OVER: null, TOTAL: null },
      offtake: { AAY: null, PHH: null, TIDE_OVER: null, TOTAL: null },
      distribution: { AAY: null, PHH: null, TIDE_OVER: null, TOTAL: null },
    });
  });
});
