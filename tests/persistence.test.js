import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { delivery, next, points } from "../game.js";
const temp = await mkdtemp(join(tmpdir(), "krikbuzz-test-"));
process.env.NODE_ENV = "test";
process.env.DB = join(temp, "suite.sqlite");
process.env.MATCH_IDS = "demo,second";
delete process.env.DATABASE_URL;
delete process.env.REDIS_URL;
const { database, migrate } = await import("../src/db/connection.js");
const { advance, latest, place, board, rows } =
  await import("../src/db/matches.js");
test("legacy migration, concurrent picks, settlement, match isolation and restart", async (t) => {
  let db = database();
  t.after(async () => {
    await db.destroy();
    await rm(temp, { recursive: true, force: true });
  });
  for (const sql of [
    "CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT)",
    "CREATE TABLE sessions(token TEXT PRIMARY KEY,user INTEGER,expires INTEGER)",
    "CREATE TABLE balls(seq INTEGER PRIMARY KEY,data TEXT)",
    "CREATE TABLE picks(user INTEGER,innings INTEGER,ov INTEGER,bucket TEXT,points INTEGER)",
    "CREATE TABLE chat(id INTEGER PRIMARY KEY,user INTEGER,text TEXT,time INTEGER)",
  ])
    await db.raw(sql);
  await db("users").insert({ id: 1, name: "Test" });
  await db("balls").insert({ seq: 1, data: JSON.stringify(delivery(null, 1)) });
  await migrate(db);
  assert.equal((await latest(db, "demo")).score, 1);
  await advance(db, "second", { seed: true });
  const p = { ...next(await latest(db, "demo")), bucket: "6-10" };
  const results = await Promise.all(
    Array.from({ length: 10 }, () => place(db, "demo", 1, p)),
  );
  assert.equal(results.filter((x) => !x).length, 1);
  let b;
  do {
    b = await advance(db, "demo", { force: true });
  } while (b.over === 1);
  assert.equal(await place(db, "demo", 1, p), "Over locked");
  while (!b.complete && !b.end) b = await advance(db, "demo", { force: true });
  assert.equal(
    (await board(db, "demo"))[0].points,
    points(b.overRuns, p.bucket),
  );
  assert.equal((await board(db, "demo"))[0].played, 1);
  assert.equal((await board(db, "second")).length, 0);
  await db.destroy();
  db = database();
  await migrate(db);
  assert.equal((await latest(db, "demo")).seq, b.seq);
  assert.equal((await rows(db, "demo").where("seq", ">", 1)).length, b.seq - 1);
  assert.equal((await latest(db, "second")).seq, 52);
});
