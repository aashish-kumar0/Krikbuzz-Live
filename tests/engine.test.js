import { test } from "node:test";
import assert from "node:assert/strict";
import { delivery, analysis, stats } from "../game.js";
import { blocked, screen } from "../src/ai/moderation.js";
import { answer } from "../src/ai/questions.js";
import { provider } from "../src/ai/provider.js";
function sequence(outcomes) {
  const balls = [];
  for (const x of outcomes) balls.push(delivery(balls.at(-1), x));
  return balls;
}
test("no-ball runs, free hit, wides, byes and bowling figures", () => {
  const balls = sequence(["Nb4", "Wd", "W", "B", "Lb"]);
  assert.equal(balls[2].freeHit, true);
  assert.equal(balls[2].wicket, false);
  assert.equal(balls.at(-1).overs, "0.3");
  assert.equal(balls.at(-1).score, 8);
  assert.equal(analysis(balls).extras, 4);
  assert.equal(analysis(balls).bowlers[0].runs, 6);
  assert.equal(stats(balls)[0].runs, 4);
});
test("all out, chase on first delivery and a fresh game keep sequence monotonic", () => {
  const balls = sequence([...Array(10).fill("W"), 1, 4]);
  assert.ok(balls[9].end);
  assert.equal(balls[10].target, 1);
  assert.ok(balls[10].end);
  assert.equal(balls[11].innings, 3);
  assert.equal(balls[11].seq, 12);
  assert.equal(balls[11].score, 4);
  assert.equal(analysis(balls.slice(0, 10)).falls.length, 10);
});
test("120 legal balls end an innings and ground questions", async () => {
  const balls = sequence(Array(120).fill(2));
  assert.equal(balls.at(-1).overs, "20.0");
  const ask = (q) => answer(q, balls, async () => undefined);
  assert.match(await ask("Who is the top scorer of all time?"), /only answer/);
  assert.match(await ask("Runs in last three overs?"), /^36 runs/);
  assert.match(await ask("How many runs did Gill score?"), /120 off 60/);
  assert.match(await ask("what is the most expensive over?"), /12 runs/);
});
test("wickets, absent players and match leaders stay grounded even with a wrong model label", async () => {
  const current = sequence([1, "W", 2]);
  const previous = sequence([6, 6, 4]);
  const ask = (q) => answer(q, current, async () => "score", previous);
  assert.equal(
    await ask("How many wickets have fallen?"),
    "1 wicket down after 0.3 overs.",
  );
  assert.match(
    await ask("How many runs did Virat Kohli score?"),
    /only answer/,
  );
  assert.match(await ask("How many runs did Shubman Gill score?"), /1 off 1/);
  assert.match(await ask("Who is the top scorer of the match?"), /16 off 3/);
  assert.match(await ask("Who is the top scorer?"), /2 off 1/);
});
test("moderation preserves word boundaries and catches explicit abuse", () => {
  for (const text of [
    "Let's hit a six!",
    "Beautiful shots hit today!",
    "What a shot!",
    "India jeetegi",
  ])
    assert.equal(blocked(text), false, text);
  for (const text of ["you idiot", "f u c k", "chutiya", "चूतिया", "go die"])
    assert.equal(blocked(text), true, text);
});
test("configured moderation fails closed on provider timeout", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new DOMException("Timeout", "TimeoutError");
  });
  assert.equal(await screen("Hello", provider("mock"), true), null);
});

test("Cloudflare Gemma can return a label within the short token limit", async (t) => {
  const old = { url: process.env.AI_URL, model: process.env.AI_MODEL };
  t.after(() => {
    if (old.url === undefined) delete process.env.AI_URL;
    else process.env.AI_URL = old.url;
    if (old.model === undefined) delete process.env.AI_MODEL;
    else process.env.AI_MODEL = old.model;
  });
  process.env.AI_URL =
    "https://api.cloudflare.com/client/v4/accounts/test/ai/v1/chat/completions";
  process.env.AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = JSON.parse(init.body);
    assert.equal(url, process.env.AI_URL);
    assert.equal(request.chat_template_kwargs.enable_thinking, false);
    assert.equal(request.temperature, 0);
    return Response.json({ choices: [{ message: { content: "ALLOW" } }] });
  });
  assert.equal(await screen("Good over!", provider("mock"), true), true);
});
