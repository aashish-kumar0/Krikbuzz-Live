import express from "express";
import { cricketRoutes } from "./cricket.js";
import cookies from "cookie-parser";
import { config } from "../config.js";
import { authRoutes } from "./auth.js";
import { routes } from "./matches.js";
import { metrics, report } from "../metrics.js";
export function httpApp(app, db, bus, sim) {
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use((req, res, next) => {
    req.db = db;
    req.bus = bus;
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    res.set("X-Content-Type-Options", "nosniff");
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    if (
      req.method === "POST" &&
      req.headers.origin &&
      (!URL.canParse(req.headers.origin) ||
        new URL(req.headers.origin).host !== req.headers.host)
    )
      return res.status(403).json({ error: "Origin mismatch" });
    next();
  });
  app.use(cookies(), express.json({ limit: "8kb" }), (req, res, next) => {
    req.body ??= {};
    next();
  });
  app.get("/api/health", (_, res) => res.json({ status: "ok" }));
  app.get("/api/ready", async (_, res) => {
    const heads = await db("matches").whereIn("id", config.ids);
    const ok =
      bus.ready() &&
      heads.length === config.ids.length &&
      heads.every((h) => h.head && Number(h.due) > Date.now() - 3500);
    res
      .status(ok ? 200 : 503)
      .json({
        ready: ok,
        ai: process.env.AI_KEY ? "configured" : "local",
        push: !!config.VAPID_PUBLIC_KEY,
      });
  });
  app.get("/api/metrics", (req, res) => {
    if (
      !process.env.METRICS_TOKEN ||
      req.headers.authorization !== "Bearer " + process.env.METRICS_TOKEN
    )
      return res.sendStatus(403);
    res.json(metrics);
  });
  cricketRoutes(app);
  authRoutes(app);
  routes(app, db, sim);
  app.use(express.static("dist", { index: "index.html" }));
  app.use((_, res) => res.status(404).json({ error: "Not found" }));
  app.use((err, req, res, next) => {
    report(err);
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: "Request failed" });
  });
}
