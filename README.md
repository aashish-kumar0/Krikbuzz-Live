# Krikbuzz Live

India v Australia at Wankhede. A simulated T20 match runs continuously, with a new delivery every 2.6 seconds. Follow the chase, call the next over, and check the scorecard even if your connection drops.

![Krikbuzz match centre](docs/desktop.png)

[Mobile preview](docs/mobile.png) · [Walkthrough](#walkthrough) · [HTTP and WebSocket contract](#contract)

## Run locally

Use Node.js 22.15+ with built-in SQLite. No external database or frontend build is required.

```sh
npm ci
npm start
```

Open [localhost:3000](http://localhost:3000). The first run seeds 52 deliveries. Later runs resume from the last committed delivery. The match ID is `demo`.

- Sign up to chat or make a prediction. Use a password of at least six characters. The server always assigns fan access.
- For admin access, create an account and run `node --experimental-sqlite admin.js your@email.example` against the same DB. Use an account you control. Admin simulation adds one immediate delivery.
- Click the bell to request wicket notifications while the site is open. The microphone uses browser speech recognition where available. Notifications, microphone and offline caching require HTTPS or localhost.
- Open Scorecard, disconnect and reload after the service worker installs. The latest innings remains available. Reconnect to replay missed balls.

## Enable the language model

Set `AI_KEY` as a **server-side secret**. The default is a Groq-compatible request. Set `AI_URL` to a full OpenAI-compatible chat completions endpoint and `AI_MODEL` to a supported model ID to switch providers. For local development copy `.env.example` to `.env`, fill in the key, then run `node --env-file=.env --experimental-sqlite server.js`. Keep the file private.

With a key, the server requests commentary from delivery fields, classifies questions, screens chat and selects three end-of-innings highlights. This sends question text and chat content to the configured provider. Budget about 23 commentary requests per minute plus interactive use. With no key, timeout or unusable response, local templates, intent matching and a basic abuse filter keep the demo running. This fallback cannot reliably recognize contextual abuse. The model is never on the delivery broadcast path.

## Deployment

Run one always-on Node web service with WebSocket upgrades, HTTPS and a persistent writable volume. Use `npm ci` and `npm start`, set `DB` to a file on the volume, and configure the AI environment variables above. The host can inject `PORT`. Health path is `/api/health`. For a known reverse proxy chain only, configure `TRUST_PROXY_HOPS` to match its length for IP rate limits. Sleeping hosts interrupt the simulator.

Alternatively build the included Dockerfile and persist /data.

```sh
docker build -t krikbuzz .
docker run -p 3000:3000 -v krikbuzz-data:/data -e AI_KEY krikbuzz
```

## Tests

```sh
npm test
node preview.mjs
```

The first command tests legal-ball accounting, bucket edges, signup/login, role rejection, predictions, chat moderation, throttling, grounded questions and replay. Fifty real WebSockets each replay three deliveries and receive the next three live. The test checks sequence continuity and the worst local delay against 1,000 ms. Loopback timing excludes internet latency.

The second command requires installed Microsoft Edge. It starts a disposable in-memory server, captures desktop and mobile screenshots, signs up a fan, predicts, checks the leaderboard, chats, asks about the top scorer and reloads offline. Both suites run without a provider key.

## Contract

JSON over HTTP. Protected routes use `Authorization: Bearer <token>`. Passwords use salted scrypt. Random session tokens are stored as SHA-256 digests server-side, expire after seven days and are revoked on logout.

| Method | Path | Input or result |
| --- | --- | --- |
| GET | /api/health | {"status":"ok"} |
| POST | /api/auth/signup | email, password, name → token, user |
| POST | /api/auth/login | email, password → token, user |
| POST | /api/auth/logout | Signed-in fan |
| GET | /api/matches | matches array with current state and next prediction coordinates |
| GET | /api/matches/demo | match and current innings balls |
| GET | /api/matches/demo/balls?since=10 | All balls with seq greater than 10, ascending |
| POST | /api/matches/demo/predictions | Signed-in fan, innings, over, bucket |
| GET | /api/matches/demo/predictions | Signed-in fan's last ten picks |
| GET | /api/matches/demo/leaderboard | Top 100 by cumulative points |
| GET / POST | /api/matches/demo/chat | Last 60 messages or authenticated text up to 280 characters |
| POST | /api/matches/demo/ask | question → answer |
| POST | /api/matches/demo/simulate | Admin only |

Connect to `/ws?matchId=demo&since=10` using ws or wss. A ball frame contains type, seq, innings, over, ball, legal, overs, runs, score, wickets, rate, commentary and player fields. Filter by type. Other frames include sync, commentary, chat, board and summary. Only ball events advance the cursor.

## Walkthrough

**How does a fan recover?** The client stores the current innings and cursor together. A socket starts outside live fan-out. The server reads committed rows in sequence order, 128 at a time, checking backpressure and yielding between pages. Once the cursor reaches the current head, the synchronous sync send and live registration occur in one event-loop turn. The client ignores duplicates and fetches a fresh snapshot on a gap. Server restarts retain the sequence in SQLite.

**How are picks locked?** Innings IDs increase across games. Overs are one-based and the API returns the exact open pair in match.next. The first delivery, even a wide, closes that over. A database primary key enforces one entry per user and over. The closing ball and points commit together. Buckets are 0-5, 6-10 and 11+. An exact match earns 10 points, a neighboring bucket earns 3, otherwise 0. Short final overs count and unplayed picks are void.

**Can AI invent stats?** The model can select a supported question intent. The server calculates each answer from a stored innings snapshot. Unknown intents return a refusal. Commentary has an immediate factual line, with an optional asynchronous vocabulary-checked update keyed by seq. Three highlights come from precomputed facts. Chat attempts are limited to five per user per rolling ten seconds, including blocked attempts. Abuse returns 422 and excess attempts return 429.

**What breaks at 100,000 fans?** A single process faces socket memory, outgoing bandwidth and event-loop pressure. Synchronous SQLite work, scoring many picks and reconnect bursts compete with broadcast. This version is single-instance. For scale, separate the sole match writer, persist events and a transactional outbox in Postgres, use Redis pub/sub for live gateway distribution and keep durable replay for gaps. Partition gateways by match and fan group, share rate limits, batch scoring, cache score snapshots and load-test reconnect storms. Monitor p99 event delay, pending socket bytes, database lag and model quotas.

## Project map

- `game.js` contains the simulator, scorecard aggregation and scoring rules.
- `server.js` owns persistence, sessions, HTTP routes and ordered WebSocket delivery.
- `ai.js` implements the model adapter, output constraints and offline fallbacks.
- `public/` contains the browser client, original stadium artwork, manifest and service worker. Inter, Barlow Condensed and Lucide are served from installed dependencies.
