"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { LocalReviewDataset } from "@/lib/local-review-data";

type ReportedAnnualSummary = LocalReviewDataset["reportedAnnualSummary"];

export function ReportedHistoryChart({
  summary,
}: {
  summary: ReportedAnnualSummary;
}) {
  const chartRows = summary.rows.map((row) => ({
    period: row.periodLabel,
    allocationRice: Number(row.allocationRice),
    allocationWheat: Number(row.allocationWheat),
    allocation: Number(row.allocationGrandTotal),
    offtakeRice: Number(row.offtakeRice),
    offtakeWheat: Number(row.offtakeWheat),
    offtake: Number(row.offtakeGrandTotal),
  }));

  return (
    <>
      <div
        className="chart-frame"
        role="img"
        aria-label="Source-reported allocation and offtake grand totals by printed year, in lakh tons; periods are not verified as comparable."
      >
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={chartRows} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="#e4e9e5" strokeDasharray="4 4" />
            <XAxis dataKey="period" />
            <YAxis
              label={{ value: "Lakh tons", angle: -90, position: "insideLeft" }}
            />
            <Tooltip
              formatter={(value, name) => [
                typeof value === "number" ? `${value.toFixed(2)} lakh tons` : String(value),
                String(name ?? ""),
              ]}
            />
            <Legend />
            <Bar dataKey="allocation" name="Allocation" fill="#176f59" />
            <Bar dataKey="offtake" name="Offtake" fill="#d69a36" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">
        Grouped bar chart of the source-reported Grand Total values by printed year.
        No growth rate or other derived metric is calculated.
      </p>
      <h3>Rice and wheat totals</h3>
      <div
        className="chart-frame"
        role="img"
        aria-label="Source-reported rice and wheat totals for allocation and offtake by printed year; periods are not verified as comparable."
      >
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={chartRows} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="#e4e9e5" strokeDasharray="4 4" />
            <XAxis dataKey="period" />
            <YAxis
              label={{ value: "Lakh tons", angle: -90, position: "insideLeft" }}
            />
            <Tooltip
              formatter={(value, name) => [
                typeof value === "number" ? `${value.toFixed(2)} lakh tons` : String(value),
                String(name ?? ""),
              ]}
            />
            <Legend />
            <Bar dataKey="allocationRice" name="Allocation · rice" fill="#176f59" />
            <Bar dataKey="allocationWheat" name="Allocation · wheat" fill="#70a895" />
            <Bar dataKey="offtakeRice" name="Offtake · rice" fill="#bd781d" />
            <Bar dataKey="offtakeWheat" name="Offtake · wheat" fill="#e1b66f" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">
        Grouped bar chart of source-reported rice and wheat totals by printed year.
      </p>
      <div className="table-wrap">
        <table>
          <caption>
            Source-reported all-scheme Rice, Wheat, and Grand Total fields from
            printed page {summary.printedPage} / PDF page {summary.pdfPage};
            unit: {summary.unit}.
          </caption>
          <thead>
            <tr>
              <th scope="col">Printed year</th>
              <th scope="col">Allocation rice</th>
              <th scope="col">Allocation wheat</th>
              <th scope="col">Allocation Grand Total</th>
              <th scope="col">Allocation marker</th>
              <th scope="col">Offtake rice</th>
              <th scope="col">Offtake wheat</th>
              <th scope="col">Offtake Grand Total</th>
              <th scope="col">Offtake marker</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((row) => (
              <tr key={row.periodLabel}>
                <th scope="row">{row.periodLabel}</th>
                <td className="numeric-cell">{row.allocationRice}</td>
                <td className="numeric-cell">{row.allocationWheat}</td>
                <td className="numeric-cell">{row.allocationGrandTotal}</td>
                <td>{row.allocationMarker || "—"}</td>
                <td className="numeric-cell">{row.offtakeRice}</td>
                <td className="numeric-cell">{row.offtakeWheat}</td>
                <td className="numeric-cell">{row.offtakeGrandTotal}</td>
                <td>{row.offtakeMarker || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
