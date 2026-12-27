function stats(line) {
  return Object.fromEntries(
    (line?.statistics?.categories || []).flatMap((c) =>
      c.stats.map((s) => [s.name, s.value]),
    ),
  );
}
export function detail(data) {
  const game = data.header.competitions[0];
  const innings = [];
  for (const side of game.competitors) {
    for (const l of side.linescores || []) {
      if (!l.isBatting) continue;
      const batting = [],
        bowling = [],
        remaining = [];
      for (const squad of data.rosters || []) {
        for (const p of squad.roster || []) {
          const row = p.linescores?.find((v) => v.period === l.period);
          const s = stats(row),
            name = p.athlete?.displayName || p.athlete?.name;
          if (squad.team.id === side.team.id) {
            if (+s.batted)
              batting.push({
                name,
                order: +s.battingPosition,
                out:
                  row.linescores?.[0]?.statistics?.batting?.outDetails
                    ?.shortText ||
                  (+s.outs ? s.dismissalCard || "out" : "not out"),
                runs: s.runs,
                balls: s.ballsFaced,
                fours: s.fours,
                sixes: s.sixes,
                sr: s.strikeRate,
              });
            else if (p.starter) remaining.push(name);
          } else if (+s.bowled || +s.balls)
            bowling.push({
              name,
              order: +s.bowlingPosition,
              overs: s.overs,
              maidens: s.maidens,
              runs: s.conceded,
              wickets: s.wickets,
              economy: s.economyRate,
              wide: s.wides,
              nb: s.noballs,
            });
        }
      }
      const order = (a, b) => a.order - b.order;
      const s = stats(l);
      innings.push({
        period: l.period,
        name: side.team.displayName || side.team.name,
        runs: l.runs,
        wickets: l.wickets,
        overs: l.overs,
        extras: s.extras,
        falls: (l.fow || [])
          .filter((f) => f.fowType === "out")
          .map((f) => ({
            runs: f.runs,
            wicket: f.wicketNumber,
            over: f.wicketOver,
            name: f.athlete?.displayName,
          })),
        stands: (l.partnerships || []).map((p) => ({
          name:
            (p.batsmen || [])
              .map((b) => b.athlete?.displayName || b.athlete?.name)
              .filter(Boolean)
              .join(" & ") || p.wicketName + " wicket",
          runs: p.runs,
        })),
        rate: s.runRate,
        batting: batting.sort(order),
        bowling: bowling.sort(order),
        remaining,
      });
    }
  }
  const balls = Object.values(game.commentaries || {})
    .filter((v) => v.over && v.innings)
    .sort((a, b) => b.sequence - a.sequence)
    .map((v) => ({
      period: v.period,
      ball: v.over.actual ?? v.over.overs,
      score: v.innings.runs + "/" + v.innings.wickets,
      result: v.dismissal?.dismissal ? "W" : v.scoreValue,
      title: v.shortText,
      text: v.text,
      team: v.team?.abbreviation,
    }));
  return {
    innings: innings.sort((a, b) => a.period - b.period),
    balls,
    state: game.status?.type?.state,
    status: [game.status?.type?.description, game.status?.summary]
      .filter(Boolean)
      .join(" · "),
    toss: data.notes?.find((n) => n.type === "toss")?.text,
    updated: Date.now(),
  };
}
const cache = new Map();
export async function matchDetail(req, res) {
  const { league, id } = req.params;
  if (![league, id].every((v) => /^\d{1,10}$/.test(v)))
    return res.sendStatus(400);
  const key = league + "/" + id;
  let item = cache.get(key);
  if (!item || Date.now() > item.expiry) {
    if (cache.size >= 150) cache.delete(cache.keys().next().value);
    const pending = fetch(
      "https://site.api.espn.com/apis/site/v2/sports/cricket/" +
        league +
        "/summary?event=" +
        id,
      { signal: AbortSignal.timeout(8500) },
    ).then(async (r) => {
      if (!r.ok) throw Error();
      const data = await r.json();
      if (String(data.header.id) !== id) throw Error();
      return detail(data);
    });
    item = { pending, expiry: Date.now() + 30000 };
    cache.set(key, item);
  }
  try {
    const value = await item.pending;
    res.json(value);
  } catch {
    res.status(503).json({ error: "Match details unavailable" });
  }
}
