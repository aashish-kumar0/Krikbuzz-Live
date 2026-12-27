import express from "express";
import { createServer } from "node:http";
import { config } from "./config.js";
import { database, migrate } from "./db/connection.js";
import { advance } from "./db/matches.js";
import { bus } from "./realtime/bus.js";
import { gateway } from "./realtime/gateway.js";
import { simulator } from "./simulator.js";
import { httpApp } from "./http/app.js";
import { background, metrics, log } from "./metrics.js";
export async function runtime(role = config.ROLE) {
  const db = database();
  if (!process.env.VERCEL && process.env.AUTO_MIGRATE !== "false")
    await migrate(db);
  for (const id of config.ids) await advance(db, id, { seed: true });
  const app = express(),
    server = createServer(app);
  const hub = role === "worker" ? null : await gateway(server, db);
  const events = await bus(hub?.handle);
  const sim = simulator(db, events);
  if (hub) httpApp(app, db, events, sim);
  let sweep;
  if (role !== "gateway") {
    sim.start();
    const cleanup = () =>
      background(db("sessions").where("expires", "<", Date.now()).del());
    cleanup();
    sweep = setInterval(() => {
      cleanup();
      log("worker_metrics", { ai: metrics.ai, errors: metrics.errors });
    }, 3600000);
  }
  async function close() {
    clearInterval(sweep);
    sim.close();
    hub?.close();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    events.close();
    await db.destroy();
  }
  return { server, db, close };
}
