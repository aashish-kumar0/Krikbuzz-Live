import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
process.env.NODE_ENV = "test";
process.env.DB = ":memory:";
process.env.MATCH_IDS = "demo,practice";
process.env.ROLE = "all";
delete process.env.DATABASE_URL;
delete process.env.REDIS_URL;
delete process.env.AI_KEY;
const { runtime } = await import("../src/runtime.js");
test("cookie sessions, strict bearer, admin simulation, validation and revocation", async (t) => {
  const app = await runtime();
  t.after(() => app.close());
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const base = "http://127.0.0.1:" + app.server.address().port + "/api/";
  function request(path, headers = {}, body) {
    return fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  }
  const signup = await request(
    "auth/signup",
    {},
    { email: "admin@example.org", name: "Captain", password: "testaccount" },
  );
  const cookie = signup.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const { user, token } = await signup.json();
  const headers = { Authorization: "Bearer " + token };
  assert.equal(
    (
      await request("auth/me", { cookie: cookie.split(";")[0] }).then((r) =>
        r.json(),
      )
    ).user.id,
    user.id,
  );
  assert.equal(
    (await request("matches/demo/predictions", { Authorization: token }))
      .status,
    401,
  );
  assert.equal(
    (
      await request(
        "matches/demo/chat",
        { ...headers, Origin: "https://example.com" },
        { text: "Hi" },
      )
    ).status,
    403,
  );
  assert.equal(
    (await request("matches/demo/chat", headers, { text: 1 })).status,
    400,
  );
  assert.equal((await request("matches/absent")).status, 404);
  await app.db("users").where({ id: user.id }).update({ role: "admin" });
  const event = await request("matches/practice/simulate", headers, {}).then(
    (r) => r.json(),
  );
  assert.equal(event.matchId, "practice");
  const history = await request(
    "matches/practice/balls?since=" + (event.seq - 1),
  ).then((r) => r.json());
  assert.equal(history.balls[0].seq, event.seq);
  assert.equal((await request("auth/logout", headers, {})).status, 200);
  assert.equal(
    (await request("matches/demo/predictions", headers)).status,
    401,
  );
});
