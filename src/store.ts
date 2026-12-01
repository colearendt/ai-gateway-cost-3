import { startImport, saveImport } from './import-status';
import { addDays } from './core/aggregate';
import { summarize } from './core/dashboard';
import { DEFAULT_SETTINGS, PROJECTION_METHODS, type Settings, type Annotation } from './core/types';
import { ImportStageError, syncDay, type GatewayConfig, type packDay } from './ingest';

export async function settings(db: D1Database): Promise<Settings> {
  const value = await db.prepare("SELECT value FROM settings WHERE key='dashboard'").first<string>('value');
  return { ...DEFAULT_SETTINGS, ...(value ? JSON.parse(value) : {}) };
}

export function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function validateSettings(input: Record<string, unknown>, previous: Settings): Settings | null {
  const { monthlyTarget, poolAmount, poolAsOf, projectionMethods } = input;
  const money = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e12;
  if (!money(monthlyTarget) || !money(poolAmount) || !(poolAsOf === null || validDate(poolAsOf)) || (poolAmount > 0 && !poolAsOf) || !Array.isArray(projectionMethods) || projectionMethods.length > 4 || !projectionMethods.every(m => PROJECTION_METHODS.includes(m))) return null;
  return { ...previous, monthlyTarget, poolAmount, poolAsOf, projectionMethods: [...new Set(projectionMethods)] };
}

export async function dashboard(db: D1Database, now: string) {
  const today = now.slice(0, 10);
  const [prefs, snapshots, notes] = await Promise.all([
    settings(db),
    db.prepare('SELECT date, synced_at, final, covered, totals FROM day_snapshots WHERE date BETWEEN ? AND ? ORDER BY date').bind(addDays(today, -59), today).all<{ date: string; synced_at: string; final: number; covered: number; totals: string }>(),
    db.prepare('SELECT id, subject, date, note, tags, follow_up AS followUp, done, created_at AS createdAt, updated_at AS updatedAt FROM annotations ORDER BY (follow_up=1 AND done=0) DESC, created_at DESC LIMIT 100').all<Omit<Annotation, 'tags' | 'followUp' | 'done'> & {tags: string; followUp: number; done: number}>(),
  ]);
  const rows = snapshots.results.filter(r => r.covered && (r.final || r.date === today)).map(r => (JSON.parse(r.totals) as ReturnType<typeof packDay>).reduce((day, model) => ({ ...day, cost: day.cost + model.cost, requests: day.requests + model.requests, unpriced: day.unpriced + model.unpriced }), { date: r.date, cost: 0, requests: 0, unpriced: 0 }));
  const through = snapshots.results.reduce<string | null>((latest, r) => !latest || r.synced_at > latest ? r.synced_at : latest, null);
  return { ...summarize(rows, today, through, prefs.projectionMethods), settings: prefs, todayDate: today,
    annotations: notes.results.map(n => ({ ...n, tags: JSON.parse(n.tags) as string[], followUp: !!n.followUp, done: !!n.done })) };
}

export async function refresh(db: D1Database, config: GatewayConfig, now: string, background: boolean) {
  const today = now.slice(0, 10);
  const oldest = addDays(today, -30);
  const known = await db.prepare('SELECT date, final FROM day_snapshots WHERE date BETWEEN ? AND ?').bind(oldest, today).all<{date: string; final: number}>();
  const tracked = new Map(known.results.map(r => [r.date, !!r.final]));
  const work = [today, ...Array.from({length: 30}, (_, i) => addDays(today, -i - 1)).filter(d => !tracked.get(d)).slice(0, background ? 7 : 3)];
  const run = await startImport(db, now, background, work);
  let failures = 0;
  try {
    for (const [i, date] of work.entries()) {
      run.days[i] = { date, status: 'running' };
      await saveImport(db, run);
      try {
        const {final, covered, changed, requests, unpriced} = await syncDay(db, config, date, now, date === today || tracked.has(date));
        run.days[i] = { date, status: !changed ? 'unchanged' : !covered ? 'uncovered' : final ? 'complete' : 'partial', requests, unpriced };
      } catch (error) {
        failures++;
        const detail = error instanceof Error ? error.message : '';
        const message = error instanceof ImportStageError || /^(Gateway API returned [1-5]\d\d|Gateway listing failed|Gateway listing was truncated|Gateway pagination stalled|Gateway day exceeded the import page limit|Unexpected gateway log format|Gateway returned logs outside the requested interval)$/.test(detail)
          ? detail : 'Could not import this day. Check Worker logs.';
        console.warn('Gateway sync failed', date, message);
        run.days[i] = { date, status: 'failed', message };
      }
      await saveImport(db, run);
    }
    if (background) {
      const prefs = await settings(db);
      await db.prepare('DELETE FROM day_snapshots WHERE date < ?').bind(addDays(today, -prefs.retentionDays)).run();
    }
    run.status = 'finished';
  } catch (error) {
    run.status = 'failed';
    await saveImport(db, run);
    throw error;
  }
  await saveImport(db, run);
  return { attempted: work.length, failures };
}
