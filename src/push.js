import * as webpush from "web-push";
import { createHash } from "node:crypto";
import { z } from "zod";
import { config } from "./config.js";
import { report } from "./metrics.js";
const enabled = Boolean(config.VAPID_PUBLIC_KEY);
if (enabled)
  webpush.setVapidDetails(
    config.VAPID_SUBJECT,
    config.VAPID_PUBLIC_KEY,
    config.VAPID_PRIVATE_KEY,
  );
const subscription = z.object({
  endpoint: z
    .string()
    .max(2048)
    .url()
    .refine((raw) => {
      const u = new URL(raw);
      return (
        u.protocol === "https:" &&
        !u.port &&
        !u.username &&
        !u.password &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
          u.hostname,
        )
      );
    }),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^[\w-]{87}$/),
  }),
});
export function pushRoutes(api, auth) {
  api.get("/push", (_, res) =>
    res.json({ publicKey: config.VAPID_PUBLIC_KEY || null }),
  );
  api.post("/push", auth, async (req, res) => {
    const result = subscription.safeParse(req.body.subscription);
    if (!enabled || !result.success)
      return res.status(400).json({ error: "Invalid push subscription" });
    const fan = req.user.id,
      match = req.params.id,
      payload = JSON.stringify(result.data);
    const digest = createHash("sha256")
      .update(match + result.data.endpoint)
      .digest("hex");
    if (req.body.remove === true)
      await req.db("subscriptions").where({ fan, digest }).del();
    else
      await req
        .db("subscriptions")
        .insert({ match, fan, digest, payload })
        .onConflict("digest")
        .merge();
    res.json({ ok: true });
  });
}
export async function notify(db, match, b) {
  if (!enabled) return;
  const payload = JSON.stringify({
    title: "Wicket! " + b.batter,
    body: b.score + "/" + b.wickets,
    tag: match + "-" + b.seq,
  });
  let after = "";
  while (true) {
    const batch = await db("subscriptions")
      .where({ match })
      .where("digest", ">", after)
      .orderBy("digest")
      .limit(16);
    if (!batch.length) return;
    await Promise.all(
      batch.map(async (row) => {
        try {
          await webpush.sendNotification(JSON.parse(row.payload), payload, {
            TTL: 60,
            timeout: 5000,
          });
        } catch (e) {
          if ([404, 410].includes(e.statusCode))
            await db("subscriptions").where({ digest: row.digest }).del();
          else report(e);
        }
      }),
    );
    after = batch.at(-1).digest;
  }
}
