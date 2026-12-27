import { analysis, stats } from "./game.js";
import { provider } from "./src/ai/provider.js";
import { screen } from "./src/ai/moderation.js";
import { answer } from "./src/ai/questions.js";
const key = process.env.AI_KEY;
const choose = provider(key);
export const moderate = (text) => screen(text, choose, !!key);
export const ask = (question, balls, previous) =>
  answer(question, balls, choose, previous);
export async function callBall(b) {
  const phrases = {
    0: ["No run.", "A dot ball."],
    1: ["One run.", "A single."],
    2: ["Two runs."],
    4: ["Four runs!", "Four!"],
    6: ["Six runs!", "Six!"],
  };
  const options = [...new Set([...b.lines, ...(phrases[b.outcome] || [])])];
  const data = {
    batter: b.batter,
    bowler: b.bowler,
    outcome: b.outcome,
    score: b.score,
    wickets: b.wickets,
    overs: b.overs,
    phase: b.phase,
    freeHit: b.freeHit,
    options,
  };
  const line = await choose(
    "Write a concise cricket commentary line using only the ball data. Choose an accurate supplied line or combine a supplied short outcome with the batter name. Return the line alone.",
    data,
    null,
    (line) =>
      options.includes(line) ||
      (phrases[b.outcome] || []).some(
        (p) => line === b.batter + " — " + p || line === b.batter + ": " + p,
      ),
  );
  return line || b.commentary;
}
export async function highlights(balls) {
  const b = balls.at(-1),
    top = stats(balls).sort((a, c) => c.runs - a.runs)[0];
  const best = balls
    .filter((v) => v.complete || v.end)
    .sort((a, c) => c.overRuns - a.overRuns)[0];
  const count = (n, singular, plural = singular + "s") =>
    n + " " + (n === 1 ? singular : plural);
  const boundaries = (runs) =>
    balls.filter((v) => (v.batRuns ?? v.runs) === runs).length;
  const facts = [
    top.name + " led with " + top.runs + " off " + top.balls + ".",
    "Over " + best.over + " produced " + count(best.overRuns, "run") + ".",
    count(boundaries(6), "six", "sixes") + " in the innings.",
    count(boundaries(4), "four") + " in the innings.",
    count(analysis(balls).extras, "extra") + " conceded.",
  ];
  const ids = await choose(
    "Select the three most interesting cricket highlights in narrative order. Return three distinct zero-based indices separated by commas without spaces.",
    facts,
    null,
    (v) => /^[0-4],[0-4],[0-4]$/.test(v) && new Set(v.split(",")).size === 3,
  );
  return {
    innings: b.innings,
    team: b.team,
    score: b.score,
    wickets: b.wickets,
    lines: (ids || "0,1,2").split(",").map((i) => facts[i]),
  };
}
