import { describe, expect, it } from "vitest";
import { rollingSums } from "../src/core/rolling";
import type { DailyTotal } from "../src/core/types";

const day = (date: string, cost: number, requests = 1): DailyTotal => ({
  date,
  cost,
  requests,
  errors: 0,
  tokensIn: 0,
  tokensOut: 0,
});

describe("rollingSums", () => {
  const series = [day("2025-03-01", 1), day("2025-03-02", 2), day("2025-03-03", 3), day("2025-03-04", 4)];

  it("sums a trailing window ending on each day", () => {
    expect(rollingSums(series, 2).map((p) => p.cost)).toEqual([1, 3, 5, 7]);
  });

  it("uses only the days available at the start", () => {
    expect(rollingSums(series, 7).map((p) => p.cost)).toEqual([1, 3, 6, 10]);
  });

  it("sums requests the same way", () => {
    expect(rollingSums(series, 3).map((p) => p.requests)).toEqual([1, 2, 3, 3]);
  });
});
