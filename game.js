const teams = [
  "Shubman Gill|Abhishek Sharma|Suryakumar Yadav|Tilak Varma|Hardik Pandya|Rinku Singh|Axar Patel|Kuldeep Yadav|Arshdeep Singh|Jasprit Bumrah|Varun Chakravarthy",
  "Travis Head|Mitchell Marsh|Josh Inglis|Glenn Maxwell|Tim David|Marcus Stoinis|Pat Cummins|Mitchell Starc|Adam Zampa|Josh Hazlewood|Nathan Ellis",
].map((s) => s.split("|"));
export const buckets = ["0-5", "6-10", "11+"];
export const points = (r, b) =>
  [10, 3, 0][Math.abs(buckets.indexOf(b) - (r <= 5 ? 0 : r <= 10 ? 1 : 2))];
export function delivery(prev, outcome) {
  const fresh = !prev || prev.end;
  const innings = fresh ? (prev?.innings || 0) + 1 : prev.innings;
  const team = (innings - 1) % 2;
  const target = team ? (fresh ? prev.score + 1 : prev.target) : null;
  const p = fresh ? { legal: 0, score: 0, wickets: 0, a: 0, b: 1 } : prev;
  const over = Math.floor(p.legal / 6) + 1;
  const x =
    outcome ??
    [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2, 2, 4, 4, 4, 6, "W", "Wd", "Nb"][
      Math.floor(Math.random() * 22)
    ];
  const extra = x === "Wd" || x === "Nb",
    wicket = x === "W",
    runs = Number(x) || (extra ? 1 : 0);
  const legal = p.legal + Number(!extra),
    score = p.score + runs,
    wickets = p.wickets + Number(wicket);
  const complete = !extra && legal % 6 === 0;
  const end = legal === 120 || wickets === 10 || (!!target && score >= target);
  let { a, b } = p;
  if (wicket && wickets < 10) a = wickets + 1;
  if (!extra && runs % 2) [a, b] = [b, a];
  if (complete) [a, b] = [b, a];
  const batter = teams[team][p.a],
    bowler = teams[1 - team][6 + ((over - 1) % 5)];
  const lines = {
    0: ["No run.", "A dot ball."],
    1: ["A single taken.", "One more to the total."],
    2: ["Two runs added.", "They pick up a pair."],
    4: ["FOUR! All the way to the rope.", "Four runs for " + batter + "!"],
    6: ["SIX! Over the rope.", "Six runs for " + batter + "!"],
    W: [
      "OUT! " + bowler + " takes the wicket.",
      "Wicket! " + batter + " departs.",
    ],
    Wd: ["Wide. One extra."],
    Nb: ["No ball. One extra."],
  }[x];
  return {
    type: "ball",
    seq: (prev?.seq || 0) + 1,
    innings,
    team,
    target,
    over,
    ball: (p.legal % 6) + 1,
    legal,
    overs: Math.floor(legal / 6) + "." + (legal % 6),
    score,
    wickets,
    rate: legal ? ((score * 6) / legal).toFixed(2) : "0.00",
    runs,
    extra,
    wicket,
    outcome: x,
    overRuns: (p.over === over ? p.overRuns : 0) + runs,
    complete,
    end,
    a,
    b,
    batter,
    partner: teams[team][p.b],
    striker: teams[team][a],
    nonStriker: teams[team][b],
    bowler,
    lines,
    commentary: lines[0],
    time: Date.now(),
  };
}
export function next(b) {
  return b.end || b.over === 20
    ? { innings: b.innings + 1, over: 1 }
    : { innings: b.innings, over: b.over + 1 };
}
export function stats(balls) {
  const map = new Map();
  for (const b of balls) {
    for (const n of [b.batter, b.partner])
      if (!map.has(n))
        map.set(n, { name: n, runs: 0, balls: 0, fours: 0, sixes: 0 });
    let s = map.get(b.batter);
    if (!b.extra) {
      s.balls++;
      s.runs += b.runs;
      if (b.runs === 4) s.fours++;
      if (b.runs === 6) s.sixes++;
      if (b.wicket) s.out = true;
    }
  }
  return [...map.values()];
}
