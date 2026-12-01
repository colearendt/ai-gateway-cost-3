import { afterEach, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/worker';

const url = 'https://cost.example.com/api/';
const env = (DB = {} as D1Database): Env => ({DB, CF_ACCOUNT_ID: 'account', CF_AI_GATEWAY_ID: 'gateway', CF_API_TOKEN: 'token-secret'});
const request = (path: string, options?: RequestInit) => new Request(url + path, options);
const start = { method: 'POST', headers: { Origin: 'https://cost.example.com', 'Content-Type': 'application/json' }, body: '{}' };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('reports only the names of missing bindings without contacting Gateway or D1', async () => {
  const config = {...env(), CF_AI_GATEWAY_ID: ''};
  const response = await worker.fetch(request('import-status'), config);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ missing: ['CF_AI_GATEWAY_ID'], run: null });
  expect((await worker.fetch(request('refresh', start), config)).status).toBe(503);
});

it('shows a day in progress before Gateway replies, then safe per-day results', async () => {
  let state: string | undefined;
  let snapshotWrites = 0;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let unblock!: (r: Response) => void;
  let started!: () => void;
  const gatewayStarted = new Promise<void>(r => { started = r; });
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => {
    started(); return new Promise<Response>(r => { unblock = r; });
  }).mockRejectedValueOnce(new Error('private URL and token-secret'))
    .mockResolvedValueOnce(new Response('private upstream body'))
    .mockImplementation(async () => Response.json({success:true, result:[]})));
  const DB = { prepare(sql: string) {
    return { first: async () => state ?? null, bind(...args: string[]) {
      return { all: async () => ({results: []}), run: async () => {
        if (sql.includes('INSERT INTO import_status')) state = args.at(-1);
        if (sql.includes('UPDATE import_status SET')) state = args[0];
        if (sql.includes('INSERT INTO day_snapshots') && !snapshotWrites++) throw new Error('private D1 snapshot write rejected');
        return {meta: {changes: 1}};
      }};
    }};
  }} as unknown as D1Database;
  const config = env(DB);
  const importing = worker.fetch(request('refresh', start), config);
  await Promise.race([gatewayStarted, importing]);
  const read = async () => (await worker.fetch(request('import-status'), config)).json();
  expect(await read()).toMatchObject({missing: [], run: {source: 'manual', status: 'running', days: [{status: 'running'}, {status: 'queued'}, {status: 'queued'}, {status: 'queued'}]}});
  unblock(new Response('private upstream details', {status: 403}));
  expect(await (await importing).json()).toMatchObject({attempted: 4, failures: 4});
  const final = await read();
  expect(final).toMatchObject({run: {status: 'finished', days: [
    {status: 'failed', message: 'Gateway API returned 403'},
    {status: 'failed', message: 'Could not reach the Gateway API.'},
    {status: 'failed', message: 'Could not read the Gateway API response.'},
    {status: 'failed', message: 'D1 could not save the daily snapshot.'},
  ]}});
  expect(JSON.stringify([final, warn.mock.calls])).not.toMatch(/private|token-secret/);
  expect(warn).toHaveBeenCalledWith('Gateway sync failed', expect.any(String), 'Could not reach the Gateway API.');
});
