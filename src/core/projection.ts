import type { ProjectionMethod } from "./types";

export interface ProjectionInput {
  /** Daily costs of completed days, oldest first, dense (no gaps). */
  history: number[];
  /** Cost of completed days this month. */
  monthToDate: number;
  /** Number of completed days this month. */
  completedDays: number;
  /** Day of month of the first day to project, 1-based. */
  dayOfMonth: number;
  daysInMonth: number;
}

export type Confidence = "low" | "medium" | "high";

export interface MethodProjection {
  method: ProjectionMethod;
  dailyRate: number;
  projectedMonthTotal: number;
  confidence: Confidence;
  note: string;
}

export const METHOD_NOTES: Record<ProjectionMethod, string> = {
  linear: "Least-squares trend over the last 30 days",
  average7: "Average of the last 7 days",
  average30: "Average of the last 30 days",
  runRate: "This month's average per day so far",
};

const LOOKBACK_DAYS = 30;

export function confidenceFor(sampleDays: number): Confidence {
  if (sampleDays < 7) return "low";
  if (sampleDays < 21) return "medium";
  return "high";
}

/** Projects month-end cost for each requested method. */
export function projectMonth(input: ProjectionInput, methods: readonly ProjectionMethod[]): MethodProjection[] {
  return methods.map((method) => {
    const forecast = dailyForecast(method, input);
    const future = forecast.reduce((s, v) => s + v, 0);
    return {
      method,
      dailyRate: forecast.length ? future / forecast.length : 0,
      projectedMonthTotal: input.monthToDate + future,
      confidence: method === "runRate" ? confidenceFor(input.completedDays) : confidenceFor(input.history.length),
      note: METHOD_NOTES[method],
    };
  });
}

/** Predicted cost for each remaining day of the month. */
function dailyForecast(method: ProjectionMethod, input: ProjectionInput): number[] {
  const remaining = input.daysInMonth - input.dayOfMonth + 1;
  const recent = input.history.slice(-LOOKBACK_DAYS);
  const constant = (value: number) => Array<number>(Math.max(0, remaining)).fill(value);

  switch (method) {
    case "average7":
      return constant(mean(recent.slice(-7)));
    case "average30":
      return constant(mean(recent));
    case "runRate":
      return constant(input.completedDays > 0 ? input.monthToDate / input.completedDays : mean(recent.slice(-7)));
    case "linear": {
      if (recent.length < 2) return constant(mean(recent));
      const { slope, intercept } = linearFit(recent);
      const n = recent.length;
      return Array.from({ length: Math.max(0, remaining) }, (_, k) => Math.max(0, intercept + slope * (n + k)));
    }
  }
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;
}

/** Ordinary least squares over x = 0..n-1. */
function linearFit(values: number[]): { slope: number; intercept: number } {
  const xMean = (values.length - 1) / 2;
  const yMean = mean(values);
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - xMean) * (y - yMean);
    den += (x - xMean) ** 2;
  });
  const slope = den === 0 ? 0 : num / den;
  return { slope, intercept: yMean - slope * xMean };
}
