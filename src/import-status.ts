import type { GatewayConfig } from './ingest';

export type ImportDay = { date: string } & (
  { status: 'queued' | 'running' } |
  { status: 'failed'; message: string } |
  { status: 'partial' | 'complete' | 'uncovered' | 'unchanged'; requests: number; unpriced: number }
);
export interface ImportRun {
  id: string;
  source: 'manual' | 'scheduled';
  startedAt: string;
  updatedAt: string;
  status: 'running' | 'finished' | 'failed';
  days: ImportDay[];
}
const gatewayKeys = ['CF_ACCOUNT_ID', 'CF_AI_GATEWAY_ID', 'CF_API_TOKEN'] as const;
export const missingGateway = (config: GatewayConfig) => gatewayKeys.filter(key => !config[key]?.trim());
export async function importStatus(db: D1Database, config: GatewayConfig) {
  const missing = missingGateway(config);
  const progress = missing.length ? null : await db.prepare('SELECT progress FROM import_status WHERE singleton=1').first<string>('progress');
  return { missing, run: progress ? JSON.parse(progress) as ImportRun : null };
}

export async function startImport(db: D1Database, startedAt: string, background: boolean, dates: string[]) {
  const run: ImportRun = { id: crypto.randomUUID(), source: background ? 'scheduled' : 'manual', startedAt, updatedAt: startedAt, status: 'running', days: dates.map(date => ({ date, status: 'queued' })) };
  await db.prepare(`INSERT INTO import_status (singleton, started_at, run_id, progress) VALUES (1, ?, ?, ?)
    ON CONFLICT(singleton) DO UPDATE SET started_at=excluded.started_at, run_id=excluded.run_id, progress=excluded.progress
    WHERE import_status.started_at <= excluded.started_at`).bind(run.startedAt, run.id, JSON.stringify(run)).run();
  return run;
}

export async function saveImport(db: D1Database, run: ImportRun) {
  run.updatedAt = new Date().toISOString();
  await db.prepare('UPDATE import_status SET progress=? WHERE singleton=1 AND run_id=?').bind(JSON.stringify(run), run.id).run();
}
