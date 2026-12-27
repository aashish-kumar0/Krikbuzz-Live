import { $, esc } from "./dom.js";
let match, data, tab, period, error, timer, controller;
// Keep ESPN's formatting out of plain-text fields and escape the result.
const clean = (v) => esc(String(v ?? "–")
  .replace(/<\/?(?:br|p)\b[^>]*>/gi, " ")
  .replace(/<\/?[a-z][^>]*>/gi, "")
  .replaceAll("&dagger;", "†").replaceAll("&amp;", "&").replaceAll("&nbsp;", " ")
  .replaceAll("&#39;", "'").replaceAll("&quot;", '"'));
const total = (i) =>
  clean(i.runs) +
  "/" +
  clean(i.wickets) +
  " <small>(" +
  clean(i.overs) +
  " ov)</small>";
function table(label, rows, fields) {
  if (!rows.length) return "<p>" + label + " figures unavailable.</p>";
  return (
    '<div class="real-table"><table><thead><tr><th>' +
    label +
    "</th>" +
    Object.keys(fields)
      .map((k) => "<th>" + k + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (p) =>
          "<tr><td>" +
          clean(p.name) +
          (p.out ? "<small>" + clean(p.out) + "</small>" : "") +
          "</td>" +
          Object.values(fields)
            .map((k) => "<td>" + clean(p[k]) + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function scorecard(i) {
  return (
    table("Batting", i.batting, {
      R: "runs",
      B: "balls",
      "4s": "fours",
      "6s": "sixes",
      SR: "sr",
    }) +
    `<div class="real-total"><span>Extras ${clean(i.extras)}</span><b>Total ${total(i)}</b><span>RR ${clean(i.rate)}</span></div>` +
    (i.remaining.length
      ? "<p>Did not bat · " + clean(i.remaining.join(", ")) + "</p>"
      : "") +
    (i.falls?.length
      ? "<h2>Fall of wickets</h2><p>" +
        i.falls
          .map(
            (f) =>
              `<b>${clean(f.runs)}/${clean(f.wicket)}</b> ${clean(f.name)} (${clean(f.over)} ov)`,
          )
          .join(" · ") +
        "</p>"
      : "") +
    table("Bowling", i.bowling, {
      O: "overs",
      M: "maidens",
      R: "runs",
      W: "wickets",
      Econ: "economy",
      WD: "wide",
      NB: "nb",
    })
  );
}
function bars(label, rows, key, color) {
  const sorted = rows
    .filter((p) => Number.isFinite(+p[key]))
    .sort((a, b) => b[key] - a[key]);
  const peak = Math.max(1, ...sorted.map((p) => +p[key]));
  return (
    "<h2>" +
    label +
    "</h2>" +
    (sorted
      .map(
        (p) =>
          `<div class="real-bar"><span>${clean(p.name)}</span><svg aria-hidden="true"><rect width="${(100 * p[key]) / peak}%" height="13" rx="4" fill="${color}"/></svg><b>${clean(p[key])}</b></div>`,
      )
      .join("") || "<p>No figures available yet.</p>")
  );
}
function commentary() {
  if (!data.balls.length)
    return "<p>ESPN has no delivery commentary for this match yet.</p>";
  return (
    "<p>Latest " +
    data.balls.length +
    " deliveries · ESPNcricinfo</p>" +
    data.balls
      .map(
        (v) =>
          `<article class="entry"><time>${clean(v.ball)}</time><span class="ball ${v.result === "W" ? "out" : +v.result === 4 ? "four" : +v.result === 6 ? "six" : ""}">${clean(v.result)}</span><div><b>${clean(v.title)}</b><small>${clean(v.team)} · ${clean(v.score)}</small><p>${clean(v.text || "")}</p></div></article>`,
      )
      .join("")
  );
}
function render() {
  const list = data?.innings || [],
    state = data?.state || match.state;
  const i = list.find((v) => v.period === period) || list.at(-1);
  const status = data?.status || match.summary || match.label;
  $("realHero").innerHTML =
    `<small>${{ in: "IN PROGRESS", pre: "UPCOMING", post: "RESULT" }[state] || "MATCH"} · ${clean(match.format)} · ${clean(match.name)}</small><h1>${clean(match.teams)}</h1><div class="real-totals">${list.map((v) => `<b>${clean(v.name)} ${total(v)}</b>`).join("") || match.scores?.map((v) => clean(v.join(" "))).join(" · ") || ""}</div><p>${clean(status)}</p><small>${clean([match.title, match.city, match.label, data?.toss].filter(Boolean).join(" · "))}</small>`;
  for (const btn of $("realTabs").querySelectorAll("[data-tab]")) {
    btn.classList.toggle("active", btn.dataset.tab === tab);
    btn.setAttribute("aria-pressed", String(btn.dataset.tab === tab));
  }
  $("realInnings").innerHTML =
    tab === "Commentary"
      ? ""
      : list
          .map(
            (v, k) =>
              `<button data-innings="${k}" aria-pressed="${i === v}">${clean(v.name)} · Inn ${clean(v.period)}</button>`,
          )
          .join("");
  const body = $("realBody"),
    pos = body.scrollTop;
  let html;
  if (state === "pre" && !list.length)
    html =
      "<h2>Match preview</h2><p>Scorecards, commentary and charts will appear as play begins and coverage becomes available.</p>";
  else if (!data) html = error ? "" : "<p>Loading match details…</p>";
  else if (tab === "Commentary") html = commentary();
  else if (!i)
    html = "<p>ESPN has not published innings figures for this match.</p>";
  else if (tab === "Scorecard") html = scorecard(i);
  else
    html =
      bars("Runs by batter", i.batting, "runs", "#1474ce") +
      (i.stands?.length
        ? bars("Partnerships", i.stands, "runs", "#9760bb")
        : "") +
      bars("Wickets by bowler", i.bowling, "wickets", "#dd4259") +
      bars("Runs conceded", i.bowling, "runs", "#008678");
  body.innerHTML =
    (error
      ? '<p>Could not refresh match details. <button id="realRetry">Retry</button></p>'
      : "") +
    (data
      ? `<small>ESPN · Checked ${new Date(data.updated).toLocaleTimeString()}</small>`
      : "") +
    html;
  body.scrollTop = pos;
}
async function update() {
  clearTimeout(timer);
  if (!match?.league || !/^espn-\d+$/.test(match.id)) return;
  controller?.abort();
  const job = (controller = new AbortController());
  try {
    const res = await fetch(
      "/api/cricket/match/" +
        encodeURIComponent(match.league) +
        "/" +
        match.id.slice(5),
      { signal: job.signal },
    );
    if (!res.ok) throw Error();
    const next = await res.json();
    if (job.signal.aborted) return;
    data = next;
    error = false;
  } catch {
    if (job.signal.aborted) return;
    error = true;
  }
  render();
  if (data?.state !== "post" || error) timer = setTimeout(update, 45000);
}
export function selectMatch(m) {
  clearTimeout(timer);
  controller?.abort();
  match = m;
  data = undefined;
  period = undefined;
  error = false;
  tab = "Scorecard";
  $("simulation").hidden = true;
  $("realMatch").hidden = false;
  document.title = m.teams + " · Krikbuzz Live";
  render();
  $("realBody").scrollTop = 0;
  $("realHero").focus({ preventScroll: true });
  $("realMatch").scrollIntoView({ block: "start" });
  update();
}
$("realTabs").onclick = (e) => {
  if (!e.target.dataset.tab) return;
  tab = e.target.dataset.tab;
  render();
  $("realBody").scrollTop = 0;
};
$("realInnings").onclick = (e) => {
  const v = data?.innings[e.target.dataset.innings];
  if (!v) return;
  period = v.period;
  render();
  $("realBody").scrollTop = 0;
};
$("realBody").onclick = (e) => {
  if (e.target.id === "realRetry") update();
};
$("backDemo").onclick = () => {
  clearTimeout(timer);
  controller?.abort();
  match = null;
  $("realMatch").hidden = true;
  $("simulation").hidden = false;
  document.title = "Krikbuzz Live · India v Australia";
  $("simulation").scrollIntoView();
};
