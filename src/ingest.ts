import { addDays, aggregateLogs } from './core/aggregate';
import type { GatewayLog } from './core/types';

export interface GatewayConfig { CF_ACCOUNT_ID: string; CF_AI_GATEWAY_ID: string; CF_API_TOKEN: string }
type Log = Omit<GatewayLog, 'cost'> & { cost: number | null };
type GatewayPage = { success: boolean; result: unknown[]; result_info?: { truncated?: boolean } };

const importMessages = {
  fetch: 'Could not reach the Gateway API.',
  decode: 'Could not read the Gateway API response.',
  snapshot: 'D1 could not save the daily snapshot.',
  timeout: 'Gateway request timed out.',
} as const;

export class ImportStageError extends Error {
  constructor(stage: keyof typeof importMessages) {
    super(importMessages[stage]);
  }
}

function gatewayError(stage: 'fetch' | 'decode', error: unknown, signal: AbortSignal) {
  return new ImportStageError(signal.aborted || (error instanceof Error && error.name === 'TimeoutError') ? 'timeout' : stage);
}

export function normalizeLog(value: unknown): Log {
  const row = value as Record<string, unknown>;
  if (!row || typeof row.id !== 'string' || !row.id || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at)) || typeof row.success !== 'boolean') throw new Error('Unexpected gateway log format');
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  return { id: row.id, createdAt: new Date(row.created_at).toISOString(), success: row.success,
    provider: typeof row.provider === 'string' && row.provider ? row.provider : 'Unknown provider',
    model: typeof row.model === 'string' && row.model ? row.model : 'Unknown model',
    cost: number(row.cost), tokensIn: number(row.tokens_in) ?? 0, tokensOut: number(row.tokens_out) ?? 0 };
}

export async function fetchDay(config: GatewayConfig, date: string, end: string, http: typeof fetch = fetch): Promise<Log[]> {
  const { CF_ACCOUNT_ID: account, CF_AI_GATEWAY_ID: gateway, CF_API_TOKEN: token } = config;
  if (!account || !gateway || !token) throw new Error('Gateway credentials are not configured');
  const url = new URL(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai-gateway/gateways/${encodeURIComponent(gateway)}/logs`);
  const start = `${date}T00:00:00.000Z`;
  url.search = new URLSearchParams({ per_page: '50', order_by: 'created_at', order_by_direction: 'desc' }).toString();
  for (const [i, [operator, value]] of [['gt', new Date(Date.parse(start) - 1).toISOString()], ['lt', end]].entries()) {
    url.searchParams.set(`filters[${i}][key]`, 'created_at');
    url.searchParams.set(`filters[${i}][operator]`, operator);
    url.searchParams.set(`filters[${i}][value][0]`, value);
  }
  const rows = new Map<string, Log>();
  for (let page = 1; page <= 100; page++) {
    url.searchParams.set('page', String(page));
    const signal = AbortSignal.timeout(8000);
    let response: Response;
    try {
      response = await http(url.toString(), { headers: { Authorization: `Bearer ${token}` }, signal, redirect: 'error' });
    } catch (error) {
      throw gatewayError('fetch', error, signal);
    }
    if (!response.ok) throw new Error(`Gateway API returned ${response.status}`);
    let data: GatewayPage | null;
    try {
      data = await response.json<GatewayPage | null>();
    } catch (error) {
      throw gatewayError('decode', error, signal);
    }
    if (!data?.success || !Array.isArray(data.result)) throw new Error('Gateway listing failed');
    if (data.result_info?.truncated) throw new Error('Gateway listing was truncated');
    const before = rows.size;
    for (const raw of data.result) {
      const log = normalizeLog(raw);
      if (log.createdAt < start || log.createdAt >= end) throw new Error('Gateway returned logs outside the requested interval');
      rows.set(log.id, log);
    }
    if (data.result.length < 50) return [...rows.values()];
    if (rows.size === before) throw new Error('Gateway pagination stalled');
  }
  throw new Error('Gateway day exceeded the import page limit');
}

export function packDay(logs: Log[]) {
  const unpriced = new Map<string, number>();
  const key = (p: string, m: string) => JSON.stringify([p, m]);
  for (const log of logs) if (log.cost === null) {
    const k = key(log.provider, log.model);
    unpriced.set(k, (unpriced.get(k) ?? 0) + 1);
  }
  return aggregateLogs(logs.map(r => ({ ...r, cost: r.cost ?? 0 }))).map(row => ({ ...row, unpriced: unpriced.get(key(row.provider, row.model)) ?? 0 }));
}

export async function syncDay(db: D1Database, config: GatewayConfig, date: string, now: string, trackIdle: boolean) {
  const next = `${addDays(date, 1)}T00:00:00.000Z`;
  const final = next <= now;
  const rows = packDay(await fetchDay(config, date, final ? next : now));
  const covered = trackIdle || rows.length > 0;
  const totals = JSON.stringify(rows);
  let result: D1Result;
  try {
    result = await db.prepare(`INSERT INTO day_snapshots (date, synced_at, final, covered, totals) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(date) DO UPDATE SET synced_at=excluded.synced_at, final=excluded.final,
      covered=excluded.covered, totals=excluded.totals
      WHERE day_snapshots.final=0 AND day_snapshots.synced_at < excluded.synced_at`)
      .bind(date, now, Number(final), Number(covered), totals).run();
  } catch {
    throw new ImportStageError('snapshot');
  }
  return { final, covered, changed: result.meta.changes > 0, requests: rows.reduce((sum, row) => sum + row.requests, 0), unpriced: rows.reduce((sum, row) => sum + row.unpriced, 0) };
}
