import { dashboard, refresh, settings, validDate, validateSettings } from './store';
import type { GatewayConfig } from './ingest';
import { importStatus, missingGateway } from './import-status';

export interface Env extends GatewayConfig { DB: D1Database }
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const bad = (error: string, status = 400) => json({ error }, status);

async function handle(request: Request, env: Env) {
  const url = new URL(request.url);
  const { pathname: path } = url;
  const now = new Date().toISOString();
  const db = env.DB;
  if (request.method === 'GET') {
    if (path === '/api/health') return json({ ok: true });
    if (path === '/api/import-status') return json(await importStatus(db, env));
    if (path === '/api/dashboard') return json(await dashboard(db, now));
    return bad('Not found', 404);
  }
  // Access authenticates the user; same-origin JSON protects state changes from cross-site requests.
  if (request.headers.get('Origin') !== url.origin || request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return bad('Expected a same-origin JSON request', 403);
  if (path === '/api/refresh' && request.method === 'POST') {
    if (missingGateway(env).length) return bad('Set the Gateway account, ID and read token before importing.', 503);
    const result = await refresh(db, env, now, false);
    return json(result);
  }
  // Limit request bodies without depending on a client-supplied Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return bad('Missing JSON body');
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 16384) { await reader.cancel(); return bad('Request is too large', 413); }
    text += decoder.decode(value, {stream: true});
  }
  let input: Record<string, unknown>;
  try { input = JSON.parse(text + decoder.decode()); }
  catch { return bad('Invalid JSON'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return bad('Expected a JSON object');
  if (path === '/api/settings' && request.method === 'PUT') {
    const value = validateSettings(input, await settings(db));
    if (!value) return bad('Check the amounts, pool date, and forecast options.');
    await db.prepare("INSERT INTO settings(key,value) VALUES ('dashboard',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(value)).run();
    return json(value);
  }
  if (path === '/api/annotations' && request.method === 'POST') {
    const { subject, date, note, tags, followUp } = input;
    if (typeof subject !== 'string' || !subject.trim() || subject.length > 120 || typeof note !== 'string' || !note.trim() || note.length > 2000 || !(date === null || validDate(date)) || !Array.isArray(tags) || tags.length > 8 || tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 32) || typeof followUp !== 'boolean') return bad('Check the subject, note, date, and tags (up to 8).');
    const id = crypto.randomUUID();
    await db.prepare('INSERT INTO annotations (id, subject, date, note, tags, follow_up, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(id, subject.trim(), date, note.trim(), JSON.stringify(tags), Number(followUp), now, now).run();
    return json({ id }, 201);
  }
  const match = path.match(/^\/api\/annotations\/([a-f0-9-]{36})$/);
  if (match && request.method === 'PATCH') {
    if (typeof input.done !== 'boolean') return bad('Expected a completion status');
    const result = await db.prepare('UPDATE annotations SET done=?, updated_at=? WHERE id=?').bind(Number(input.done), now, match[1]).run();
    return result.meta.changes ? json({ok: true}) : bad('Note not found', 404);
  }
  return bad('Not found', 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return await handle(request, env); }
    catch (error) { console.error('Dashboard request failed', error); return bad('Unable to load or save data. Check the Worker and D1 setup.', 500); }
  },
  async scheduled(_controller: ScheduledController, env: Env) {
    if (missingGateway(env).length) throw new Error('Gateway credentials are not configured');
    const result = await refresh(env.DB, env, new Date().toISOString(), true);
    if (result.failures) throw new Error(`${result.failures} Gateway imports failed`);
  },
} satisfies ExportedHandler<Env>;
