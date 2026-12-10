"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface TrendPoint {
  period: string;
  quantity: number;
}

export function EmptyTrend({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) {
    return (
      <div className="empty-state" role="status">
        <span className="empty-icon" aria-hidden="true">—</span>
        <h2>No comparable historical series</h2>
        <p>
          Only one bulletin edition has been inspected, and its reporting-year
          labels conflict. A trend will appear only after comparable periods
          are verified.
        </p>
      </div>
    );
  }

  return (
    <div className="chart-frame" aria-label="Comparable quantity trend chart">
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={points} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
          <CartesianGrid stroke="#e4e9e5" strokeDasharray="4 4" />
          <XAxis dataKey="period" />
          <YAxis />
          <Tooltip />
          <Line
            type="monotone"
            dataKey="quantity"
            stroke="#16705a"
            strokeWidth={3}
            dot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
      <p className="sr-only">
        Line chart of comparable source quantities by reporting period.
      </p>
    </div>
  );
}
