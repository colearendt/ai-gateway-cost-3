# AI Gateway Cost

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/colearendt/ai-gateway-cost)

See [deployment and Access setup](#deploy-to-cloudflare) before opening the dashboard to your team.

An internal dashboard for reported AI Gateway spend. It stores daily provider/model aggregates in D1 independently of Gateway log retention; no raw logs, prompts, or responses are stored. Cloudflare Access is the login boundary. Everyone allowed by the Access policy can edit shared settings and notes.

## What to expect on the first visit

- **Day one:** Set the monthly target and funds pool or add notes before importing. Click **Import recent logs** for today's reported cost and the newest available history. Today is in progress; no data is shown as a dash, not $0. Requests without prices are counted separately.
- **Week one:** The rolling 7-day window reports how many days are covered. Simple forecasts can appear after one completed, priced or verified idle day; linear trend waits for seven consecutive days. Early estimates are labeled with their sample size.
- **Month one:** The rolling 30-day window fills as days are imported. Month-to-date spend is separate from the rolling window. Forecasts disclose if they estimated any earlier unobserved days. The pool is a dated manual balance, not a live ledger.

The importer checks up to 30 earlier UTC days in batches. The manual action imports today and up to three earlier days per click; the daily 03:00 UTC job imports today and up to seven earlier days. An empty day from before tracking began is not assumed to be a zero-use day. Once collected, snapshots are kept for 400 days by default. Actual spend is based on the `cost` field in the Gateway logs, not an invoice. Import requires Gateway logging to be enabled. A day that exceeds the 100-page import limit or fails upstream is not published as a complete snapshot. Start with a lower-volume gateway for the first live trial.

### Spend chart and live import diagnostics

The dashboard opens on reported daily spend. Switch to rolling 7-day or 30-day totals for completed UTC days. Striped bars mark partial coverage or today so far. A dash means no priced amount; the dot marks a reported zero. Hover, focus, or tap a date to read its coverage, or expand **View underlying data**.

Click **Import recent logs** to open **Live import diagnostics**. The panel shows missing configuration or the latest manual or scheduled run, with progress and safe errors for each UTC day. It updates while open and does not stream Gateway requests. It never displays raw Gateway logs, prompts, responses, or credentials. Spend itself still comes from manual and scheduled imports. Worker console logging is enabled for troubleshooting; automatic invocation logs are off.

## Local checks

Use Node.js 22.19 or newer.

```sh
npm install
npm test
npx tsc --noEmit
npm run build
npx wrangler d1 migrations apply ai-gateway-cost --local
npm run dev
```

## Deploy to Cloudflare

Click the button above once the source repository is public. Choose the Cloudflare account for the Worker and its database. The template declares these inputs for Cloudflare's setup screen:

| Input | What to enter |
| --- | --- |
| `DB` | Use a dedicated D1 database. The default deploy command applies the schema migrations before deploying the Worker. If setup leaves the placeholder database ID in place, use the manual deployment steps below. |
| `CF_ACCOUNT_ID` | In the Cloudflare dashboard, select the account that owns the Gateway and copy the **Account ID** from Account Home. This is not a zone ID. |
| `CF_AI_GATEWAY_ID` | The ID of an existing AI Gateway with logging enabled. |
| `CF_API_TOKEN` (secret) | A Cloudflare API token with the **AI Gateway Read** permission, scoped to the one account that owns the gateway. The setup screen links to the token page with a name filled in; choose that permission there. Enter it only in a secret field, never in Git or a plaintext variable. |

If the setup screen doesn't offer a credential field, add it under **Workers & Pages → your Worker → Settings → Variables and Secrets**. Use **Text** for the two IDs and **Secret** for the token. If you set the IDs in the dashboard, also set the same non-secret values in the generated repository's Wrangler config for future deploys.

### Protect and attach a hostname

The Deploy to Cloudflare setup does not configure an Access policy or custom hostname. The template ships with `workers.dev` and preview URLs disabled and no custom route. Leave them disabled; the app does not have its own login.

1. Before attaching a hostname, enable [Worker-level Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#protect-one-worker) under **Workers & Pages → your Worker → Access**, select **All traffic**, and choose who can sign in. Alternatively, create a [self-hosted Access application](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#protect-a-specific-hostname-custom-domain-or-path) covering the entire intended hostname, not just a single path.
2. In **Settings → Domains & Routes → Add → Custom Domain**, attach the protected hostname from an active Cloudflare zone. Do not add any unprotected routes or path-level bypass policies.
3. In a signed-out browser, confirm both `/` and `/api/dashboard` require sign-in or are blocked. Then sign in and click **Import recent logs** to verify the Gateway connection.

### Deploy manually instead

Create a D1 database with `npx wrangler d1 create ai-gateway-cost`, replace the placeholder ID in `wrangler.jsonc`, and set the two Gateway IDs in `vars`. Run `npm run deploy`, then set the token as a Worker secret with `npx wrangler secret put CF_API_TOKEN` or in the dashboard. Follow the Access steps above before attaching a hostname. For local development, you can put all three Gateway values in a gitignored `.dev.vars` file.
