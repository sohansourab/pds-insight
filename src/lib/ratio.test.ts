import { describe, expect, it } from "vitest";
import { offtakeAllocationRatio, parseThousandths } from "@/lib/ratio";

describe("offtake-to-allocation ratio", () => {
  it("parses quantities with up to three decimals into thousandths", () => {
    expect(parseThousandths("20.853")).toBe(20853n);
    expect(parseThousandths("0.5")).toBe(500n);
    expect(parseThousandths("12")).toBe(12000n);
    expect(parseThousandths("-1")).toBeNull();
  });

  it("computes a one-decimal percentage from matched inputs", () => {
    expect(offtakeAllocationRatio("4139.090", "4607.409")).toBe("89.8%");
    expect(offtakeAllocationRatio("1", "3")).toBe("33.3%");
  });

  it("returns null instead of inventing a zero rate", () => {
    expect(offtakeAllocationRatio("10", "0")).toBeNull();
    expect(offtakeAllocationRatio(null, "10")).toBeNull();
    expect(offtakeAllocationRatio("10", null)).toBeNull();
  });
});
