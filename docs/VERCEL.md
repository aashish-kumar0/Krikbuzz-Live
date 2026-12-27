# Deploy to Vercel

The repo includes a static web build, a [Node HTTP and WebSocket function](../api/krikbuzz.js) and a [simulator daemon](../Dockerfile.worker). The same public domain handles the UI, /api and /ws.

Read [Vercel WebSockets](https://vercel.com/docs/functions/websockets) and [Vercel Daemons](https://vercel.com/docs/daemons) before deployment. WebSockets use Fluid compute and reconnect at function duration limits. Daemons are a public beta. They start on production deployment and consume provisioned memory while idle. Review account availability, limits and costs. A static-only upload cannot run the match.

## 1. Prepare services

Use a dedicated, empty PostgreSQL database for this project. The initial build creates the tables and applies migrations. Use a private Redis instance that supports TCP, pub/sub, Lua and multiple concurrent connections. Choose services near the function and worker region. The worker defaults to iad1. Move both compute and storage together if you change regions. Keep preview environments isolated from production.

## 2. Import the repository

Import the main branch of the GitHub repository in Vercel. Keep the root at the repository root, framework preset **Other**, and enable Fluid compute. Use Node 22.x. Keep the build command and output settings from [vercel.json](../vercel.json). Set environment variables before the first build. Ensure the daemon can access the same production secrets as the function.

| Variable | Value |
| --- | --- |
| DATABASE_URL | PostgreSQL connection URL with TLS as required by your host. The migration user needs schema permissions. |
| REDIS_URL | Redis connection URL, usually rediss:// with credentials. An HTTP REST token alone will not work. |
| AI_KEY | Server-side provider credential. Required to demonstrate model-backed features. |
| AI_URL | Full OpenAI-compatible chat completions endpoint. Defaults to Groq. |
| AI_MODEL | Supported provider model ID. Defaults to llama-3.1-8b-instant. |
| VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT | Optional Web Push configuration. Generate once locally using the README instructions. Keep the same pair across deployments. |
| METRICS_TOKEN | Optional random secret for the metrics endpoint. |
| AI_INPUT_PER_MILLION, AI_OUTPUT_PER_MILLION | Optional provider token prices in USD. |

Leave ROLE and AUTO_MIGRATE unset in project settings. The worker image sets its own role. Do not expose credentials as browser environment variables. Do not point a preview at the live database. The build runs migrations and preview deployments do not start daemons.

## 3. Verify production before submitting

1. In the Vercel dashboard verify that one simulator daemon is running. Look for start errors and database connectivity failures.
2. Visit /api/health and /api/ready. Expect status ok, ready true, ai configured and push true if enabled. The configured flag indicates a credential was supplied. Run the provider smoke check separately to validate access.
3. Reload /api/matches after five seconds. The sequence must advance without anyone watching. Open two browsers to check delivery ordering and cross-client chat. Confirm the browser Network panel shows a successful WebSocket upgrade for /ws.
4. With production credentials set locally, run `node scripts/check-ai.js`. This consumes four small provider requests. Check the accepted count for every task. AI runs once per delivery, about 35,000 calls/day for one continuously running demo, plus questions, chat and summaries. Check model quotas and budget.
5. Run `node scripts/cluster.mjs https://your-production-domain` against your own deployment with no trailing slash. It creates a fan, sends predictions and chat, and connects 50 clients. Inspect the printed live delay. Public timestamps depend on synchronized clocks. Test from the region where judges will connect.
6. Enable wicket alerts over HTTPS, close the tab and test a wicket with the browser running. Check microphone permission and offline reload separately. Make the submission URL accessible to the judges.

## Recovery

If your account cannot run daemons, deploy the same worker image on an always-on container host with ROLE=worker, DATABASE_URL, REDIS_URL and AI settings, and remove the daemons stanza from Vercel. Run the migration before starting that worker. If WebSocket upgrades are unavailable on the target account, host the complete Compose stack behind a TLS reverse proxy supporting Upgrade and Connection headers.

Back up PostgreSQL before applying new migrations. Never use a production database as a throwaway load-test target. If a deployment stops, verify the database, broker and worker before restarting clients.
