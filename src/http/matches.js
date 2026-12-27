import express from "express";
import { z } from "zod";
import { auth } from "./auth.js";
import { pushRoutes } from "../push.js";
import { ask, moderate } from "../../ai.js";
import { next, buckets } from "../../game.js";
import { config } from "../config.js";
import {
  board,
  messages,
  place,
  latest,
  innings,
  rows,
} from "../db/matches.js";
const match = (id, b) => ({
  name: "India vs Australia",
  status: "live",
  ...b,
  id,
  next: next(b),
});
const predict = z.object({
  innings: z.number().int().positive(),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(buckets),
});
const text = z.string().trim().min(1);
const fail = (res, error, status = 400) => res.status(status).json({ error });
export function routes(app, db, sim) {
  app.get("/api/matches", async (req, res) =>
    res.json({
      matches: await Promise.all(
        config.ids.map(async (id) => match(id, await latest(db, id))),
      ),
    }),
  );
  const api = express.Router({ mergeParams: true });
  app.use("/api/matches/:id", api);
  api.use((req, res, next) =>
    config.ids.includes(req.params.id)
      ? next()
      : fail(res, "Unknown match", 404),
  );
  api.get("/", async (req, res) => {
    const { id } = req.params,
      b = await latest(db, id);
    const balls = await innings(db, id, b.innings);
    res.json({ match: match(id, balls.at(-1)), balls });
  });
  api.get("/balls", async (req, res) => {
    let n = Number(req.query.since ?? 0);
    if (!Number.isSafeInteger(n) || n < 0) return fail(res, "Invalid sequence");
    const { id } = req.params,
      { head } = await db("matches").where({ id }).first();
    res.type("json").write('{"balls":[');
    let first = true;
    while (n < head && !res.destroyed) {
      const batch = await rows(db, id)
        .whereBetween("seq", [n + 1, head])
        .orderBy("seq")
        .limit(128);
      if (!batch.length) throw Error("Delivery history gap");
      const chunk = (first ? "" : ",") + batch.map((x) => x.snapshot).join(",");
      if (!res.write(chunk))
        await new Promise((resolve) => {
          function resume() {
            res.off("drain", resume);
            res.off("close", resume);
            resolve();
          }
          res.once("drain", resume);
          res.once("close", resume);
        });
      first = false;
      n = batch.at(-1).seq;
    }
    res.end("]}");
  });
  api.get("/leaderboard", async (req, res) =>
    res.json({ leaderboard: await board(db, req.params.id) }),
  );
  api.get("/predictions", auth, async (req, res) => {
    const filter = { match: req.params.id, fan: req.user.id };
    const picks = await db("predictions")
      .where(filter)
      .select("innings", "ov as over", "bucket", "points")
      .orderBy("innings", "desc")
      .orderBy("ov", "desc")
      .limit(10);
    const rank = await db("standings").where(filter).first();
    res.json({ picks, points: rank?.points ?? 0 });
  });
  api.post("/predictions", auth, async (req, res) => {
    const p = predict.safeParse(req.body);
    if (!p.success) return fail(res, "Invalid prediction");
    const error = await place(db, req.params.id, req.user.id, p.data);
    if (error) return fail(res, error, 409);
    res.json(p.data);
  });
  api.post("/simulate", auth, async (req, res) => {
    if (req.user.role !== "admin") return fail(res, "Admin only", 403);
    res.json(await sim.tick(req.params.id, true));
  });
  api.get("/chat", async (req, res) =>
    res.json({ chat: await messages(db, req.params.id) }),
  );
  api.post("/chat", auth, async (req, res) => {
    const match = req.params.id,
      fan = req.user.id;
    if (await req.bus.limited("chat:" + match + ":" + fan, 5, 10000))
      return fail(res, "Five messages per ten seconds.", 429);
    const result = text.max(280).safeParse(req.body.text);
    if (!result.success) return fail(res, "Enter 1–280 characters");
    const allowed = await moderate(result.data);
    if (allowed === null)
      return fail(
        res,
        "Moderation temporarily unavailable. Please retry.",
        503,
      );
    if (!allowed) return fail(res, "Please keep the chat respectful.", 422);
    const time = Date.now();
    const [row] = await db("messages")
      .insert({ match, fan, time, text: result.data })
      .returning("id");
    const event = {
      type: "chat",
      id: row.id,
      name: req.user.name,
      time,
      text: result.data,
    };
    await req.bus.publish(match, event);
    res.json(event);
  });
  api.post("/ask", async (req, res) => {
    if (await req.bus.limited("ask:" + req.ip, 30, 60000))
      return fail(res, "Try again shortly", 429);
    const q = text.max(300).safeParse(req.body.question);
    if (!q.success) return fail(res, "Enter a short question");
    const id = req.params.id,
      b = await latest(db, id);
    const current = await innings(db, id, b.innings);
    const previous =
      b.team === 1 && /\bmatch\b/i.test(q.data)
        ? await innings(db, id, b.innings - 1)
        : [];
    res.json({ answer: await ask(q.data, current, previous) });
  });
  pushRoutes(api, auth);
}
