import { describe, expect, it } from "vitest";
import { confidenceFor, projectMonth } from "../src/core/projection";

const base = { history: [10, 10, 10, 10, 10, 10, 10], monthToDate: 70, completedDays: 7, dayOfMonth: 8, daysInMonth: 10 };

describe("projectMonth", () => {
  it("projects a flat history forward at the same rate", () => {
    const [avg7] = projectMonth(base, ["average7"]);
    expect(avg7.dailyRate).toBeCloseTo(10);
    expect(avg7.projectedMonthTotal).toBeCloseTo(100);
  });

  it("follows an upward trend with linear projection", () => {
    const history = [1, 2, 3, 4, 5, 6, 7];
    const [linear] = projectMonth({ ...base, history, monthToDate: 28 }, ["linear"]);
    expect(linear.dailyRate).toBeGreaterThan(7);
  });

  it("never projects negative daily cost from a falling trend", () => {
    const history = [10, 8, 6, 4, 2, 1, 0];
    const [linear] = projectMonth({ ...base, history, monthToDate: 31 }, ["linear"]);
    expect(linear.dailyRate).toBeGreaterThanOrEqual(0);
  });

  it("run rate uses the month average so far", () => {
    const [rr] = projectMonth({ ...base, monthToDate: 140, completedDays: 14, history: base.history }, ["runRate"]);
    expect(rr.dailyRate).toBeCloseTo(10);
  });

  it("returns only the requested methods", () => {
    expect(projectMonth(base, ["average30", "runRate"]).map((p) => p.method)).toEqual(["average30", "runRate"]);
  });

  it("reports confidence from the amount of history", () => {
    expect(confidenceFor(3)).toBe("low");
    expect(confidenceFor(10)).toBe("medium");
    expect(confidenceFor(30)).toBe("high");
  });

  it("handles the last day of the month", () => {
    const [avg] = projectMonth({ ...base, dayOfMonth: 10 }, ["average7"]);
    expect(avg.projectedMonthTotal).toBeCloseTo(70 + 10);
  });
});
