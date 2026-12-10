"use client";

import { useMemo, useState } from "react";
import type { SourceTableRow } from "@/lib/types";

type MeasureView = "allocation" | "offtake" | "distribution";

function QuantityCell({ value }: { value: string | null }) {
  return <td className="numeric-cell">{value ?? "—"}</td>;
}

export function StateExplorer({ rows }: { rows: SourceTableRow[] }) {
  const [query, setQuery] = useState("");
  const [measure, setMeasure] = useState<MeasureView>("allocation");
  const [sortDirection, setSortDirection] = useState<"ascending" | "descending">("ascending");
  const filteredRows = useMemo(
    () => [...rows
      .filter((row) =>
        row.stateLabel.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      )]
      .sort((left, right) => {
        const order = left.stateLabel.localeCompare(right.stateLabel);
        return sortDirection === "ascending" ? order : -order;
      }),
    [query, rows, sortDirection],
  );
  const isDistribution = measure === "distribution";

  return (
    <section className="panel">
      <div className="table-controls">
        <label className="field">
          <span>Search State / UT</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search included State / UT rows"
          />
        </label>
        <label className="field">
          <span>Measure</span>
          <select
            value={measure}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "allocation" || value === "offtake" || value === "distribution") {
                setMeasure(value);
              }
            }}
          >
            <option value="allocation">Allocation</option>
            <option value="offtake">Offtake</option>
            <option value="distribution">Distribution (source label)</option>
          </select>
        </label>
      </div>

      {isDistribution && (
        <p className="inline-warning" role="note">
          The bulletin does not define this measure operationally. Values below
          are shown as printed; no distribution rate or interpretation is derived.
        </p>
      )}

      <div className="table-wrap">
        <table>
          <caption>
            May 2026 bulletin table, printed page 15 / PDF page 18; unit:
            thousand tons. {rows.length} of 36 State/UT rows are included.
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
              <th scope="col">Source row</th>
              <th scope="col">AAY</th>
              <th scope="col">PHH</th>
              {!isDistribution && <th scope="col">Tide over</th>}
              <th scope="col">Source total</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => {
              const values = row[measure];
              const tideOverValue = measure === "allocation"
                ? row.allocation.tideOver
                : measure === "offtake"
                  ? row.offtake.tideOver
                  : null;
              return (
                <tr key={row.sourceRowNumber}>
                  <th scope="row">{row.stateLabel}</th>
                  <td className="numeric-cell">{row.sourceRowNumber}</td>
                  <QuantityCell value={values.aay} />
                  <QuantityCell value={values.phh} />
                  {!isDistribution && (
                    <QuantityCell value={tideOverValue} />
                  )}
                  <QuantityCell value={values.total} />
                </tr>
              );
            })}
            {filteredRows.length === 0 && (
              <tr>
                <td className="empty-cell" colSpan={isDistribution ? 5 : 6}>
                  No State/UT in this excerpt matches that search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-footnote">
        Source values are preserved as printed. Fiscal-year labels conflict
        within the bulletin; quantities are not converted or ranked.
      </p>
    </section>
  );
}
