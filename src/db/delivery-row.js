export function deliveryRow(match, b) {
  return {
    match,
    seq: b.seq,
    innings: b.innings,
    ov: b.over,
    batter: b.batter,
    bowler: b.bowler,
    bat_runs: b.batRuns ?? (b.extra ? 0 : b.runs),
    extras: b.extraRuns ?? Number(b.extra),
    legal: !b.extra,
    wicket: b.wicket,
    created: b.time,
    snapshot: JSON.stringify(b),
  };
}
