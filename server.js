import express from "express";
import { WebSocketServer } from "ws";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { delivery, next, buckets, points } from "./game.js";
import { ask, moderate, callBall, highlights } from "./ai.js";
const db = new DatabaseSync(process.env.DB || "live.sqlite");
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,hash BLOB,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,innings INTEGER,data TEXT);
CREATE INDEX IF NOT EXISTS by_innings ON balls(innings);
CREATE TABLE IF NOT EXISTS picks(user INTEGER,innings INTEGER,ov INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(user,innings,ov));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,user INTEGER,text TEXT,time INTEGER);`);
const sql = (q) => db.prepare(q),
  read = (row) => row && JSON.parse(row.data);
let last = read(sql("SELECT data FROM balls ORDER BY seq DESC LIMIT 1").get());
const recent = () =>
  sql("SELECT data FROM balls WHERE innings=? ORDER BY seq")
    .all(last.innings)
    .map(read);
const replay = (n) =>
  sql("SELECT data FROM balls WHERE seq>? ORDER BY seq").all(n).map(read);
const board = () =>
  sql(
    "SELECT users.id,name,sum(coalesce(points,0)) points,count(points) played FROM picks JOIN users ON users.id=user GROUP BY user ORDER BY points DESC,users.id LIMIT 100",
  ).all();
const chats = () =>
  sql(
    "SELECT chat.id,name,text,time FROM chat JOIN users ON user=users.id ORDER BY chat.id DESC LIMIT 60",
  )
    .all()
    .reverse();
const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "8kb" }), (req, res, next) => {
  req.body ??= {};
  next();
});
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, (error) => {
  if (error) {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Stop the other server before restarting Krikbuzz Live.`
        : error,
    );
    process.exit(1);
  }
  console.log("Krikbuzz Live on", server.address().port);
});
const hub = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of hub.clients)
    if (ws.readyState === 1 && ws.caughtUp) {
      if (ws.bufferedAmount > 4e6) ws.terminate();
      else ws.send(data);
    }
}
let summary;
const ended = sql("SELECT max(innings) n FROM balls WHERE innings<?").get(
  (last?.innings || 1) + Number(!!last?.end),
).n;
if (ended)
  highlights(
    sql("SELECT data FROM balls WHERE innings=? ORDER BY seq")
      .all(ended)
      .map(read),
  ).then((v) => (summary = v));
function tick(seed = false) {
  const b = delivery(last);
  db.exec("BEGIN IMMEDIATE");
  sql("INSERT INTO balls VALUES(?,?,?)").run(
    b.seq,
    b.innings,
    JSON.stringify(b),
  );
  if (b.complete || b.end) {
    for (const p of sql(
      "SELECT user,bucket FROM picks WHERE innings=? AND ov=?",
    ).all(b.innings, b.over))
      sql("UPDATE picks SET points=? WHERE user=? AND innings=? AND ov=?").run(
        points(b.overRuns, p.bucket),
        p.user,
        b.innings,
        b.over,
      );
    if (b.end)
      sql("DELETE FROM picks WHERE innings=? AND ov>?").run(b.innings, b.over);
  }
  db.exec("COMMIT");
  last = b;
  if (seed) return;
  broadcast(b);
  if (b.end)
    highlights(recent()).then((v) => {
      summary = v;
      broadcast({ type: "summary", summary });
    });
  if (b.complete || b.end) broadcast({ type: "board", board: board() });
  callBall(b).then((commentary) => {
    if (commentary === b.commentary) return;
    b.commentary = commentary;
    sql("UPDATE balls SET data=? WHERE seq=?").run(JSON.stringify(b), b.seq);
    broadcast({ type: "commentary", seq: b.seq, commentary });
  });
}
if (!last) for (let i = 0; i < 52; i++) tick(true);
setInterval(() => tick(), 2600);
hub.on("connection", (ws, req) => {
  const params = new URL(req.url, "http://localhost").searchParams,
    n = Number(params.get("since"));
  if (params.get("matchId") !== "demo" || !Number.isSafeInteger(n) || n < 0)
    return ws.close(1008);
  ws.on("error", () => {});
  if (n > last.seq) return ws.close(4001, "Reset cursor");
  // Yield between pages. Live sends start only after the cursor reaches the head.
  let cursor = n;
  function drain() {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 512000) return setTimeout(drain, 25);
    if (cursor < last.seq) {
      for (const row of sql(
        "SELECT seq,data FROM balls WHERE seq>? ORDER BY seq LIMIT 128",
      ).all(cursor)) {
        ws.send(row.data);
        cursor = row.seq;
      }
      return setImmediate(drain);
    }
    ws.send(
      JSON.stringify({ type: "sync", summary, board: board(), chat: chats() }),
    );
    ws.caughtUp = true;
  }
  drain();
  ws.on("pong", () => (ws.stale = false));
});
setInterval(() => {
  for (const ws of hub.clients) {
    if (ws.stale) ws.terminate();
    else {
      ws.stale = true;
      ws.ping();
    }
  }
}, 20000);
const fail = (res, error, status = 400) => res.status(status).json({ error });
const hash = (token) => createHash("sha256").update(token).digest("hex");
const random = () => randomBytes(32).toString("hex");
const valid = (s, l) => typeof s === "string" && s.trim() && s.length <= l;
const limits = new Map();
function limited(id, max, ms) {
  const times = (limits.get(id) || []).filter((t) => Date.now() - t < ms);
  if (times.length >= max) return true;
  limits.set(id, [...times, Date.now()]);
  return false;
}
setInterval(() => {
  for (const [id, t] of limits)
    if (Date.now() - t.at(-1) > 60000) limits.delete(id);
}, 60000);
app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.post(["/api/auth/signup", "/api/auth/login"], async (req, res) => {
  if (limited("auth" + req.ip, 100, 60000))
    return fail(res, "Try again later", 429);
  let { email, password, name } = req.body;
  const signup = req.path.endsWith("signup");
  if (
    !valid(email, 254) ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !valid(password, 256) ||
    (signup && (!valid(name, 36) || password.length < 6))
  )
    return fail(res, "Enter a valid email, name and password (6+ characters).");
  email = email.toLowerCase();
  let u = sql("SELECT * FROM users WHERE email=?").get(email);
  const salt = u?.salt || random(),
    digest = await promisify(scrypt)(password, salt, 64);
  if (signup) {
    if (
      !sql(
        "INSERT OR IGNORE INTO users(email,name,salt,hash,role) VALUES(?,?,?,?,'fan')",
      ).run(email, name.trim(), salt, digest).changes
    )
      return fail(res, "Email already registered", 409);
    u = sql("SELECT * FROM users WHERE email=?").get(email);
  } else if (!u || !timingSafeEqual(u.hash, digest))
    return fail(res, "Invalid credentials", 401);
  const token = random();
  sql("INSERT INTO sessions VALUES(?,?,?)").run(
    hash(token),
    u.id,
    Date.now() + 604800000,
  );
  res.json({ token, user: { id: u.id, email, name: u.name, role: u.role } });
});
function auth(req, res, next) {
  req.user = sql(
    "SELECT users.id,name,role FROM sessions JOIN users ON user=users.id WHERE token=? AND expires>?",
  ).get(
    hash((req.headers.authorization || "").replace(/^Bearer /, "")),
    Date.now(),
  );
  if (!req.user) return fail(res, "Sign in to continue", 401);
  next();
}
app.post("/api/auth/logout", auth, (req, res) => {
  sql("DELETE FROM sessions WHERE token=?").run(
    hash(req.headers.authorization.slice(7)),
  );
  res.json({ ok: true });
});
const match = () => ({
  id: "demo",
  name: "India vs Australia",
  status: "live",
  ...last,
  next: next(last),
});
app.get("/api/matches", (req, res) => res.json({ matches: [match()] }));
const api = express.Router();
app.use("/api/matches/demo", api);
api.get("/", (req, res) => res.json({ match: match(), balls: recent() }));
api.get("/balls", (req, res) => {
  const n = Number(req.query.since || 0);
  if (!Number.isSafeInteger(n) || n < 0) return fail(res, "Invalid sequence");
  res.json({ balls: replay(n) });
});
api.get("/leaderboard", (req, res) => res.json({ leaderboard: board() }));
api.get("/predictions", auth, (req, res) =>
  res.json({
    picks: sql(
      "SELECT innings,ov as over,bucket,points FROM picks WHERE user=? ORDER BY innings DESC,ov DESC LIMIT 10",
    ).all(req.user.id),
  }),
);
api.post("/predictions", auth, (req, res) => {
  const { innings, over, bucket } = req.body,
    t = next(last);
  if (!buckets.includes(bucket)) return fail(res, "Invalid bucket");
  if (t.innings !== innings || t.over !== over)
    return fail(res, "Over locked", 409);
  if (
    !sql("INSERT OR IGNORE INTO picks VALUES(?,?,?,?,NULL)").run(
      req.user.id,
      innings,
      over,
      bucket,
    ).changes
  )
    return fail(res, "Prediction already locked", 409);
  res.json(req.body);
  broadcast({ type: "board", board: board() });
});
api.post("/simulate", auth, (req, res) => {
  if (req.user.role !== "admin") return fail(res, "Admin only", 403);
  tick();
  res.json(last);
});
api.get("/chat", (req, res) => res.json({ chat: chats() }));
api.post("/chat", auth, async (req, res) => {
  if (limited("chat" + req.user.id, 5, 10000))
    return fail(res, "Slow down. Five messages per ten seconds.", 429);
  const { text } = req.body;
  if (!valid(text, 280)) return fail(res, "Enter 1–280 characters");
  if (!(await moderate(text)))
    return fail(res, "Please keep the chat respectful.", 422);
  const time = Date.now(),
    id = sql("INSERT INTO chat(user,text,time) VALUES(?,?,?)").run(
      req.user.id,
      text.trim(),
      time,
    ).lastInsertRowid;
  const message = {
    type: "chat",
    id,
    name: req.user.name,
    text: text.trim(),
    time,
  };
  broadcast(message);
  res.json(message);
});
api.post("/ask", async (req, res) => {
  if (limited("ask" + req.ip, 30, 60000))
    return fail(res, "Try again shortly", 429);
  if (!valid(req.body.question, 300))
    return fail(res, "Enter a short question");
  res.json({ answer: await ask(req.body.question, recent()) });
});
app.get("/game.js", (req, res) => res.sendFile("game.js", { root: "." }));
for (const [url, file] of Object.entries({
  "icons.js": "lucide/dist/umd/lucide.min.js",
  "inter.woff2":
    "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "display.woff2":
    "@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
}))
  app.get("/" + url, (req, res) =>
    res.sendFile(file, { root: "node_modules" }),
  );
app.use(express.static("public"));
app.use((req, res) => fail(res, "Not found", 404));
app.use((err, req, res, next) => {
  console.error(err.message);
  fail(res, "Request failed", err.status || 500);
});
