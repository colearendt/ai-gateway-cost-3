import { expect, it, vi } from 'vitest';
import { fetchDay, normalizeLog } from '../src/ingest';

const raw = { id: '1', created_at: '2026-06-10T00:00:00.000Z', provider: 'p', model: 'm', success: true, tokens_in: 2, tokens_out: 3 };
const config = { CF_ACCOUNT_ID: 'a', CF_AI_GATEWAY_ID: 'g', CF_API_TOKEN: 'fake' };
const end = '2026-06-11T00:00:00.000Z';

it('distinguishes missing cost from reported zero', () => {
  expect(normalizeLog(raw).cost).toBeNull();
  expect(normalizeLog({...raw, cost: 0}).cost).toBe(0);
});

it('requests only one UTC interval, paginates and deduplicates', async () => {
  const page = (result: unknown[]) => Response.json({ success: true, result });
  const http = vi.fn<typeof fetch>().mockResolvedValueOnce(page(Array.from({length: 50}, (_, i) => ({...raw, id: String(i)})))).mockResolvedValueOnce(page([raw, {...raw, id:'50', cost: 1}]));
  const rows = await fetchDay(config, '2026-06-10', end, http);
  expect(rows).toHaveLength(51);
  const url = new URL(String(http.mock.calls[0][0]));
  expect(url.searchParams.get('filters[0][value][0]')).toBe('2026-06-09T23:59:59.999Z');
  expect(url.searchParams.get('filters[1][value][0]')).toBe(end);
  expect(new URL(String(http.mock.calls[1][0])).searchParams.get('page')).toBe('2');
});

it('rejects a failed or truncated listing rather than publishing partial totals', async () => {
  await expect(fetchDay(config, '2026-06-10', end, async () => new Response(null, {status: 429}))).rejects.toThrow('429');
  await expect(fetchDay(config, '2026-06-10', end, async () => Response.json({success:true, result:[], result_info:{truncated:true}}))).rejects.toThrow('truncated');
});
