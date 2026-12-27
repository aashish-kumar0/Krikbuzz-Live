import "../src/config.js";
import { ask, callBall, moderate, highlights } from "../ai.js";
import { metrics } from "../src/metrics.js";
import { delivery } from "../game.js";
if (!process.env.AI_KEY)
  throw Error("Set AI_KEY before running the provider check.");
const balls = [];
for (const x of [0, 1, 4, 2, 0, 6]) balls.push(delivery(balls.at(-1), x));
await Promise.all([
  ask("Who is the top scorer?", balls),
  moderate("Good over!"),
  callBall(balls.at(-1)),
  highlights(balls),
]);
console.table(metrics.ai);
if (Object.values(metrics.ai).some((v) => !v.accepted)) process.exitCode = 1;
