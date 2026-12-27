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
  const phase =
    over <= 6 ? "Powerplay" : over >= 16 ? "Death overs" : "Middle overs";
  const pressure = target && target - p.score > (120 - p.legal) * 1.8;
  const attacking = pressure || over >= 16 || (over <= 6 && p.wickets < 3);
  const outcomes = [
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    2,
    2,
    4,
    4,
    6,
    "W",
    "Wd",
    ...(attacking ? [4, 6, "W", 1] : [0, 1, 1, 2]),
  ];
  const rare = ["Nb", "Nb1", "Nb4", "Nb6", "B", "Lb", "Lb", "B"];
  const choices = Math.random() < 0.035 ? rare : outcomes;
  let x = outcome ?? choices[Math.floor(Math.random() * choices.length)];
  const freeHit = !!p.nextFreeHit;
  if (freeHit && x === "W") x = 0;
  const noBall = String(x).startsWith("Nb"),
    bye = x === "B" || x === "Lb";
  const extra = x === "Wd" || noBall,
    wicket = x === "W";
  const batRuns = noBall ? Number(String(x).slice(2)) : Number(x) || 0;
  const extraRuns = Number(extra || bye),
    runs = batRuns + extraRuns;
  const dismissal = wicket
    ? ["caught", "bowled", "lbw"][Math.floor(Math.random() * 3)]
    : null;
  const legal = p.legal + Number(!extra),
    score = p.score + runs,
    wickets = p.wickets + Number(wicket);
  const complete = !extra && legal % 6 === 0;
  const end = legal === 120 || wickets === 10 || (!!target && score >= target);
  let { a, b } = p;
  if (wicket && wickets < 10) a = wickets + 1;
  if ((batRuns + Number(bye)) % 2) [a, b] = [b, a];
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
    Nb: ["No ball. One extra and a free hit to come."],
    Nb1: ["No ball and a single. Two added."],
    Nb4: ["No ball and FOUR! Five added."],
    Nb6: ["SIX off a no ball! Seven added."],
    B: ["One bye. The batters change ends."],
    Lb: ["A leg bye. One added to the total."],
  }[x];
  if (wicket)
    lines.push(batter + " is out " + dismissal + " off " + bowler + ".");
  if (complete)
    lines.push(
      "Over " +
        over +
        " closes with " +
        ((p.over === over ? p.overRuns : 0) + runs) +
        " runs.",
    );
  if (!extra && !bye && !wicket && batRuns > 0)
    lines.push(
      batter +
        " adds " +
        batRuns +
        ". The score moves to " +
        score +
        "/" +
        wickets +
        ".",
    );
  return {
    phase,
    freeHit,
    nextFreeHit: noBall || (freeHit && extra),
    batRuns,
    extraRuns,
    dismissal,
    bye,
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
    commentary: lines[((prev?.seq || 0) + 1) % lines.length],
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
    const runs = b.batRuns ?? (b.extra ? 0 : b.runs);
    s.runs += runs;
    if (runs === 4) s.fours++;
    if (runs === 6) s.sixes++;
    if (!b.extra) {
      s.balls++;

      if (b.wicket) s.out = true;
    }
  }
  return [...map.values()];
}
export function analysis(balls) {
  const bowlers = new Map(),
    falls = [];
  let partnership = 0;
  for (const v of balls) {
    const s = bowlers.get(v.bowler) || {
      name: v.bowler,
      legal: 0,
      runs: 0,
      wickets: 0,
    };
    s.legal += Number(!v.extra);
    s.runs += v.bye ? 0 : v.runs;
    s.wickets += Number(v.wicket);
    bowlers.set(v.bowler, s);
    if (v.wicket) {
      falls.push(
        v.score + "–" + v.wickets + " (" + v.batter + ", " + v.overs + ")",
      );
      partnership = 0;
    } else partnership += v.runs;
  }
  return {
    bowlers: [...bowlers.values()],
    falls,
    partnership,
    extras: balls.reduce((n, v) => n + (v.extraRuns ?? Number(v.extra)), 0),
  };
}
