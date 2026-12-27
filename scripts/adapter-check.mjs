import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocket } from "ws";
import server from "../api/krikbuzz.js";
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "127.0.0.1:" + server.address().port;
  for (const path of ["/api/health", "/api/krikbuzz?route=health"]) {
    const health = await fetch("http://" + base + path);
    assert.deepEqual(await health.json(), { status: "ok" });
  }
  const url = "http://" + base + "/api/krikbuzz?route=matches";
  const { matches } = await fetch(url).then((r) => r.json());
  const head = matches[0].seq;
  const ws = new WebSocket(
    "ws://" + base + "/api/krikbuzz?matchId=demo&since=" + (head - 1),
  );
  const [raw] = await once(ws, "message", {
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(JSON.parse(raw).seq, head);
  ws.terminate();
  console.log("Node server export, route rewriting and WS replay passed");
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}
