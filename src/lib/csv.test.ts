import { describe, expect, it } from "vitest";
import { escapeCsvCell, toCsv } from "@/lib/csv";

describe("CSV output", () => {
  it("quotes fields and escapes spreadsheet formulas", () => {
    expect(escapeCsvCell('=HYPERLINK("https://example.test")'))
      .toBe('"\'=HYPERLINK(""https://example.test"")"');
    expect(escapeCsvCell("A, B")).toBe('"A, B"');
  });

  it("preserves multiline values inside CSV quoting", () => {
    expect(toCsv(["state"], [["First\nSecond"]])).toBe('"state"\r\n"First\nSecond"');
  });

  it("serializes a missing source quantity as an empty cell, not zero", () => {
    expect(toCsv(["quantity"], [[null]])).toBe('"quantity"\r\n""');
  });
});
