import { delivery, next } from "../../game.js";
import { deliveryRow } from "./delivery-row.js";
import { config } from "../config.js";
export const rows = (db, match) => db("deliveries").where({ match });
export const parse = (r) => JSON.parse(r.snapshot);
export async function latest(db, match) {
  const row = await rows(db, match).orderBy("seq", "desc").first();
  return row && parse(row);
}
export async function innings(db, match, n) {
  return (await rows(db, match).where({ innings: n }).orderBy("seq")).map(
    parse,
  );
}
export const board = (db, match) =>
  db("standings")
    .join("users", "fan", "users.id")
    .where({ match })
    .select("users.id", "name", "points", "played")
    .orderBy("points", "desc")
    .orderBy("fan")
    .limit(100);
export async function messages(db, match) {
  return (
    await db("messages")
      .join("users", "fan", "users.id")
      .where({ match })
      .select("messages.id", "name", "text", "time")
      .orderBy("messages.id", "desc")
      .limit(60)
  )
    .reverse()
    .map((m) => ({ ...m, time: Number(m.time) }));
}
export function lock(trx, match, shared = false) {
  const q = trx("matches").where({ id: match }).first();
  if (config.DATABASE_URL) return shared ? q.forShare() : q.forUpdate();
  return q;
}
export async function place(db, match, fan, pick) {
  return db.transaction(async (trx) => {
    await lock(trx, match, true);
    const open = next(await latest(trx, match));
    if (open.innings !== pick.innings || open.over !== pick.over)
      return "Over locked";
    const inserted = await trx("predictions")
      .insert({
        match,
        fan,
        innings: pick.innings,
        ov: pick.over,
        bucket: pick.bucket,
      })
      .onConflict(["match", "innings", "ov", "fan"])
      .ignore()
      .returning("fan");
    if (!inserted.length) return "Prediction already locked";
    await trx("standings")
      .insert({ match, fan })
      .onConflict(["match", "fan"])
      .ignore();
  });
}
async function settle(trx, match, b) {
  const key = { match, innings: b.innings, ov: b.over };
  const scale =
    b.overRuns <= 5 ? [10, 3, 0] : b.overRuns <= 10 ? [3, 10, 3] : [0, 3, 10];
  await trx("predictions")
    .where(key)
    .update({
      points: trx.raw(
        "CASE bucket WHEN '0-5' THEN ? WHEN '6-10' THEN ? ELSE ? END",
        scale.map((n) => trx.raw("CAST(? AS INTEGER)", [n])),
      ),
    });
  await trx.raw(
    `UPDATE standings SET points=standings.points+p.points,played=standings.played+1 FROM predictions AS p
WHERE standings.match=p.match AND standings.fan=p.fan AND p.match=? AND p.innings=? AND p.ov=?`,
    [match, b.innings, b.over],
  );
  if (b.end)
    await trx("predictions")
      .where({ match, innings: b.innings })
      .where("ov", ">", b.over)
      .del();
}
export function deliveryDelay(ball) {
  if (ball.end) return 20000;
  return ball.wicket || ball.complete ? 12000 : 8000;
}
// Competing simulator processes serialize on the same match row and recheck due time.
export function advance(db, match, { seed = false, force = false } = {}) {
  return db.transaction(async (trx) => {
    const row = await lock(trx, match);
    if ((seed && row.head) || (!seed && !force && Number(row.due) > Date.now()))
      return;
    let b = await latest(trx, match);
    const batch = [];
    for (let i = 0; i < (seed ? 52 : 1); i++) {
      b = delivery(b);
      b.matchId = match;
      batch.push(deliveryRow(match, b));
    }
    await trx("deliveries").insert(batch);
    if (!seed && (b.complete || b.end)) await settle(trx, match, b);
    await trx("matches")
      .where({ id: match })
      .update({ head: b.seq, due: Date.now() + deliveryDelay(b) });
    return b;
  });
}
