import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyRoundingDifference,
  compareCumulativeDelta,
  createIssueKey,
  OBSERVATION_COLUMNS,
  originalValueForStorage,
} from "../scripts/import_logic.mjs";

function emptyValues(value = "0.000") {
  return {
    allocation: { aay: value, phh: value, tideOver: value, total: value },
    offtake: { aay: value, phh: value, tideOver: value, total: value },
    distribution: { aay: value, phh: value, total: value },
  };
}

function tableRows(prefix, value) {
  return Array.from({ length: 36 }, (_, index) => ({
    sourceRowNumber: String(index + 1),
    stateLabel: `State ${index + 1}`,
    values: emptyValues(value),
  }));
}

function edition(slug, value, total = value) {
  const rows = tableRows(slug, value);
  return {
    edition: { editionLabel: slug },
    tables: {
      monthly: {
        pdfPage: 18,
        rows,
        reportedTotals: emptyValues(total),
      },
      cumulative: {
        pdfPage: 19,
        rows: tableRows(slug, value),
        reportedTotals: emptyValues(total),
      },
    },
  };
}

test("cumulative delta reconciliation counts exact matches including printed Total", () => {
  const current = edition("June", "3.000");
  const previous = edition("May", "2.000");
  for (const row of current.tables.monthly.rows) row.values = emptyValues("1.000");
  current.tables.monthly.reportedTotals = emptyValues("1.000");
  current.tables.cumulative.reportedTotals = emptyValues("3.000");
  previous.tables.cumulative.reportedTotals = emptyValues("2.000");

  const result = compareCumulativeDelta(current, previous);
  assert.equal(result.status, "informational");
  assert.equal(result.mismatches.length, 0);
  for (const { path } of OBSERVATION_COLUMNS) {
    assert.deepEqual(result.columns[path], { matches: 37, mismatches: 0, notComparable: 0 });
  }
});

test("cumulative delta mismatch is reported without changing source values", () => {
  const current = edition("June", "3.000");
  const previous = edition("May", "2.000");
  for (const row of current.tables.monthly.rows) row.values = emptyValues("1.000");
  current.tables.monthly.reportedTotals = emptyValues("1.000");
  current.tables.cumulative.reportedTotals = emptyValues("3.000");
  previous.tables.cumulative.reportedTotals = emptyValues("2.000");
  current.tables.monthly.rows[0].values.allocation.aay = "1.000";
  current.tables.cumulative.rows[0].values.allocation.aay = "3.001";
  current.tables.monthly.reportedTotals.allocation.aay = "1.000";
  current.tables.cumulative.reportedTotals.allocation.aay = "3.000";
  previous.tables.cumulative.reportedTotals.allocation.aay = "2.000";

  const result = compareCumulativeDelta(current, previous);
  assert.equal(result.columns["allocation.aay"].mismatches, 1);
  assert.equal(result.columns["allocation.aay"].matches, 36);
  assert.equal(result.mismatches[0].deltaMinusMonthly, "0.001");
  assert.equal(current.tables.cumulative.rows[0].values.allocation.aay, "3.001");
});

test("blank source cells are not coerced to zero during storage or reconciliation", () => {
  assert.deepEqual(originalValueForStorage(null), {
    originalValueText: null,
    originalValue: null,
    normalizedValue: null,
    normalizedUnit: null,
  });
  const current = edition("September", "3.000");
  const previous = edition("August", "2.000");
  for (const row of current.tables.monthly.rows) row.values = emptyValues("1.000");
  current.tables.monthly.reportedTotals = emptyValues("1.000");
  current.tables.cumulative.reportedTotals = emptyValues("3.000");
  previous.tables.cumulative.reportedTotals = emptyValues("2.000");
  current.tables.monthly.rows[0].values.distribution.aay = null;

  const result = compareCumulativeDelta(current, previous);
  assert.equal(result.columns["distribution.aay"].notComparable, 1);
  assert.equal(result.columns["distribution.aay"].matches, 36);
  assert.equal(result.columns["distribution.aay"].mismatches, 0);
  assert.equal(current.tables.monthly.rows[0].values.distribution.aay, null);
});

test("May cumulative reconciliation is explicitly not applicable without a prior edition", () => {
  const result = compareCumulativeDelta(edition("May", "1.000"), null);
  assert.equal(result.status, "not_applicable_no_previous_edition");
  assert.equal(result.mismatches.length, 0);
  for (const column of Object.values(result.columns)) {
    assert.deepEqual(column, { matches: 0, mismatches: 0, notComparable: 0 });
  }
});

test("check (b) severity uses inclusive integer-thousandth rounding boundary", () => {
  assert.equal(classifyRoundingDifference("0.002", 4), "rounding");
  assert.equal(classifyRoundingDifference("0.003", 4), "material");
  assert.equal(classifyRoundingDifference("-0.002", 4), "rounding");
  assert.equal(classifyRoundingDifference("0.001", 3), "rounding");
  assert.equal(classifyRoundingDifference("0.002", 3), "material");
});

test("issue keys are deterministic for the same source version and issue dimensions", () => {
  const issue = {
    issueCode: "missing_cell",
    tableKind: "monthly",
    sourcePage: 18,
    sourceRowNumber: "20",
    stateLabel: "Odisha",
    measure: "distribution",
    beneficiaryCategory: "AAY",
    context: { tableKind: "monthly", rowType: "state_ut" },
  };
  const first = createIssueKey("a".repeat(64), issue);
  assert.equal(first, createIssueKey("a".repeat(64), { ...issue }));
  assert.notEqual(first, createIssueKey("b".repeat(64), issue));
});
