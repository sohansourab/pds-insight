"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Category, Measure } from "@/lib/types";
import type { SourceCell } from "@/lib/postgres-ui";
import { CROSS_EDITION_TOOLTIP, crossEditionFlagKey } from "@/lib/cross-edition";
import { offtakeAllocationRatio, parseThousandths } from "@/lib/ratio";

type MeasureValues = Record<Category, string | null>;
type SortDirection = "ascending" | "descending";

const CATEGORY_LABELS: Record<Category, string> = {
  AAY: "AAY",
  PHH: "PHH",
  TIDE_OVER: "Tide over",
  TOTAL: "Total",
};

export function CompareTable({
  editions,
  cells,
  flags,
  totals,
  measure,
  category,
}: {
  editions: string[];
  cells: SourceCell[];
  flags: string[];
  totals: Record<string, Record<Measure, MeasureValues>>;
  measure: Measure;
  category: Category;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sortDirection, setSortDirection] = useState<SortDirection>("ascending");
  const flagSet = useMemo(() => new Set(flags), [flags]);

  const rows = useMemo(() => {
    const states = new Set(cells.map((cell) => cell.stateLabel));
    const values = new Map<string, Record<string, string | null>>();
    for (const cell of cells) {
      if (cell.measure !== measure || cell.category !== category) continue;
      const row = values.get(cell.stateLabel) ?? {};
      row[cell.edition] = cell.value;
      values.set(cell.stateLabel, row);
    }
    return [...states]
      .map((stateLabel) => ({ stateLabel, values: values.get(stateLabel) ?? {} }))
      .filter((row) => row.stateLabel.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
      .sort((left, right) => {
        const order = left.stateLabel.localeCompare(right.stateLabel);
        return sortDirection === "ascending" ? order : -order;
      });
  }, [category, cells, measure, query, sortDirection]);

  const navigate = (nextMeasure: string, nextCategory: string) => {
    router.push(`/compare?measure=${nextMeasure}&category=${nextCategory}`);
  };

  return (
    <section className="panel">
      <div className="table-controls">
        <label className="field">
          <span>Measure</span>
          <select value={measure} onChange={(event) => navigate(event.target.value, category)}>
            <option value="allocation">Allocation</option>
            <option value="offtake">Offtake</option>
          </select>
        </label>
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(event) => navigate(measure, event.target.value)}>
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((value) => (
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

      <p className="inline-warning" role="note">
        <strong>Cross-edition badge:</strong> a badge marks a material case where
        {" "}{CROSS_EDITION_TOOLTIP}. It is status-neutral and does not change any
        stored value. Cells without a badge have no such recorded material case.
      </p>

      <div className="table-wrap">
        <table>
          <caption>
            Monthly {measure === "allocation" ? "allocation" : "offtake"} for{" "}
            {CATEGORY_LABELS[category].toLocaleLowerCase()}, as published in each
            edition; unit: thousand tons. Columns are editions, not a single time
            series. Dashes mean not reported in source.
          </caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={sortDirection}>
                <button
                  className="sort-button"
                  type="button"
                  onClick={() => setSortDirection(
                    sortDirection === "ascending" ? "descending" : "ascending",
                  )}
                  aria-label={`Sort State / UT ${sortDirection === "ascending" ? "descending" : "ascending"}`}
                >
                  State / UT
                  <span aria-hidden="true">{sortDirection === "ascending" ? " ↑" : " ↓"}</span>
                </button>
              </th>
              {editions.map((edition) => (
                <th key={edition} scope="col">{edition}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.stateLabel}>
                <th scope="row">{row.stateLabel}</th>
                {editions.map((edition) => {
                  const value = row.values[edition] ?? null;
                  const flagged = flagSet.has(
                    crossEditionFlagKey(edition, measure, category, row.stateLabel),
                  );
                  return (
                    <td className="numeric-cell" key={edition}>
                      {value === null
                        ? <span title="not reported in source" aria-label="not reported in source">—</span>
                        : value}
                      {flagged && (
                        <span
                          className="status-chip status-chip-warning cell-flag"
                          title={CROSS_EDITION_TOOLTIP}
                        >
                          badge
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="total-row">
              <th scope="row">Total (as printed)</th>
              {editions.map((edition) => {
                const value = totals[edition]?.[measure]?.[category] ?? null;
                const flagged = flagSet.has(
                  crossEditionFlagKey(edition, measure, category, "Total"),
                );
                return (
                  <td className="numeric-cell" key={edition}>
                    {value === null
                      ? <span title="not reported in source" aria-label="not reported in source">—</span>
                      : value}
                    {flagged && (
                      <span
                        className="status-chip status-chip-warning cell-flag"
                        title={CROSS_EDITION_TOOLTIP}
                      >
                        badge
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
            {rows.length === 0 && (
              <tr>
                <td className="empty-cell" colSpan={editions.length + 1}>
                  No State/UT row matches that search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-footnote">
        Each column is an independent bulletin edition shown as printed. A
        difference between columns is not a comparable time series.
      </p>
    </section>
  );
}

export function RatioTable({
  edition,
  editions,
  category,
  cells,
  measure,
}: {
  edition: string;
  editions: string[];
  category: Category;
  cells: SourceCell[];
  measure: Measure;
}) {
  const [query, setQuery] = useState("");
  const [sortDirection, setSortDirection] = useState<SortDirection>("ascending");
  const allocation = new Map<string, string | null>();
  const offtake = new Map<string, string | null>();
  for (const cell of cells) {
    if (cell.measure === "allocation") allocation.set(cell.stateLabel, cell.value);
    if (cell.measure === "offtake") offtake.set(cell.stateLabel, cell.value);
  }
  const states = [...new Set([...allocation.keys(), ...offtake.keys()])];
  const rows = states
    .map((stateLabel) => {
      const allocationValue = allocation.get(stateLabel) ?? null;
      const offtakeValue = offtake.get(stateLabel) ?? null;
      const allocationNumber = allocationValue === null
        ? null
        : parseThousandths(allocationValue);
      const ratio = offtakeAllocationRatio(offtakeValue, allocationValue);
      return {
        stateLabel,
        allocationValue,
        offtakeValue,
        ratio,
        notApplicable: allocationValue !== null && allocationNumber === 0n,
      };
    })
    .filter((row) => row.stateLabel.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((left, right) => {
      const order = left.stateLabel.localeCompare(right.stateLabel);
      return sortDirection === "ascending" ? order : -order;
    });
  const totalAllocation = allocation.get("Total") ?? null;
  const totalOfftake = offtake.get("Total") ?? null;
  const totalRatio = offtakeAllocationRatio(totalOfftake, totalAllocation);
  const totalNotApplicable = totalAllocation !== null
    && parseThousandths(totalAllocation) === 0n;

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Ratio with caveat</p>
          <h2>Offtake-to-allocation ratio · {edition}</h2>
        </div>
        <form method="get" action="/compare" className="table-controls">
          <input type="hidden" name="measure" value={measure} />
          <input type="hidden" name="category" value={category} />
          <label className="field">
            <span>Edition</span>
            <select name="ratioEdition" defaultValue={edition}>
              {editions.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Category</span>
            <select name="ratioCategory" defaultValue={category}>
              {(Object.keys(CATEGORY_LABELS) as Category[]).map((value) => (
                <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>
              ))}
            </select>
          </label>
          <button className="button button-dark" type="submit">Update ratio</button>
        </form>
      </div>
      <p className="inline-warning" role="note">
        Descriptive only: 100 × reported offtake ÷ reported allocation for the
        same geography, edition, measure category, and monthly window. It does
        not measure utilization, entitlement fulfillment, or any comparison
        beyond these two reported quantities. A zero allocation returns not
        applicable; a ratio above 100% requires checking carryover and period
        alignment, not an assumption about how the two values arose.
      </p>
      <div className="table-controls">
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
      <div className="table-wrap">
        <table>
          <caption>
            Monthly {CATEGORY_LABELS[category].toLocaleLowerCase()} for {edition};
            quantities in thousand tons. The ratio is computed only from the two
            printed quantities and is shown to one decimal place.
          </caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={sortDirection}>
                <button
                  className="sort-button"
                  type="button"
                  onClick={() => setSortDirection(
                    sortDirection === "ascending" ? "descending" : "ascending",
                  )}
                >
                  State / UT
                  <span aria-hidden="true">{sortDirection === "ascending" ? " ↑" : " ↓"}</span>
                </button>
              </th>
              <th scope="col">Allocation</th>
              <th scope="col">Offtake</th>
              <th scope="col">Offtake / allocation</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.stateLabel}>
                <th scope="row">{row.stateLabel}</th>
                <td className="numeric-cell">
                  {row.allocationValue === null
                    ? <span title="not reported in source">—</span>
                    : row.allocationValue}
                </td>
                <td className="numeric-cell">
                  {row.offtakeValue === null
                    ? <span title="not reported in source">—</span>
                    : row.offtakeValue}
                </td>
                <td className="numeric-cell">
                  {row.notApplicable
                    ? "not applicable"
                    : row.ratio === null
                      ? <span title="not reported in source">—</span>
                      : row.ratio}
                </td>
              </tr>
            ))}
            <tr className="total-row">
              <th scope="row">Total (as printed)</th>
              <td className="numeric-cell">
                {allocation.get("Total") ?? <span title="not reported in source">—</span>}
              </td>
              <td className="numeric-cell">
                {offtake.get("Total") ?? <span title="not reported in source">—</span>}
              </td>
              <td className="numeric-cell">
                {totalNotApplicable
                  ? "not applicable"
                  : totalRatio === null
                    ? <span title="not reported in source">—</span>
                    : totalRatio}
              </td>
            </tr>
            {rows.length === 0 && (
              <tr>
                <td className="empty-cell" colSpan={4}>No State/UT row matches that search.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
