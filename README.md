# Krikbuzz Live

A phone-first match centre for a simulated India–Australia T20. Watch deliveries every 8 seconds (12 after wickets or overs, 20 between innings), call the next over, and ask questions about the current innings. Scores, chat and predictions survive a server restart.

[Mobile preview](docs/mobile.png) · [Vercel deployment](docs/VERCEL.md) · [OpenAPI contract](docs/openapi.json) · [Architecture and walkthrough](docs/ARCHITECTURE.md)

![The live match, over tracker, commentary and predictions](docs/desktop.png)

## Run locally

Use Node 22.18+ and npm. The API and simulator run together by default. A fresh database starts with 52 simulated deliveries.

```sh
npm ci
npm start
```

Visit [localhost:3000](http://localhost:3000). Sign up to chat and predict. Use one server per local database. For development with nodemon, build the client with `npm run build` after UI changes, then run `npx nodemon server.js` instead of starting a second server. Local SQLite migrations run on startup. Back up existing data before upgrades. The first migration preserves the original project’s data and keeps the legacy tables as an archive.

Copy `.env.example` to `.env` for local configuration. Keep credentials outside source control. To promote a registered account you control, run `node admin.js your@email.example` against the same database. No public route grants roles.

## Demonstrate it

1. Open the site in two browsers. Place one prediction and send a message. The second client receives chat immediately. Predictions close on the first delivery, including extras.
2. Take one browser offline. Reload after the service worker installs to see the saved scorecard. Reconnect and compare both screens. Only live wickets trigger page alerts.
3. Ask “Who is the top scorer?”, “What was the most expensive over?” and “Who won last year's tournament?” The last question should be refused.
4. For provider-backed features set `AI_KEY`, `AI_MODEL` and an OpenAI-compatible `AI_URL`. Run `node scripts/check-ai.js` for four real requests. An unset key uses deterministic commentary, local question matching, basic moderation and computed highlights. If a configured moderator fails, sending chat returns 503 until it recovers.
5. Voice input depends on browser speech recognition. Use HTTPS or localhost for voice, offline access and notifications. For background Web Push, generate VAPID credentials using `node scripts/vapid.js your@email.example`, restart, sign in and select the bell. Without those credentials the bell offers foreground notifications only.

## Run the distributed stack

Install Docker Compose, supply a long URL-safe `POSTGRES_PASSWORD` in `.env` and run:

```sh
docker compose up -d --build --wait
npm run cluster
docker compose down
```

Two gateways listen on loopback ports 3101 and 3102. The worker owns the simulation clock. PostgreSQL stores match history and accounts in a Docker volume. Redis handles live events and shared throttling. A single deployment must share the same database, Redis instance, model and VAPID settings. Compose uses HTTP on localhost for testing. Use HTTPS and secure cookies for public deployments.

## Verification

| Command | Coverage |
| --- | --- |
| `npm run check` | ESLint, strict TypeScript transport checks, browser build and automated tests |
| `npm run preview` | Playwright mobile signup, prediction, rank, chat, Q&A, offline reload and reconnect |
| `npm run cluster` | 50 clients across two gateways, concurrent prediction submissions, cross-gateway replay and rate limiting |
| `node scripts/cluster.mjs https://your-deployment.example` | Public smoke test on your own deployment. Creates a test fan and messages |
| `node scripts/check-ai.js` | Live model validation and token counters, requires a key |

Preview uses Edge on Windows. On Linux or macOS install Chromium with `npx playwright install chromium`. Unit and contract tests use isolated databases. The distributed smoke test writes to the running test stack. Keep test services separate from production.

## API essentials

Send JSON to `/api/auth/signup` or `/api/auth/login`. The returned token works as `Authorization: Bearer <token>`. The browser uses an HttpOnly same-site cookie. `GET /api/matches` returns the server's next open prediction coordinates. Use match ID `demo`.

Connect to `/ws?matchId=demo&since=0` over WS or WSS. Only messages with `type: "ball"` advance the cursor. Sync, chat, board, summary and commentary frames carry separate updates. HTTP replay uses `GET /api/matches/demo/balls?since=10` with an exclusive cursor. The full HTTP schema is in [OpenAPI](docs/openapi.json).

**Operational limits.** Local tests measure loopback latency. Public network timing, actual LLM behavior and push delivery depend on the deployed services. The rules model a simplified T20 with simulated players and lineups. The app does not ingest official scores.
