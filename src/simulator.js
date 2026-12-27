import { advance, rows, board, innings, deliveryDelay } from "./db/matches.js";
import { callBall, highlights } from "../ai.js";
import { background, report } from "./metrics.js";
import { notify } from "./push.js";
import { config } from "./config.js";
export function simulator(db, bus) {
  async function summary(match, b) {
    const result = await highlights(await innings(db, match, b.innings));
    await db("matches")
      .where({ id: match })
      .update({ summary: JSON.stringify(result) });
    await bus.publish(match, { type: "summary", summary: result });
  }
  async function commentary(match, b) {
    const text = await callBall(b);
    if (text === b.commentary) return;
    await rows(db, match)
      .where({ seq: b.seq })
      .update({ snapshot: JSON.stringify({ ...b, commentary: text }) });
    await bus.publish(match, {
      type: "commentary",
      seq: b.seq,
      commentary: text,
    });
  }
  async function tick(match, force = false) {
    const b = await advance(db, match, { force });
    if (!b) return;
    background(bus.publish(match, b));
    background(commentary(match, b));
    if (b.complete || b.end)
      background(
        board(db, match).then((leaders) =>
          bus.publish(match, { type: "board", board: leaders }),
        ),
      );
    if (b.end) background(summary(match, b));
    if (b.wicket) background(notify(db, match, b));
    return b;
  }
  const timers = new Map();
  function schedule(match, ms) {
    timers.set(
      match,
      setTimeout(async () => {
        let delay = 250;
        try {
          const ball = await tick(match);
          if (ball) delay = deliveryDelay(ball);
        } catch (e) {
          report(e);
        } finally {
          if (timers.has(match)) schedule(match, delay);
        }
      }, ms),
    );
  }
  return {
    tick,
    start() {
      for (const match of config.ids) schedule(match, 500);
    },
    close() {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
  };
}
