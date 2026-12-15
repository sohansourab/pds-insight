import { createHash } from "node:crypto";

export const OBSERVATION_COLUMNS = [
  { path: "allocation.aay", measure: "allocation", category: "AAY" },
  { path: "allocation.phh", measure: "allocation", category: "PHH" },
  { path: "allocation.tideOver", measure: "allocation", category: "TIDE_OVER" },
  { path: "allocation.total", measure: "allocation", category: "TOTAL" },
  { path: "offtake.aay", measure: "offtake", category: "AAY" },
  { path: "offtake.phh", measure: "offtake", category: "PHH" },
  { path: "offtake.tideOver", measure: "offtake", category: "TIDE_OVER" },
  { path: "offtake.total", measure: "offtake", category: "TOTAL" },
  { path: "distribution.aay", measure: "distribution", category: "AAY" },
  { path: "distribution.phh", measure: "distribution", category: "PHH" },
  { path: "distribution.total", measure: "distribution", category: "TOTAL" },
];

function getPath(object, path) {
  return path.split(".").reduce((value, key) => value?.[key], object);
}

function toThousandths(value, context) {
  if (typeof value !== "string" || !/^\d+\.\d{3}$/.test(value)) {
    throw new TypeError(`Invalid source quantity in ${context}: ${String(value)}`);
  }
  const [whole, fraction] = value.split(".");
  return BigInt(whole) * 1000n + BigInt(fraction);
}

export function parseSignedThousandths(value) {
  if (typeof value !== "string" || !/^-?\d+\.\d{3}$/.test(value)) {
    throw new TypeError(`Invalid printed difference: ${String(value)}`);
  }
  const negative = value.startsWith("-");
  const [whole, fraction] = value.replace(/^-/, "").split(".");
  const magnitude = BigInt(whole) * 1000n + BigInt(fraction);
  return negative ? -magnitude : magnitude;
}

export function classifyRoundingDifference(difference, roundedQuantityCount) {
  const magnitude = parseSignedThousandths(difference);
  const count = BigInt(roundedQuantityCount);
  const absoluteMagnitude = magnitude < 0n ? -magnitude : magnitude;
  return absoluteMagnitude * 2n <= count ? "rounding" : "material";
}

function formatThousandths(value) {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 1000n}.${String(absolute % 1000n).padStart(3, "0")}`;
}

export function compareCumulativeDelta(currentEdition, previousEdition) {
  if (!previousEdition) {
    return {
      status: "not_applicable_no_previous_edition",
      columns: Object.fromEntries(OBSERVATION_COLUMNS.map(({ path }) => [path, {
        matches: 0,
        mismatches: 0,
        notComparable: 0,
      }])),
      mismatches: [],
    };
  }

  const columns = Object.fromEntries(OBSERVATION_COLUMNS.map(({ path }) => [path, {
    matches: 0,
    mismatches: 0,
    notComparable: 0,
  }]));
  const mismatches = [];
  const currentMonthly = currentEdition.tables.monthly.rows;
  const currentCumulative = currentEdition.tables.cumulative.rows;
  const previousCumulative = previousEdition.tables.cumulative.rows;

  if (
    currentMonthly.length !== 36
    || currentCumulative.length !== 36
    || previousCumulative.length !== 36
  ) {
    throw new Error("Cumulative/monthly reconciliation requires 36 State/UT rows in each table.");
  }

  const rowCount = currentMonthly.length + 1; // Include each printed Total row.
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const isTotal = rowIndex === currentMonthly.length;
    const monthlyRow = isTotal ? { stateLabel: "Total", sourceRowNumber: null, values: currentEdition.tables.monthly.reportedTotals } : currentMonthly[rowIndex];
    const cumulativeRow = isTotal ? { stateLabel: "Total", sourceRowNumber: null, values: currentEdition.tables.cumulative.reportedTotals } : currentCumulative[rowIndex];
    const previousRow = isTotal ? { stateLabel: "Total", sourceRowNumber: null, values: previousEdition.tables.cumulative.reportedTotals } : previousCumulative[rowIndex];

    if (!isTotal && (
      monthlyRow.stateLabel !== cumulativeRow.stateLabel
      || monthlyRow.stateLabel !== previousRow.stateLabel
      || monthlyRow.sourceRowNumber !== cumulativeRow.sourceRowNumber
      || monthlyRow.sourceRowNumber !== previousRow.sourceRowNumber
    )) {
      throw new Error(`State/UT row alignment changed at row ${rowIndex + 1}; refusing reconciliation.`);
    }

    for (const { path, measure, category } of OBSERVATION_COLUMNS) {
      const monthlyValue = getPath(monthlyRow.values, path);
      const cumulativeValue = getPath(cumulativeRow.values, path);
      const previousValue = getPath(previousRow.values, path);
      const summary = columns[path];
      if (monthlyValue === null || cumulativeValue === null || previousValue === null) {
        summary.notComparable += 1;
        continue;
      }
      const delta = toThousandths(cumulativeValue, `${currentEdition.edition.editionLabel} cumulative ${path}`)
        - toThousandths(previousValue, `${previousEdition.edition.editionLabel} cumulative ${path}`);
      const monthly = toThousandths(monthlyValue, `${currentEdition.edition.editionLabel} monthly ${path}`);
      const difference = delta - monthly;
      if (difference === 0n) {
        summary.matches += 1;
        continue;
      }
      summary.mismatches += 1;
      mismatches.push({
        tableKind: "monthly",
        sourcePage: currentEdition.tables.monthly.pdfPage,
        sourceRowNumber: monthlyRow.sourceRowNumber,
        stateLabel: monthlyRow.stateLabel,
        measure,
        beneficiaryCategory: category,
        column: path,
        previousCumulativeValue: previousValue,
        cumulativeValue,
        monthlyValue,
        cumulativeDelta: formatThousandths(delta),
        deltaMinusMonthly: formatThousandths(difference),
        rowType: isTotal ? "total" : "state_ut",
      });
    }
  }

  return { status: "informational", columns, mismatches };
}

export function createIssueKey(sourceVersionSha256, issue) {
  const stable = JSON.stringify({
    sourceVersionSha256,
    issueCode: issue.issueCode,
    tableKind: issue.tableKind ?? null,
    sourcePage: issue.sourcePage ?? null,
    sourceRowNumber: issue.sourceRowNumber ?? null,
    stateLabel: issue.stateLabel ?? null,
    measure: issue.measure ?? null,
    beneficiaryCategory: issue.beneficiaryCategory ?? null,
    column: issue.column ?? null,
    context: issue.context ?? null,
  });
  return createHash("sha256").update(stable, "utf8").digest("hex");
}

export function observationCellKey(tableKind, sourceRowNumber, measure, category) {
  return [tableKind, sourceRowNumber, measure, category].join("|");
}

export function originalValueForStorage(value) {
  if (value !== null && (typeof value !== "string" || !/^\d+\.\d{3}$/.test(value))) {
    throw new TypeError(`Invalid source value for storage: ${String(value)}`);
  }
  return {
    originalValueText: value,
    originalValue: value,
    normalizedValue: null,
    normalizedUnit: null,
  };
}
