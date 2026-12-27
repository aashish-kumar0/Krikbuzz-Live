# Architecture walkthrough

The API is a modular monolith. One process can run everything on a laptop. In production a worker advances the simulator and gateways own browser connections. Each match has a separate sequence and cursor. The web UI follows demo. Additional match IDs configured in MATCH_IDS use the same simulated team rosters.

```mermaid
flowchart LR
  Client[Web client and offline cache] <--> Gateway[HTTP and WS gateways]
  Gateway --> DB[(PostgreSQL)]
  Worker[Simulation worker] --> DB
  Worker --> Bus[(Redis pub/sub)]
  Gateway <--> Bus
  Worker --> AI[Language model]
  Gateway --> AI
  Worker --> Push[Browser push services]
```

## Delivery ordering

1. The worker locks the PostgreSQL match row and checks the due time. Two processes during a rolling deployment cannot both advance the same scheduled tick. The local SQLite pool uses one connection and one server.
2. One transaction persists the delivery, settles the over if necessary, updates standings and advances the match head. A rollback leaves the prior head intact.
3. The worker publishes the committed ball. The gateway ignores duplicate sequence numbers and recovers gaps from storage. While clients are connected it checks for missing rows every 600 ms. This also repairs a crash between commit and publication. Redis remains a low-latency notification channel. Chat and commentary updates have no durable delivery guarantee during a broker outage. Their stored state is available on reload.
4. A reconnect sends the highest complete sequence stored with its innings in IndexedDB. The gateway keeps the socket outside live broadcasts, reads batches of 128 committed deliveries, observes buffer pressure and retries as the head moves. There is no asynchronous yield between the final cursor check and switching to live mode. The client ignores duplicates and requests a new snapshot on a gap.
5. A slow client is disconnected above the socket buffer limit. Its next connection resumes from its last saved sequence. Delivery history is retained for the replay contract. For long-running deployments, monitor growth and partition or archive older rows while preserving replay access.

## Prediction races

One-based over numbers include a separate monotonically increasing innings ID across games. Prediction transactions take a shared match lock in PostgreSQL and verify the current open coordinates. The simulator takes the conflicting write lock. The primary key covers match, innings, over and fan. The first delivery locks an over even if it is a wide. The settlement statement assigns 10, 3 or 0 points using SQL CASE. A second set-based update increments per-fan standings. Only settlement triggers a leaderboard broadcast. Short final overs count and unplayed overs are void. A fan can fetch their own total outside the top 100.

## Scoring and AI

The engine tracks batter runs, extra runs, legal balls, strike, wides, no-balls, free hits, byes, leg byes, dismissals and chase termination. It models a subset of cricket. It does not model every dismissal, field placement, rain adjustment or tournament rule.

A deterministic commentary line is immediately available on every ball. The model can select a factual alternative or compose an allowed player/outcome phrase. Changes arrive as separate commentary frames. Seed history uses templates. The question classifier returns an allowed intent. Statistics are calculated from the current innings. Unsupported historical and predictive questions are refused. Some unsupported phrasing can still be misclassified. Highlights select three computed facts. Chat is checked locally and, when configured, by the provider. Provider failure blocks chat temporarily and triggers local fallbacks for read-only features. Provider requests include fan questions or chat content. Do not submit sensitive data.

## Operations and scaling

The health route checks the process. Readiness checks database access, recent simulator scheduling and broker availability. Metrics require a bearer secret and are per process. Worker counters are periodically logged. Configure token prices for cost estimates. Stop with SIGTERM to close the simulator, gateway, broker and database pool.

At 100,000 concurrent fans, model calls for balls remain per match. Socket memory, write buffers, bandwidth, prediction lock contention and chat volume would dominate. Partition gateways, enforce connection budgets, coalesce rank updates, cache hot snapshots, bound per-fan writes, isolate model and push work in a durable queue, and monitor p99 commit-to-browser delay. Simulate mass reconnects before claiming that capacity. Current tests exercise 50 clients locally. The worker currently dispatches AI and push jobs in-process, so a crash can lose an optional update while the committed delivery remains recoverable.

## Code map

| Path | Responsibility |
| --- | --- |
| src/db | Async Knex adapters, migrations, ball transactions and standings |
| src/http | Express handlers, session and request validation |
| src/realtime | Redis subscriptions, shared sliding windows, cursor replay and fan-out |
| game.js | Simulation and shared scorecard calculations |
| src/simulator.js | Scheduling and asynchronous post-commit work |
| src/ai and ai.js | Provider adapter, moderation, question intents and commentary |
| client | Strict TypeScript transport, cache and alerts with modular JavaScript views |
| tests and test.js | Domain, persistence, HTTP, model guardrail and WebSocket tests |
| scripts | Deployment, provider, cluster and adapter checks |
