import { matchDetail } from "./match-detail.js";
const base =
  "https://site.api.espn.com/apis/v2/scoreboard/header?sport=cricket";
const cache = new Map();
export function normalize(data) {
  const matches = [];
  for (const league of data.sports[0].leagues) {
    for (const e of league.events || []) {
      if (
        !/^\d+$/.test(e.id) ||
        !e.name ||
        !Number.isFinite(Date.parse(e.date)) ||
        !["in", "pre", "post"].includes(e.status)
      )
        continue;
      const c = e.class || {};
      let format = c.eventType || c.generalClassCard || "Other";
      if (c.generalClassCard === "First-class") format = "First-class";
      if (c.generalClassCard === "List A") format = "List A";
      if (format === "T20" && Number(c.internationalClassId) > 0)
        format = "T20I";
      matches.push({
        id: "espn-" + e.id,
        league: String(league.id),
        name: league.name || "Cricket",
        teams: e.name,
        format,
        state: e.status,
        start: e.date,
        city: e.location || "",
        title: e.title || "",
        scores: (e.competitors || [])
          .filter((t) => t.score)
          .map((t) => [t.abbreviation || t.displayName, t.score]),
        summary: [e.summary, e.fullStatus?.longSummary || e.fullStatus?.summary]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }
  return matches;
}
async function load(key) {
  const now = Date.now();
  const entry = cache.get(key) || {};
  if (entry.pending) return entry.pending;
  if (entry.retry > now) return entry.value;
  cache.set(key, entry);
  entry.pending = (async () => {
    try {
      const res = await fetch(base + (key ? "&dates=" + key : ""), {
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) throw Error("Scoreboard unavailable");
      const matches = normalize(await res.json());
      entry.value = { matches, updated: Date.now() };
      entry.retry = now + (key ? 1800000 : 45000);
    } catch {
      entry.retry = now + 30000;
      if (entry.value) entry.value = { ...entry.value, stale: true };
    } finally {
      delete entry.pending;
    }
    return entry.value;
  })();
  return entry.pending;
}
export function cricketRoutes(app) {
  app.get("/api/cricket/match/:league/:id", matchDetail);
  app.get("/api/cricket/:feed", async (req, res) => {
    const feed = req.params.feed;
    if (!["scores", "schedule"].includes(feed)) return res.sendStatus(404);
    const dates = Array.from({ length: 9 }, (_, i) =>
      new Date(Date.now() + (i - 1) * 86400000)
        .toISOString()
        .slice(0, 10)
        .replaceAll("-", ""),
    );
    for (const key of cache.keys())
      if (key && !dates.includes(key)) cache.delete(key);
    const pages = await Promise.all(
      (feed === "scores" ? [""] : dates).map(load),
    );
    const good = pages.filter(Boolean);
    if (!good.length)
      return res.status(503).json({ error: "Cricket feed unavailable" });
    const unique = new Map(
      good.flatMap((p) => p.matches).map((m) => [m.id, m]),
    );
    const matches = [...unique.values()].filter(
      (m) => feed === "scores" || m.state !== "in",
    );
    if (!good.some((p) => p.stale) && pages.length === good.length)
      res.set(
        "Vercel-CDN-Cache-Control",
        "public, s-maxage=" + (feed === "scores" ? 45 : 900),
      );
    res.json({
      matches,
      updated: Math.min(...good.map((p) => p.updated)),
      partial: pages.length !== good.length,
      stale: good.some((p) => p.stale),
    });
  });
}
