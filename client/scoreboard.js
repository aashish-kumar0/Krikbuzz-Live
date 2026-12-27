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
  if (view === "feed") {
    const feed = $("feed"),
      tail = Number(feed.dataset.seq || 0);
    if (b.innings !== Number(feed.dataset.innings) || tail > b.seq || !tail) {
      feed.innerHTML = balls.slice().reverse().map(entry).join("");
    } else if (b.seq > tail) {
      const pos = feed.scrollTop,
        height = feed.scrollHeight;
      feed.insertAdjacentHTML(
        "afterbegin",
        balls
          .filter((v) => v.seq > tail)
          .reverse()
          .map(entry)
          .join(""),
      );
      if (pos > 5) feed.scrollTop = pos + feed.scrollHeight - height;
    }
    feed.dataset.seq = b.seq;
    feed.dataset.innings = b.innings;
  }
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
