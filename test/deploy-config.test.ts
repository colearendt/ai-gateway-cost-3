import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const file = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const config = JSON.parse(file('wrangler.jsonc'));
const pkg = JSON.parse(file('package.json'));

it('points the Deploy to Cloudflare button at the public-source repository', () => {
  expect(file('README.md')).toContain('[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/colearendt/ai-gateway-cost)');
});

it('provides deploy-time Gateway and D1 fields without putting the token in plaintext vars', () => {
  expect(pkg.cloudflare.bindings).toEqual(expect.objectContaining({
    DB: expect.objectContaining({ description: expect.any(String) }),
    CF_ACCOUNT_ID: expect.objectContaining({ description: expect.any(String) }),
    CF_AI_GATEWAY_ID: expect.objectContaining({ description: expect.any(String) }),
    CF_API_TOKEN: expect.objectContaining({ description: expect.any(String) }),
  }));
  expect(config.vars).toEqual({ CF_ACCOUNT_ID: '', CF_AI_GATEWAY_ID: '' });
  const devVarKeys = file('.dev.vars.example').split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#'));
  expect(devVarKeys).toEqual(['CF_ACCOUNT_ID=', 'CF_AI_GATEWAY_ID=', 'CF_API_TOKEN=']);
  expect(config.observability.logs).toMatchObject({enabled: true, invocation_logs: false});
  expect(config.d1_databases[0]).toMatchObject({ binding: 'DB', database_name: 'ai-gateway-cost' });
  expect(config.d1_databases[0].database_id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  expect(pkg.scripts.deploy).toMatch(/wrangler d1 migrations apply DB --remote && wrangler deploy/);
});

it('asks for an AI Gateway Read token scoped to one account, created from a name-only account token link', () => {
  const description: string = pkg.cloudflare.bindings.CF_API_TOKEN.description;
  expect(description).toContain('AI Gateway Read');
  expect(description).not.toContain('Metadata Read');
  expect(description).toContain('scoped to the one account that owns the gateway');
  expect(description).toMatch(/\]\(https:\/\/dash\.cloudflare\.com\/\?to=\/:account\/api-tokens&name=[^)]+\)/);
});

it('ships without a public endpoint before Access is configured', () => {
  expect(config.workers_dev).toBe(false);
  expect(config.preview_urls).toBe(false);
  expect(config.routes ?? []).toEqual([]);
  expect(config.route).toBeUndefined();
});
