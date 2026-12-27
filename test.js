import { test } from "node:test";
import assert from "node:assert/strict";
const isolatedEnv = { ...process.env };
for (const k of [
  "DATABASE_URL",
  "REDIS_URL",
  "VERCEL",
  "MATCH_IDS",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
])
  delete isolatedEnv[k];
import { spawn } from "node:child_process";
import { once } from "node:events";
import { WebSocket } from "ws";
import { delivery, points, stats } from "./game.js";

test("provider responses are constrained to stored facts", async (t) => {
  const old = process.env.AI_KEY;
  process.env.AI_KEY = "test";
  const ai = await import("./ai.js?mock");
  if (old === undefined) delete process.env.AI_KEY;
  else process.env.AI_KEY = old;
  let output;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: output } }] }),
  );
  const b = delivery(null, 4);
  output = "India have 999 runs";
  assert.equal(
    await ai.ask("What's the score?", [b]),
    "India are 4/0 after 0.1 overs.",
  );
  assert.match(await ai.ask("Who is the umpire?", [b]), /only answer/);
  assert.ok(b.lines.includes(await ai.callBall(b)));
  output = "score";
  assert.match(await ai.ask("What's the score?", [b]), /4\/0/);
  output = "Four runs!";
  assert.equal(await ai.callBall(b), output);
  output = "BLOCK";
  assert.equal(await ai.moderate("unfriendly message"), false);
  output = "0,1,3";
  assert.equal((await ai.highlights([{ ...b, end: true }])).lines.length, 3);
});
test("legal balls, strike, extras, run rate and over scoring", () => {
  let b,
    balls = [];
  for (const x of [1, "Nb", 4, "Wd", 0, 0, 0, "W"])
    balls.push((b = delivery(b, x)));
  assert.equal(b.overs, "1.0");
  assert.equal(b.rate, "7.00");
  assert.equal(b.wickets, 1);
  assert.equal(b.overRuns, 7);
  assert.equal(stats(balls)[1].runs, 4);
  assert.deepEqual(
    [5, 6, 10, 11].map((r) => points(r, "0-5")),
    [10, 3, 3, 0],
  );
  assert.deepEqual(
    [5, 6, 10, 11].map((r) => points(r, "11+")),
    [0, 3, 3, 10],
  );
});
test(
  "auth, moderation, scoring contract and fifty live sockets",
  // Three live deliveries can include an innings break and two wickets.
  { timeout: 55000 },
  async (t) => {
    const proc = spawn(process.execPath, ["server.js"], {
      env: {
        ...isolatedEnv,
        NODE_ENV: "test",
        ROLE: "all",
        PORT: "0",
        DB: ":memory:",
        AI_KEY: "",
        AUTO_MIGRATE: "true",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => proc.kill());
    const port = String((await once(proc.stdout, "data"))[0])
      .trim()
      .split(" ")
      .at(-1);
    const base = "127.0.0.1:" + port;
    let token = "";
    async function api(path, data, status = 200) {
      const res = await fetch("http://" + base + "/api/" + path, {
        method: data ? "POST" : "GET",
        body: JSON.stringify(data),
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
      });
      const result = await res.json();
      assert.equal(res.status, status, JSON.stringify(result).slice(0, 100));
      return result;
    }
    const m = "matches/demo/";
    assert.deepEqual(await api("health"), { status: "ok" });
    const user = {
      name: "Test",
      email: "test@example.org",
      password: "samplepass",
      role: "admin",
    };
    assert.equal((await api("auth/signup", user)).user.role, "fan");
    await api(m + "simulate", {}, 401);
    token = (await api("auth/login", user)).token;
    await api(m + "simulate", {}, 403);
    const b = (await api("matches")).matches[0];
    const p = { ...b.next, bucket: "6-10" };
    await api(m + "predictions", p);
    await api(m + "predictions", p, 409);
    await api(m + "predictions", { ...p, over: b.over }, 409);
    await api(m + "chat", { text: "fuck you" }, 422);
    for (let i = 0; i < 4; i++)
      await api(m + "chat", { text: "Come on India!" });
    await api(m + "chat", { text: "sixth" }, 429);
    assert.match(
      (await api(m + "ask", { question: "Who is the top scorer?" })).answer,
      /off/,
    );
    assert.match(
      (await api(m + "ask", { question: "Who will win tomorrow?" })).answer,
      /only answer/,
    );
    assert.deepEqual(
      (await api(m + "balls?since=" + (b.seq - 3))).balls
        .slice(0, 3)
        .map((v) => v.seq),
      [b.seq - 2, b.seq - 1, b.seq],
    );
    const sockets = [],
      delays = [];
    t.after(() => sockets.forEach((s) => s.terminate()));
    await Promise.all(
      Array.from(
        { length: 50 },
        () =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(
              "ws://" + base + "/ws?matchId=demo&since=" + (b.seq - 3),
            );
            sockets.push(ws);
            let seq = b.seq - 3;
            let previous;
            ws.on("error", reject);
            ws.on("message", (raw) => {
              const v = JSON.parse(raw);
              if (v.type !== "ball") return;
              if (v.seq !== ++seq) return reject(Error("replay gap"));
              if (previous && v.time - previous.time <
                (previous.end ? 20000 : previous.wicket || previous.complete ? 12000 : 8000))
                return reject(Error("delivery arrived too early"));
              if (v.seq > b.seq) previous = v;
              if (seq > b.seq) delays.push(Date.now() - v.time);
              if (seq === b.seq + 3) resolve();
            });
          }),
      ),
    );
    assert.equal(delays.length, 150);
    console.log("Worst localhost latency", Math.max(...delays), "ms");
    assert.ok(Math.max(...delays) < 1000);
  },
);
