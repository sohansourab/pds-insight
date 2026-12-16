import { describe, expect, it } from "vitest";
import { DataSourceNotReadyError } from "@/lib/data-errors";
import {
  buildObservationFilterClauses,
  buildObservationOrderBy,
  escapeLikePattern,
  resolveRuntimeDatabaseUrl,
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

describe("observation sort ordering", () => {
  it("preserves the default order when sort is omitted", () => {
    expect(buildObservationOrderBy({})).toBe(
      "ORDER BY sv.id, o.window_type, g.original_label, o.measure, o.beneficiary_category, o.id",
    );
  });

  it("maps whitelisted sort fields and directions to SQL", () => {
    expect(buildObservationOrderBy({ sort: "state", order: "desc" })).toBe(
      "ORDER BY g.original_label DESC NULLS LAST, sv.id, o.window_type, g.original_label, o.measure, o.beneficiary_category, o.id",
    );
    expect(buildObservationOrderBy({ sort: "quantity", order: "asc" })).toBe(
      "ORDER BY o.original_value ASC NULLS LAST, sv.id, o.window_type, g.original_label, o.measure, o.beneficiary_category, o.id",
    );
  });
});

describe("runtime database URL selection", () => {
  it("prefers DATABASE_URL_POOLED when set", () => {
    expect(resolveRuntimeDatabaseUrl({
      DATABASE_URL: "postgresql://direct@example.test/db",
      DATABASE_URL_POOLED: "postgresql://pooled@example.test/db",
    })).toBe("postgresql://pooled@example.test/db");
  });

  it("falls back to DATABASE_URL when pooled is not set", () => {
    expect(resolveRuntimeDatabaseUrl({
      DATABASE_URL: "postgresql://direct@example.test/db",
    })).toBe("postgresql://direct@example.test/db");
  });

  it("throws a not-ready error when neither URL is set", () => {
    expect(() => resolveRuntimeDatabaseUrl({})).toThrow(DataSourceNotReadyError);
  });
});
