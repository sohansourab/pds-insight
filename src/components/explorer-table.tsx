"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Category, Measure, WindowType } from "@/lib/types";
import type { SourceCell } from "@/lib/postgres-ui";
import { parseThousandths } from "@/lib/ratio";

type MeasureValues = Record<Category, string | null>;
type PrintedTotals = Record<Measure, MeasureValues>;
type SortKey = "state" | Category;
type SortDirection = "ascending" | "descending";

const CATEGORIES: Category[] = ["AAY", "PHH", "TIDE_OVER", "TOTAL"];

const CATEGORY_LABELS: Record<Category, string> = {
  AAY: "AAY",
  PHH: "PHH",
  TIDE_OVER: "Tide over",
  TOTAL: "Source total",
};

const MEASURE_LABELS: Record<Measure, string> = {
  allocation: "Allocation",
  offtake: "Offtake",
  distribution: "Distribution (source label)",
};

function emptyValues(): MeasureValues {
  return { AAY: null, PHH: null, TIDE_OVER: null, TOTAL: null };
}

function QuantityCell({ value }: { value: string | null }) {
  if (value === null) {
    return (
      <td className="numeric-cell">
        <span title="not reported in source" aria-label="not reported in source">
          —
        </span>
      </td>
    );
  }
  return <td className="numeric-cell">{value}</td>;
}

export function ExplorerTable({
  edition,
  windowType,
  cells,
  totals,
  editions,
  unit,
  printedPage,
  pdfPage,
}: {
  edition: string;
  windowType: WindowType;
  cells: SourceCell[];
  totals: PrintedTotals;
  editions: string[];
  unit: string;
  printedPage: number;
  pdfPage: number;
}) {
  const router = useRouter();
  const [measure, setMeasure] = useState<Measure>("allocation");
  const [category, setCategory] = useState<Category | "all">("all");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("state");
  const [sortDirection, setSortDirection] = useState<SortDirection>("ascending");

  const rows = useMemo(() => {
    const byState = new Map<string, {
      sourceRowNumber: string;
      values: Record<Measure, MeasureValues>;
      provisional: boolean;
    }>();
    for (const cell of cells) {
      const row = byState.get(cell.stateLabel) ?? {
        sourceRowNumber: cell.sourceRowNumber,
        values: {
          allocation: emptyValues(),
          offtake: emptyValues(),
          distribution: emptyValues(),
        },
        provisional: false,
      };
      row.values[cell.measure][cell.category] = cell.value;
      if (cell.validationStatus === "provisional") row.provisional = true;
      byState.set(cell.stateLabel, row);
    }
    return [...byState.entries()].map(([stateLabel, row]) => ({
      stateLabel,
      ...row,
    }));
  }, [cells]);

  const availableCategories = measure === "distribution"
    ? CATEGORIES.filter((value) => value !== "TIDE_OVER")
    : CATEGORIES;
  const columns = category === "all" ? availableCategories : [category];
  const filteredRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return [...rows.filter((row) => row.stateLabel.toLocaleLowerCase().includes(needle))]
      .sort((left, right) => {
        if (sortKey === "state") {
          const order = left.stateLabel.localeCompare(right.stateLabel);
          return sortDirection === "ascending" ? order : -order;
        }
        const leftValue = left.values[measure][sortKey];
        const rightValue = right.values[measure][sortKey];
        if (leftValue === null && rightValue === null) {
          return left.stateLabel.localeCompare(right.stateLabel);
        }
        if (leftValue === null) return 1;
        if (rightValue === null) return -1;
        const leftNumber = parseThousandths(leftValue);
        const rightNumber = parseThousandths(rightValue);
        if (leftNumber === null || rightNumber === null) {
          return leftValue.localeCompare(rightValue);
        }
        const order = leftNumber < rightNumber ? -1 : leftNumber > rightNumber ? 1 : 0;
        return sortDirection === "ascending" ? order : -order;
      });
  }, [measure, query, rows, sortDirection, sortKey]);

  const navigate = (nextEdition: string, nextWindow: string) => {
    const params = new URLSearchParams({ edition: nextEdition, window: nextWindow });
    router.push(`/explorer?${params.toString()}`);
  };

  const toggleSort = (nextKey: SortKey) => {
    if (nextKey === sortKey) {
      setSortDirection(sortDirection === "ascending" ? "descending" : "ascending");
    } else {
      setSortKey(nextKey);
      setSortDirection(nextKey === "state" ? "ascending" : "descending");
    }
  };

  const totalValues = totals[measure];
  const totalProvisional = rows.some((row) => row.provisional);

  return (
    <section className="panel">
      <div className="table-controls">
        <label className="field">
          <span>Edition</span>
          <select
            value={edition}
            onChange={(event) => navigate(event.target.value, windowType)}
          >
            {editions.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Window</span>
          <select
            value={windowType}
            onChange={(event) => navigate(edition, event.target.value)}
          >
            <option value="month">Monthly</option>
            <option value="cumulative">Cumulative</option>
          </select>
        </label>
        <label className="field">
          <span>Measure</span>
          <select
            value={measure}
            onChange={(event) => {
              const value = event.target.value as Measure;
              setMeasure(value);
              if (value === "distribution" && category === "TIDE_OVER") {
                setCategory("all");
              }
              if (sortKey !== "state" && value === "distribution" && sortKey === "TIDE_OVER") {
                setSortKey("state");
              }
            }}
          >
            {(Object.keys(MEASURE_LABELS) as Measure[]).map((value) => (
              <option key={value} value={value}>{MEASURE_LABELS[value]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Category</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as Category | "all")}
          >
            <option value="all">All categories</option>
            {availableCategories.map((value) => (
              <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Search State / UT</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search 36 State/UT rows"
          />
        </label>
      </div>

      {measure === "distribution" && (
        <p className="inline-warning" role="note">
          The bulletin does not define this measure operationally, and it does not
          reconcile across editions. Values are shown only as printed; no
          distribution series or derived distribution metric is presented.
        </p>
      )}
      {totalProvisional && (
        <p className="inline-warning" role="note">
          One or more rows in this edition are provisional because a material
          arithmetic difference or a missing cell is recorded. Values are shown as
          printed, without adjustment.
        </p>
      )}

      <div className="table-wrap">
        <table>
          <caption>
            {edition} · {windowType === "month" ? "monthly" : "cumulative"} table,
            printed page {printedPage} / PDF page {pdfPage}; unit: {unit}. All 36
            State/UT rows plus the printed total are shown. Dash means not reported
            in source.
          </caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={sortKey === "state" ? sortDirection : "none"}>
                <button
                  className="sort-button"
                  type="button"
                  onClick={() => toggleSort("state")}
                  aria-label={`Sort State / UT ${sortKey === "state"
                    ? sortDirection === "ascending" ? "descending" : "ascending"
                    : "ascending"}`}
                >
                  State / UT
                  {sortKey === "state" && (
                    <span aria-hidden="true">{sortDirection === "ascending" ? " ↑" : " ↓"}</span>
                  )}
                </button>
              </th>
              <th scope="col">Source row</th>
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  aria-sort={sortKey === column ? sortDirection : "none"}
                >
                  <button
                    className="sort-button"
                    type="button"
                    onClick={() => toggleSort(column)}
                    aria-label={`Sort by ${CATEGORY_LABELS[column]} ${sortKey === column
                      ? sortDirection === "ascending" ? "descending" : "ascending"
                      : "descending"}`}
                  >
                    {CATEGORY_LABELS[column]}
                    {sortKey === column && (
                      <span aria-hidden="true">{sortDirection === "ascending" ? " ↑" : " ↓"}</span>
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => (
              <tr key={row.stateLabel}>
                <th scope="row">
                  {row.stateLabel}
                  {row.provisional && (
                    <span
                      className="status-chip status-chip-warning cell-flag"
                      title="A material arithmetic difference or a missing cell is recorded for this edition"
                    >
                      provisional
                    </span>
                  )}
                </th>
                <td className="numeric-cell">{row.sourceRowNumber}</td>
                {columns.map((column) => (
                  <QuantityCell key={column} value={row.values[measure][column]} />
                ))}
              </tr>
            ))}
            <tr className="total-row">
              <th scope="row">Total (as printed)</th>
              <td className="numeric-cell">—</td>
              {columns.map((column) => (
                <QuantityCell key={column} value={totalValues[column]} />
              ))}
            </tr>
            {filteredRows.length === 0 && (
              <tr>
                <td className="empty-cell" colSpan={columns.length + 2}>
                  No State/UT row matches that search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-footnote">
        Values are preserved as printed in the source unit; they are not
        converted, rounded, or adjusted. Provisional rows are flagged only where
        a material arithmetic difference or a missing cell is recorded in this
        edition. The printed total is the source&apos;s own total row, not a
        recomputation.
      </p>
    </section>
  );
}
