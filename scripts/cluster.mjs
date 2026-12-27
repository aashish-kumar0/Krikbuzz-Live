import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
const bases = process.argv.slice(2);
if (!bases.length) bases.push("http://127.0.0.1:3101", "http://127.0.0.1:3102");
const sockets = [];
async function api(i, path, data, token, status = 200) {
  const res = await fetch(bases[i % bases.length] + "/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(res.status, status, path + " returned " + res.status);
  return res.json();
}
const timeout = setTimeout(() => {
  console.error("Cluster timed out");
  process.exit(1);
}, 45000);
try {
  const m = "matches/demo/";
  const { token } = await api(0, "auth/signup", {
    name: "Cluster test",
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  });
  const initial = (await api(0, "matches")).matches[0];
  const pick = { ...initial.next, bucket: "6-10" };
  const predict = (i) =>
    fetch(bases[i % bases.length] + "/api/" + m + "predictions", {
      method: "POST",
      body: JSON.stringify(pick),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
    }).then((r) => r.status);
  const codes = await Promise.all(
    Array.from({ length: 8 }, (_, i) => predict(i)),
  );
  assert.equal(codes.filter((c) => c === 200).length, 1);
  assert.equal(codes.filter((c) => c === 409).length, 7);
  const deliveries = [],
    delays = [];
  async function connect(i, seq) {
    const ws = new WebSocket(
      bases[i % bases.length].replace(/^http/, "ws") +
        "/ws?matchId=demo&since=" +
        seq,
    );
    sockets.push(ws);
    const received = [];
    deliveries.push(received);
    let live = false;
    ws.on("message", (raw) => {
      const b = JSON.parse(raw);
      if (b.type === "sync") live = true;
      if (b.type === "ball") {
        assert.equal(b.seq, ++seq);
        received.push(b.seq);
        if (live) delays.push(Date.now() - b.time);
      }
    });
    await once(ws, "open");
    return ws;
  }
  await Promise.all(
    Array.from({ length: 50 }, (_, i) => connect(i, initial.seq - 3)),
  );
  const wait = async (fn) => {
    while (!fn()) await new Promise((r) => setTimeout(r, 50));
  };
  await wait(() => deliveries.every((d) => d.length >= 4));
  const old = sockets[0];
  old.close();
  await once(old, "close");
  const cursor = deliveries[0].at(-1);
  await wait(() => deliveries[1].at(-1) >= cursor + 2);
  await connect(1, cursor);
  await wait(() => deliveries.at(-1).length >= 3);
  assert.equal(deliveries.at(-1)[0], cursor + 1);
  assert.ok(delays.length >= 150);
  console.log(
    "Live samples",
    delays.length,
    "max observed delay (ms)",
    Math.max(...delays),
  );
  if (bases.every((x) => x.includes("127.0.0.1")))
    assert.ok(Math.max(...delays) < 1000);
  const seen = new Promise((resolve) =>
    sockets[1].on("message", (raw) => {
      if (JSON.parse(raw).type === "chat") resolve();
    }),
  );
  for (let i = 0; i < 5; i++)
    await api(i, m + "chat", { text: "Let's hit a six!" }, token);
  await api(1, m + "chat", { text: "sixth" }, token, 429);
  await seen;
  console.log("Cross-instance replay, chat and shared throttle passed");
} finally {
  clearTimeout(timeout);
  for (const ws of sockets) ws.terminate();
}
