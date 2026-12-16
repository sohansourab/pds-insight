import { describe, expect, it } from "vitest";
import { CROSS_EDITION_TOOLTIP, crossEditionFlagKey } from "@/lib/cross-edition";

describe("crossEditionFlagKey", () => {
  it("joins edition, measure, category, and state in a stable key", () => {
    expect(crossEditionFlagKey("May 2026", "allocation", "AAY", "Bihar"))
      .toBe("May 2026|allocation|AAY|Bihar");
  });

  it("keeps values containing separators distinguishable by position", () => {
    expect(crossEditionFlagKey("A|B", "offtake", "TOTAL", "State|UT"))
      .toBe("A|B|offtake|TOTAL|State|UT");
  });

  it("states the reconciliation condition without claiming a series", () => {
    expect(CROSS_EDITION_TOOLTIP).toBe(
      "cumulative(N) minus cumulative(N-1) does not equal monthly(N)",
    );
  });
});
