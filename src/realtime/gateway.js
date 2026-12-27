import { WebSocketServer } from "ws";
import { config } from "../config.js";
import { rows, board, messages, parse } from "../db/matches.js";
import { metrics, report, background } from "../metrics.js";
import { setTimeout as delay } from "node:timers/promises";

function send(ws, raw) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4000000) return ws.terminate();
  ws.send(raw);
}
export async function gateway(server, db) {
  const hub = new WebSocketServer({ server, maxPayload: 1024 });
  const rooms = new Map();
  for (const id of config.ids) {
    const { head } = await db("matches").where({ id }).first();
    rooms.set(id, {
      id,
      head,
      clients: new Set(),
      reads: new Map(),
      revision: 0,
    });
  }
  // Share concurrent reads during a reconnect burst. Never cache resolved data.
  function readOnce(room, key, fetchRows) {
    if (!room.reads.has(key)) {
      room.reads.set(
        key,
        Promise.resolve()
          .then(fetchRows)
          .finally(() => room.reads.delete(key)),
      );
    }
    return room.reads.get(key);
  }
  function fanout(room, event) {
    if (["chat", "summary", "board"].includes(event.type)) room.revision++;
    const raw = JSON.stringify(event);
    for (const ws of room.clients) {
      if (ws.live) send(ws, raw);
      else if (event.type === "chat" && ws.syncing)
        ws.pending.set(event.id, event);
    }
  }
  function deliver(room, event) {
    if (event.seq !== room.head + 1) return;
    room.head = event.seq;
    metrics.balls++;
    metrics.maxDeliveryMs = Math.max(
      metrics.maxDeliveryMs,
      Date.now() - event.time,
    );
    fanout(room, event);
  }
  // Redis is a fast path. Recover gaps and lost notifications from committed rows.
  async function recover(room) {
    return readOnce(room, "recover", async () => {
      while (true) {
        const page = await rows(db, room.id)
          .where("seq", ">", room.head)
          .orderBy("seq")
          .limit(128);
        for (const r of page) deliver(room, parse(r));
        if (page.length < 128) break;
      }
    });
  }
  function handle(match, event) {
    const room = rooms.get(match);
    if (!room) return;
    if (event.type !== "ball") return fanout(room, event);
    if (event.seq > room.head + 1) background(recover(room));
    else deliver(room, event);
  }
  async function sync(ws, room, cursor) {
    const match = room.id;
    const { head } = await readOnce(room, "head", () =>
      db("matches").select("head").where({ id: match }).first(),
    );
    if (cursor > Math.max(head, room.head))
      return ws.close(4001, "Reset cursor");
    if (head > room.head) await recover(room);
    let state;
    while (ws.readyState === 1) {
      if (ws.bufferedAmount > 512000) {
        await delay(25);
        continue;
      }
      if (cursor < room.head) {
        const end = room.head;
        const batch = await readOnce(room, "page:" + cursor + ":" + end, () =>
          rows(db, match)
            .select("seq", "snapshot")
            .whereBetween("seq", [cursor + 1, end])
            .orderBy("seq")
            .limit(128),
        );
        if (!batch.length) return ws.close(4001, "Reset cursor");
        for (const row of batch) {
          send(ws, row.snapshot);
          cursor = row.seq;
          metrics.replayed++;
        }
        state = null;
        continue;
      }
      if (!state) {
        ws.syncing = true;
        ws.pending = new Map();
        const [leaders, chat, row] = await readOnce(
          room,
          "sync:" + cursor + ":" + room.revision,
          () =>
            Promise.all([
              board(db, match),
              messages(db, match),
              db("matches").where({ id: match }).first(),
            ]),
        );
        state = {
          type: "sync",
          board: leaders,
          chat: chat.slice(),
          summary: JSON.parse(row.summary || "null"),
        };
        continue;
      }
      // No await between the final head check, sync marker and live registration.
      for (const event of ws.pending.values())
        if (!state.chat.some((m) => m.id === event.id)) state.chat.push(event);
      state.chat = state.chat.slice(-60);
      ws.pending.clear();
      send(ws, JSON.stringify(state));
      ws.live = true;
      return;
    }
  }
  hub.on("connection", (ws, req) => {
    ws.on("error", report);
    const url = new URL(req.url, "http://localhost"),
      room = rooms.get(url.searchParams.get("matchId")),
      cursor = Number(url.searchParams.get("since"));
    if (
      !["/ws", "/api/ws", "/api/index", "/api", "/api/krikbuzz"].includes(
        url.pathname,
      ) ||
      !room ||
      !Number.isSafeInteger(cursor) ||
      cursor < 0
    )
      return ws.close(1008);
    room.clients.add(ws);
    metrics.connections++;
    ws.on("close", () => {
      room.clients.delete(ws);
      metrics.connections--;
    });
    ws.on("pong", () => (ws.stale = false));
    sync(ws, room, cursor).catch((err) => {
      report(err);
      ws.close(1011);
    });
  });
  const poll = setInterval(() => {
    for (const room of rooms.values())
      if (room.clients.size) background(recover(room));
  }, 600);
  const ping = setInterval(() => {
    for (const ws of hub.clients) {
      if (ws.stale) ws.terminate();
      else {
        ws.stale = true;
        ws.ping();
      }
    }
  }, 20000);
  return {
    handle,
    close() {
      clearInterval(poll);
      clearInterval(ping);
      for (const ws of hub.clients) ws.terminate();
      hub.close();
    },
  };
}
