import { $, esc } from "./dom.js";
import { analysis, stats } from "../game.js";
function dot(b) {
  return (
    '<span class="ball ' +
    ({ 4: "four", 6: "six", W: "out" }[b.outcome] || "") +
    '">' +
    b.outcome +
    "</span>"
  );
}
export function scoreboard(balls) {
  const b = balls.at(-1);
  if (!b) return;

  crease(balls, b);
  const teams = [
    '<span class="flag ind"></span>India',
    '<span class="flag aus"></span>Australia',
  ];
  const status = b.end
    ? b.target
      ? b.score >= b.target
        ? "Australia win"
        : b.score === b.target - 1
          ? "Match tied"
          : "India win"
      : "Innings break · Target " + (b.score + 1)
    : b.target
      ? "Australia need <b>" +
        (b.target - b.score) +
        "</b> from " +
        (120 - b.legal) +
        " balls"
      : "India batting · 1st innings";
  $("score").innerHTML =
    '<div class="teams">' +
    teams[b.team] +
    "<small>vs</small>" +
    teams[1 - b.team] +
    '</div><div class="line"><b class="big">' +
    b.score +
    "/" +
    b.wickets +
    "</b><span>" +
    b.overs +
    ' <small>/ 20 ov</small></span></div><div class="status">' +
    status +
    (b.nextFreeHit && !b.end ? " · Free hit" : "") +
    "</div>";
  const over = balls.filter((v) => v.over === b.over);
  $("over").innerHTML =
    "<strong>Over " +
    b.over +
    "</strong>" +
    over.map(dot).join("") +
    '<span class="ball blank"></span>'.repeat(
      6 - over.filter((v) => !v.extra).length,
    ) +
    '<b class="total">' +
    b.overRuns +
    ' runs</b><span class="rate">CRR <b>' +
    b.rate +
    "</b></span>";
}
const entry = (v) =>
  (v.complete || v.end
    ? '<div class="summary">' +
      (v.end ? "End of innings" : "End of over " + v.over) +
      "<span>" +
      v.overRuns +
      " runs &nbsp; · &nbsp; " +
      v.score +
      "/" +
      v.wickets +
      "</span></div>"
    : "") +
  '<article class="entry" data-seq="' +
  v.seq +
  '"><time>' +
  (v.over - 1) +
  "." +
  v.ball +
  "</time>" +
  dot(v) +
  "<div><b>" +
  v.bowler +
  " to " +
  v.batter +
  "</b><p>" +
  esc(v.commentary) +
  "</p></div></article>";
export function panel(balls, view) {
  const b = balls.at(-1);
  if (!b) return;
  if (view === "charts") charts(balls, b);
  if (view === "feed") commentary(balls, b);
  if (view !== "card") return;
  const { bowlers, falls, partnership, extras } = analysis(balls);
  $("card").innerHTML =
    "<table><tr><th>Batting</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>" +
    stats(balls)
      .map(
        (s) =>
          "<tr><td>" +
          s.name +
          (s.out ? " · out" : s.name === b.striker ? " *" : "") +
          "</td><td><b>" +
          s.runs +
          "</b></td><td>" +
          s.balls +
          "</td><td>" +
          s.fours +
          "</td><td>" +
          s.sixes +
          "</td><td>" +
          ((100 * s.runs) / (s.balls || 1)).toFixed(1) +
          "</td></tr>",
      )
      .join("") +
    "</table><p>Extras &nbsp; " +
    extras +
    "</p><table><tr><th>Bowling</th><th>O</th><th>R</th><th>W</th></tr>" +
    bowlers
      .map(
        (v) =>
          "<tr><td>" +
          esc(v.name) +
          "</td><td>" +
          Math.floor(v.legal / 6) +
          "." +
          (v.legal % 6) +
          "</td><td>" +
          v.runs +
          "</td><td>" +
          v.wickets +
          "</td></tr>",
      )
      .join("") +
    "</table><p>Partnership · " +
    partnership +
    ' runs</p><b>Fall of wickets</b><p class="muted">' +
    (falls.map(esc).join(" · ") || "No wickets yet") +
    "</p>";
}

function commentary(balls, b) {
  const list = $("deliveries"),
    period = $("period"),
    events = $("events"),
    latest = $("latest");
  const reset =
    Number(list.dataset.innings) !== b.innings ||
    Number(list.dataset.seq) > b.seq;
  if (reset) {
    period.length = 1;
    events.value = "";
    list.scrollTop = 0;
    list.dataset.innings = b.innings;
  }
  for (let i = period.length; i <= b.over; i++) {
    period.add(new Option("Over " + i, String(i)), 1);
  }

  function status() {
    const pending = balls.filter(
      (v) => v.seq > Number(list.dataset.seq),
    ).length;
    latest.disabled =
      !pending && !period.value && !events.value && list.scrollTop <= 5;
    latest.textContent = pending
      ? "↑ " + pending + " new"
      : latest.disabled
        ? "Latest"
        : "↑ Latest";
  }

  function render() {
    const selected = balls.filter(
      (v) =>
        (!period.value || v.over === Number(period.value)) &&
        (!events.value || events.value.includes(String(v.outcome))),
    );
    const rows = period.value || events.value ? selected : selected.slice(-12);
    list.innerHTML =
      rows.reverse().map(entry).join("") ||
      "<p>No " +
        events.selectedOptions[0].text.toLowerCase() +
        " in this selection yet.</p>";
    list.dataset.seq = b.seq;
    list.scrollTop = 0;
    status();
  }

  period.onchange = events.onchange = render;
  latest.onclick = () => {
    period.value = events.value = "";
    render();
    list.focus({ preventScroll: true });
  };
  list.onscroll = () => {
    if (
      list.scrollTop <= 5 &&
      !period.value &&
      Number(list.dataset.seq) < b.seq
    )
      render();
    else status();
  };
  // Hold the visible deliveries steady while browsing older commentary.
  if (reset || (!period.value && list.scrollTop <= 5)) render();
  else status();
}
function crease(balls, b) {
  const players = stats(balls);
  const pair = [b.striker, b.nonStriker]
    .map((name, i) => {
      const p = players.find((v) => v.name === name);
      return `<div><span>${esc(name)}${i ? "" : " *"}</span><b>${p?.runs || 0} <small>(${p?.balls || 0})</small></b></div>`;
    })
    .join("");
  const chase = b.target
    ? "Required " + (((b.target - b.score) * 6) / (120 - b.legal)).toFixed(2)
    : "Run rate " + b.rate;
  $("crease").innerHTML = b.end
    ? ""
    : `<div><small>AT THE CREASE</small><small>R (B)</small></div>${pair}<div><small>Partnership ${analysis(balls).partnership}</small><small>${chase}</small></div>`;
}
function charts(balls, b) {
  const overs = Array.from({ length: b.over }, (_, i) =>
    balls.filter((v) => v.over === i + 1),
  );
  const peak = Math.max(1, ...overs.map((o) => o.at(-1)?.overRuns || 0));
  const rows = overs
    .map((o, i) => {
      const runs = o.at(-1)?.overRuns || 0;
      const wickets = o.filter((v) => v.wicket).length;
      return `<div class="bar-row"><span>${i + 1}</span><svg width="100%" height="14" aria-hidden="true"><rect width="${(100 * runs) / peak}%" height="14" rx="4" fill="${wickets ? "#df4657" : "#1575ce"}"/></svg><b>${runs}${wickets ? " · " + wickets + "W" : ""}</b></div>`;
    })
    .reverse()
    .join("");
  const count = (n) => balls.filter((v) => v.batRuns === n).length;
  $("charts").innerHTML =
    `<h2>Runs per over</h2><p>${b.team ? "Australia" : "India"} · ${count(4)} fours · ${count(6)} sixes</p><div class="bar-row"><span>Ov</span><span>Red indicates a wicket</span><span>Runs</span></div>${rows}`;
}
