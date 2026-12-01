import type { DailyTotal } from "./types";

export interface RollingPoint {
  date: string;
  cost: number;
  requests: number;
}

/** Trailing sums of cost and requests over `windowDays` ending on each day (inclusive). */
export function rollingSums(series: DailyTotal[], windowDays: number): RollingPoint[] {
  return series.map((day, i) => {
    const window = series.slice(Math.max(0, i - windowDays + 1), i + 1);
    return {
      date: day.date,
      cost: window.reduce((s, d) => s + d.cost, 0),
      requests: window.reduce((s, d) => s + d.requests, 0),
    };
  });
}
