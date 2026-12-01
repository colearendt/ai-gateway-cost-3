import type { DailyAggregate, DailyTotal, GatewayLog } from "./types";

/** UTC calendar day (YYYY-MM-DD) of an ISO timestamp. */
export function dateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp: ${iso}`);
  return d.toISOString().slice(0, 10);
}

/** Adds whole days to a YYYY-MM-DD date, in UTC. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function emptyTotal(date: string): DailyTotal {
  return { date, requests: 0, errors: 0, cost: 0, tokensIn: 0, tokensOut: 0 };
}

/** Groups log entries into per-day, per-provider, per-model aggregates. */
export function aggregateLogs(logs: GatewayLog[]): DailyAggregate[] {
  const rows = new Map<string, DailyAggregate>();
  for (const log of logs) {
    const date = dateKey(log.createdAt);
    const key = `${date}\u0000${log.provider}\u0000${log.model}`;
    let row = rows.get(key);
    if (!row) {
      row = { date, provider: log.provider, model: log.model, requests: 0, errors: 0, cost: 0, tokensIn: 0, tokensOut: 0 };
      rows.set(key, row);
    }
    row.requests += 1;
    if (!log.success) row.errors += 1;
    row.cost += log.cost;
    row.tokensIn += log.tokensIn;
    row.tokensOut += log.tokensOut;
  }
  return [...rows.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model),
  );
}

/** Collapses provider/model rows into one total per day, oldest first. */
export function totalsByDay(rows: DailyAggregate[]): DailyTotal[] {
  const totals = new Map<string, DailyTotal>();
  for (const r of rows) {
    const t = totals.get(r.date) ?? emptyTotal(r.date);
    t.requests += r.requests;
    t.errors += r.errors;
    t.cost += r.cost;
    t.tokensIn += r.tokensIn;
    t.tokensOut += r.tokensOut;
    totals.set(r.date, t);
  }
  return [...totals.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** One entry per day from `from` to `to` inclusive, with zeros for days without data. */
export function fillDays(totals: DailyTotal[], from: string, to: string): DailyTotal[] {
  const byDate = new Map(totals.map((t) => [t.date, t]));
  const out: DailyTotal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(byDate.get(d) ?? emptyTotal(d));
  return out;
}
