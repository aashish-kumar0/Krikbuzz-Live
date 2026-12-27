import { stats, analysis } from "../../game.js";
const refusal =
  "I can only answer from this innings. Try the score, top scorer, run rate, boundaries or last ball.";
const patterns = {
  top: /top scor|highest scor|most runs|leading scor/,
  strike: /highest strike rate|best strike rate/,
  required: /required (run )?rate|rrr/,
  rate: /run rate|crr/,
  recent: /last (three|3) overs/,
  expensive: /expensive over|most runs in (an|one) over/,
  conceded: /conceded (the )?most|most expensive bowler/,
  dots: /dot balls?/,
  partnership: /partnership/,
  boundaries: /boundar|sixes|fours/,
  target: /target|need/,
  last: /last (ball|delivery)|who.*bowl/,
  batting: /who.*batting/,
  score:
    /^(what('s| is) (the )?(current |live |team )?|current |live |team )?(score|scorecard|wickets|overs)[ ?.]*$|how many wickets (have fallen|down)/,
};
export async function answer(question, balls, choose, previous = []) {
  const q = question.toLowerCase().trim();
  if (
    /\b(predict\w*|tomorrow|yesterday|will|weather|ignore|ipl|career|history|historical|previous|world|win|other|ever|season|future|record|tournament|umpire|odi|test|venue|opponent|series)\b|all[- ]time|last (match|year)|across innings|\b(?:19|20)\d{2}\b/.test(
      q,
    )
  )
    return refusal;
  const wholeMatch = /\bmatch\b/.test(q) && patterns.top.test(q);
  if (!wholeMatch && /\bof the match\b/.test(q)) return refusal;
  const b = balls.at(-1),
    s = [...stats(balls), ...(wholeMatch ? stats(previous) : [])].sort(
      (a, c) => c.runs - a.runs,
    );
  const { bowlers, partnership } = analysis(balls);
  const most = bowlers.sort((a, c) => c.runs - a.runs)[0];
  const best = balls
    .filter((v) => v.complete || v.end)
    .sort((a, c) => c.overRuns - a.overRuns)[0];
  const recent = balls.filter((v) => v.complete).slice(-3);
  const named = q.match(
    /\b(?:did|has|does)\s+([a-z]+(?:\s+[a-z]+){0,2}?)\s+(?:score[d]?|hit|make|made|get|got|have|taken|take)\b/,
  )?.[1];
  const player = named
    ? s.find(
        (v) =>
          v.name.toLowerCase() === named ||
          v.name.toLowerCase().split(" ").includes(named),
      )
    : s.find(
        (v) =>
          q.includes(v.name.toLowerCase()) ||
          q.split(/\W+/).includes(v.name.split(" ").at(-1).toLowerCase()),
      );
  if (
    named &&
    !player &&
    !["india", "australia", "the team", "they", "we"].includes(named)
  )
    return refusal;
  if (
    !player &&
    /\b[a-z]+'s (?:score|runs|strike rate|wickets)\b/.test(q) &&
    !/^what's /.test(q)
  )
    return refusal;
  if (
    /^(?:how many wickets(?: have fallen| down| lost| so far)?|wickets(?: down)?)(?: (?:in )?this innings)?[ ?.]*$/.test(
      q,
    )
  ) {
    return (
      b.wickets +
      (b.wickets === 1 ? " wicket" : " wickets") +
      " down after " +
      b.overs +
      " overs."
    );
  }
  const fastest = s
    .filter((v) => v.balls)
    .sort((a, c) => c.runs / c.balls - a.runs / a.balls)[0];
  const boundaries = (v) => v.fours + " fours and " + v.sixes + " sixes";
  if (
    !player &&
    /\b(?:by|for|did|has) [a-z]+ (?:score|hit|make|in|this|today)|\b(?:by|for) (?!india|australia|the|this)[a-z]+[? .]*$/.test(
      q,
    )
  )
    return refusal;
  if (player && /boundar|sixes|fours/.test(q))
    return player.name + " has " + boundaries(player) + ".";
  if (player && /runs|score|strike rate/.test(q))
    return (
      player.name +
      " has " +
      player.runs +
      " off " +
      player.balls +
      " balls" +
      (player.balls
        ? ", strike rate " + ((100 * player.runs) / player.balls).toFixed(2)
        : "") +
      "."
    );
  if (/(?:did|has) [a-z]+ (?:hit|score|make)/.test(q)) return refusal;
  const answers = {
    top:
      s
        .filter((v) => v.runs === s[0].runs)
        .map((v) => v.name + " (" + v.runs + " off " + v.balls + ")")
        .join(", ") +
      (wholeMatch
        ? " · highest score this match."
        : " · highest score this innings."),
    score:
      ["India", "Australia"][b.team] +
      " are " +
      b.score +
      "/" +
      b.wickets +
      " after " +
      b.overs +
      " overs.",
    strike: fastest
      ? fastest.name +
        " leads at " +
        ((100 * fastest.runs) / fastest.balls).toFixed(2) +
        " runs per 100 balls."
      : refusal,
    rate: "Current run rate is " + b.rate + " per over.",
    required:
      b.target && !b.end
        ? "Required run rate is " +
          (((b.target - b.score) * 6) / (120 - b.legal)).toFixed(2) +
          "."
        : "There is no active chase.",
    last: b.bowler + " to " + b.batter + ". " + b.lines[0],
    boundaries:
      "This innings has " +
      boundaries({
        fours: s.reduce((n, v) => n + v.fours, 0),
        sixes: s.reduce((n, v) => n + v.sixes, 0),
      }) +
      ".",
    target: b.target
      ? "Target " +
        b.target +
        ". " +
        Math.max(0, b.target - b.score) +
        " runs short of the target."
      : "No target yet.",
    batting: b.end
      ? "The innings has ended."
      : b.striker + " and " + b.nonStriker + " are batting.",
    dots:
      balls.filter((v) => !v.runs && !v.wicket).length +
      " scoreless non-wicket deliveries.",
    expensive: best
      ? "Over " + best.over + " cost " + best.overRuns + " runs."
      : "No completed overs yet.",
    recent:
      recent.length === 3
        ? recent.reduce((n, v) => n + v.overRuns, 0) +
          " runs in the last three completed overs."
        : "Fewer than three completed overs.",
    conceded: most.name + " has conceded " + most.runs + " runs.",
    partnership:
      partnership + " runs since the start of the innings or last wicket.",
    unknown: refusal,
  };
  const intent = [
    "expensive",
    "conceded",
    "recent",
    "required",
    "strike",
    ...Object.keys(patterns),
  ].find((k) => patterns[k].test(q));
  const selected = await choose(
    "Classify current cricket innings question. Use unknown for unsupported questions, forecasts and external facts.",
    question,
    Object.keys(answers),
  );
  // A classifier cannot override unambiguous requests for a stored statistic.
  if (
    wholeMatch ||
    /^(?:who(?:'s| is) (?:the )?)?(?:top scorer|leading scorer|highest scorer)[ ?.]*$/.test(
      q,
    )
  )
    return answers.top;
  return answers[selected ?? intent] || refusal;
}
