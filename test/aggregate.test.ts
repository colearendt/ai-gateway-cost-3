import { describe, expect, it } from "vitest";
import { aggregateLogs, fillDays, totalsByDay } from "../src/core/aggregate";
import type { GatewayLog } from "../src/core/types";

const log = (over: Partial<GatewayLog>): GatewayLog => ({
  id: "x",
  createdAt: "2025-03-01T10:00:00Z",
  provider: "openai",
  model: "gpt-4o",
  cost: 0.5,
  tokensIn: 100,
  tokensOut: 20,
  success: true,
  ...over,
});

describe("aggregateLogs", () => {
  it("groups by UTC day, provider and model", () => {
    const rows = aggregateLogs([
      log({ id: "1", cost: 1 }),
      log({ id: "2", cost: 2, success: false }),
      log({ id: "3", createdAt: "2025-03-01T23:59:59Z", model: "claude", provider: "anthropic", cost: 4 }),
    ]);
    expect(rows).toHaveLength(2);
    const openai = rows.find((r) => r.provider === "openai")!;
    expect(openai.requests).toBe(2);
    expect(openai.errors).toBe(1);
    expect(openai.cost).toBeCloseTo(3);
    expect(openai.tokensIn).toBe(200);
  });

  it("places a log in the UTC day of its timestamp", () => {
    const rows = aggregateLogs([log({ createdAt: "2025-03-01T23:30:00-05:00" })]);
    expect(rows[0].date).toBe("2025-03-02");
  });

  it("rejects invalid timestamps", () => {
    expect(() => aggregateLogs([log({ createdAt: "nope" })])).toThrow(/Invalid timestamp/);
  });
});

describe("totalsByDay and fillDays", () => {
  it("sums providers into one total per day", () => {
    const totals = totalsByDay(
      aggregateLogs([log({ cost: 1 }), log({ id: "2", provider: "anthropic", cost: 2 })]),
    );
    expect(totals).toHaveLength(1);
    expect(totals[0].cost).toBeCloseTo(3);
  });

  it("fills missing days with zeros across a range", () => {
    const totals = totalsByDay(aggregateLogs([log({ createdAt: "2025-03-03T01:00:00Z" })]));
    const filled = fillDays(totals, "2025-03-01", "2025-03-04");
    expect(filled.map((d) => d.date)).toEqual(["2025-03-01", "2025-03-02", "2025-03-03", "2025-03-04"]);
    expect(filled.map((d) => d.requests)).toEqual([0, 0, 1, 0]);
  });
});
