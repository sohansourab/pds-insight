import { describe, expect, it } from "vitest";
import {
  buildObservationFilterClauses,
  escapeLikePattern,
} from "@/lib/repository";

describe("state ILIKE filter escaping", () => {
  it("escapes wildcard and escape characters", () => {
    expect(escapeLikePattern("100%_\\")).toBe("100\\%\\_\\\\");
    expect(escapeLikePattern("Andhra Pradesh")).toBe("Andhra Pradesh");
  });

  it("uses an escaped param and explicit ESCAPE clause in SQL", () => {
    const { clauses, values } = buildObservationFilterClauses({
      state: "100%_\\",
      limit: 25,
    });
    expect(values).toEqual(["%100\\%\\_\\\\%"]);
    expect(clauses).toContain("g.original_label ILIKE $1 ESCAPE '\\'");
  });

  it("keeps plain state searches working", () => {
    const { clauses, values } = buildObservationFilterClauses({
      state: "Goa",
      limit: 25,
    });
    expect(values).toEqual(["%Goa%"]);
    expect(clauses).toContain("g.original_label ILIKE $1 ESCAPE '\\'");
  });
});
