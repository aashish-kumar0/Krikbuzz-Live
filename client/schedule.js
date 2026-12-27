import { selectMatch } from "./real-match.js";
import { $, esc } from "./dom.js";

// Venue-local dates, from the linked Cricbuzz schedule and ICC home-season release.
const series = [
  [
    "Big Bash League",
    "T20",
    [
      ["2026-12-28", "Brisbane Heat", "Adelaide Strikers", "Brisbane", 15],
      ["2026-12-29", "Hobart Hurricanes", "Melbourne Stars", "Hobart", 16],
      ["2026-12-30", "Perth Scorchers", "Sydney Thunder", "Perth", 17],
      ["2026-12-31", "Adelaide Strikers", "Melbourne Stars", "Adelaide", 18],
    ],
  ],
  [
    "India Women in South Africa",
    "T20I",
    [
      ["2026-12-29", "South Africa W", "India W", "Potchefstroom", 2],
      ["2026-12-30", "South Africa W", "India W", "Potchefstroom", 3],
    ],
  ],
  [
    "Zimbabwe in India",
    "ODI",
    ["Kolkata", "Hyderabad", "Mumbai"].map((city, i) => [
      "2027-01-0" + (3 + i * 3),
      "India",
      "Zimbabwe",
      city,
      i + 1,
    ]),
  ],
  [
    "Border-Gavaskar Trophy",
    "Test",
    ["01-21", "01-29", "02-11", "02-19", "02-27"].map((date, i) => [
      "2027-" + date,
      "India",
      "Australia",
      ["Nagpur", "Chennai", "Guwahati", "Ranchi", "Ahmedabad"][i],
      i + 1,
    ]),
  ],
];
const curated = series.flatMap(([name, format, rows]) =>
  rows.map(([date, a, b, city, n]) => ({
    name,
    format,
    date,
    city,
    n,
    teams: a + " vs " + b,
    id: date + "-" + format + "-" + n,
    label: new Date(date).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }),
  })),
);
const sections = {
  in: "Live",
  pre: "Upcoming",
  post: "Results",
  series: "Tournaments",
};
const strip = $("rail"),
  dialog = $("schedule"),
  filter = $("series"),
  format = $("format"),
  saved = $("saved");
const zone = "Asia/Kolkata";
const localDay = (d) =>
  new Date(d).toLocaleDateString("sv-SE", { timeZone: zone });
const attr = (s) => esc(s).replaceAll('"', "&quot;");
const store = new Map();
let favorites = new Set(),
  current = "pre",
  picked = false,
  matches = [],
  active = [],
  busy = false;
try {
  favorites = new Set(
    JSON.parse(localStorage.getItem("fixture-stars") || "[]"),
  );
  for (const m of JSON.parse(localStorage.getItem("saved-games") || "[]"))
    store.set(m.id, m);
} catch {
  /* Optional local storage */
}
function save() {
  try {
    localStorage.setItem("fixture-stars", JSON.stringify([...favorites]));
    localStorage.setItem(
      "saved-games",
      JSON.stringify([...store.values()].filter((m) => favorites.has(m.id))),
    );
  } catch {
    /* Keep selections in memory */
  }
}
function card(m) {
  const scores = (m.scores || [])
    .map(([team, score]) => esc(team + " " + score))
    .join(" · ");
  return `<span class="fixture-info"><small><em>${esc(m.format)}</em> ${esc(m.label)}</small><b>${esc(m.teams)}</b>${scores ? `<strong>${scores}</strong>` : ""}<small>${esc(m.name)} · ${esc(m.title || "Match " + m.n)}</small><span class="detail">${esc(m.state === "pre" ? m.city || m.summary : m.summary)}${m.start ? "" : " · Curated"}</span></span>`;
}
function calendar(m) {
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const end = new Date(m.date);
  end.setUTCDate(end.getUTCDate() + (m.format === "Test" ? 5 : 1));
  const clean = (s) =>
    String(s)
      .replace(/[\r\n]/g, " ")
      .replace(/[\\,;]/g, "\\$&");
  const data = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Krikbuzz//Fixtures//EN",
    "BEGIN:VEVENT",
    "UID:" + clean(m.id) + "@krikbuzz-live-india.vercel.app",
    "DTSTAMP:" + stamp(new Date()),
    ...(m.start
      ? ["DTSTART:" + stamp(new Date(m.start))]
      : [
          "DTSTART;VALUE=DATE:" + m.date.replaceAll("-", ""),
          "DTEND;VALUE=DATE:" + stamp(end).slice(0, 8),
        ]),
    "SUMMARY:" + clean(m.teams + " - " + m.format),
    "LOCATION:" + clean(m.city),
    "DESCRIPTION:" + clean(m.name),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(data);
}
function draw() {
  const only = saved.getAttribute("aria-pressed") === "true";
  const list = (
    only ? [...store.values()].filter((m) => favorites.has(m.id)) : matches
  ).filter(
    (m) =>
      (!format.value || m.format === format.value) &&
      (!filter.value || filter.value === m.name),
  );
  $("fixtures").innerHTML =
    list
      .map(
        (m) =>
          `<div class="fixture-item"><button class="openFixture" data-match="${attr(m.id)}">${card(m)}</button><div><button data-star="${attr(m.id)}" aria-pressed="${favorites.has(m.id)}">${favorites.has(m.id) ? "★ Saved" : "☆ Save"}</button>${m.state === "pre" ? `<a href="${calendar(m)}" download="${attr(m.id)}.ics">+ Calendar</a>` : ""}</div></div>`,
      )
      .join("") || "<p>No matches in this selection.</p>";
}
function open(name = "") {
  filter.value = name;
  format.value = "";
  saved.setAttribute("aria-pressed", "false");
  draw();
  dialog.showModal();
  $("fixtures").scrollTop = 0;
}
function options(el, values, label) {
  const before = el.value;
  el.replaceChildren(
    new Option(label, ""),
    ...[...new Set(values)].sort().map((v) => new Option(v, v)),
  );
  el.value = before;
  if (el.selectedIndex < 0) el.selectedIndex = 0;
}
function rail() {
  const groups = [...new Set(matches.map((m) => m.name))];
  $("sections").innerHTML = Object.entries(sections)
    .map(
      ([id, label]) =>
        `<button data-section="${id}" aria-pressed="${id === current}">${label} ${id === "series" ? groups.length : matches.filter((m) => m.state === id).length}</button>`,
    )
    .join("");
  active =
    current === "series"
      ? groups.map((name) => matches.find((m) => m.name === name))
      : matches.filter((m) => m.state === current);
  strip.innerHTML =
    active
      .map(
        (m, i) =>
          `<button data-index="${i}">${current === "series" ? `<span class="fixture-info"><small>Series &amp; tournaments</small><b>${esc(m.name)}</b><small>${matches.filter((v) => v.name === m.name).length} listed · View matches →</small></span>` : card(m)}</button>`,
      )
      .join("") || "<p>No matches available in this section.</p>";
  updateArrows();
}
$("sections").onclick = (e) => {
  if (!e.target.dataset.section) return;
  picked = true;
  current = e.target.dataset.section;
  rail();
  strip.scrollLeft = 0;
};
strip.onclick = (e) => {
  const btn = e.target.closest("button");
  if (btn) {
    const m = active[btn.dataset.index];
    if (current === "series") open(m.name);
    else selectMatch(m);
  }
};
$("browse").onclick = () => open();
$("dismiss").onclick = () => dialog.close();
filter.onchange = format.onchange = draw;
saved.onclick = () => {
  saved.setAttribute(
    "aria-pressed",
    String(saved.getAttribute("aria-pressed") !== "true"),
  );
  draw();
};
$("fixtures").onclick = (e) => {
  const game = e.target.closest("[data-match]");
  if (game) {
    dialog.close();
    selectMatch(store.get(game.dataset.match));
    return;
  }
  const id = e.target.dataset.star;
  if (!id) return;
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  save();
  draw();
  (
    [...$("fixtures").querySelectorAll("[data-star]")].find(
      (el) => el.dataset.star === id,
    ) || saved
  ).focus({ preventScroll: true });
};
function updateArrows() {
  $("prevFixture").disabled = strip.scrollLeft < 1;
  $("nextFixture").disabled =
    strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
}
$("prevFixture").onclick = () => strip.scrollBy({ left: -strip.clientWidth });
$("nextFixture").onclick = () => strip.scrollBy({ left: strip.clientWidth });
strip.onscroll = updateArrows;
new ResizeObserver(updateArrows).observe(strip);
const pages = {};
function render() {
  const today = localDay(Date.now());
  const map = new Map();
  for (const m of [
    ...(pages.schedule?.matches || []),
    ...(pages.scores?.matches || []),
  ]) {
    const date = localDay(m.start);
    if (m.state === "pre" && date < today) continue;
    const label =
      new Date(m.start).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: zone,
      }) + " IST";
    map.set(m.id, { ...m, date, label });
  }
  for (const m of curated) {
    const item = { ...m, state: "pre" };
    if (
      m.date >= today &&
      (!pages.schedule || m.date > localDay(Date.now() + 7 * 86400000))
    )
      map.set(m.id, item);
    if (!store.has(m.id)) store.set(m.id, item);
  }
  matches = [...map.values()].sort(
    (a, b) =>
      ["in", "pre", "post"].indexOf(a.state) -
        ["in", "pre", "post"].indexOf(b.state) ||
      (a.start || a.date).localeCompare(b.start || b.date) *
        (a.state === "post" ? -1 : 1),
  );
  for (const m of matches) store.set(m.id, m);
  save();
  if (!picked) current = matches.some((m) => m.state === "in") ? "in" : "pre";
  const all = [
    ...matches,
    ...[...store.values()].filter((m) => favorites.has(m.id)),
  ];
  options(
    filter,
    all.map((m) => m.name),
    "All series",
  );
  options(
    format,
    all.map((m) => m.format),
    "All formats",
  );
  rail();
  if (dialog.open) draw();
}
async function refresh() {
  if (busy || document.hidden) return;
  busy = true;
  try {
    await Promise.all(
      ["scores", "schedule"].map(async (key) => {
        if (
          key === "schedule" &&
          pages.schedule &&
          !pages.schedule.partial &&
          !pages.schedule.stale &&
          Date.now() - pages.schedule.updated < 900000
        )
          return;
        try {
          const r = await fetch("/api/cricket/" + key, {
            signal: AbortSignal.timeout(9000),
          });
          if (!r.ok) throw Error();
          pages[key] = await r.json();
        } catch {
          if (pages[key]) pages[key].stale = true;
        }
      }),
    );
    const s = pages.scores;
    $("fresh").textContent =
      (s
        ? "ESPN · " +
          (s.stale ? "Last known scores" : "Scores checked") +
          " " +
          new Date(s.updated).toLocaleTimeString()
        : "Live feed unavailable") +
      (!pages.schedule || pages.schedule.partial || pages.schedule.stale
        ? " · Limited schedule"
        : " · 7-day fixture feed");
    render();
  } finally {
    busy = false;
  }
}
render();
refresh();
setInterval(refresh, 60000);
document.addEventListener("visibilitychange", refresh);
