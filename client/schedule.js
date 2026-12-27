import { $ } from "./dom.js";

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
const matches = series
  .flatMap(([name, format, rows]) =>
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
  )
  .sort((a, b) => a.date.localeCompare(b.date));
const favorites = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem("fixture-stars") || "[]"))
    favorites.add(id);
} catch {
  /* Private browsing */
}
const seriesFilter = $("series"),
  format = $("format"),
  saved = $("saved"),
  dialog = $("schedule");
seriesFilter.add(new Option("All series", ""));
for (const [name] of series) seriesFilter.add(new Option(name, name));
function upcoming() {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kolkata",
  });
  return matches.filter((m) => m.date >= today);
}
function card(m) {
  return `<span class="fixture-info"><small><em>${m.format}</em> ${m.label} · ${m.city}</small><b>${m.teams}</b><small>${m.name} · Match ${m.n}</small></span>`;
}
function calendar(m) {
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const end = new Date(m.date);
  end.setUTCDate(end.getUTCDate() + (m.format === "Test" ? 5 : 1));
  const data = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Krikbuzz//Fixtures//EN",
    "BEGIN:VEVENT",
    "UID:" + m.id + "@krikbuzz-live-india.vercel.app",
    "DTSTAMP:" + stamp(new Date()),
    "DTSTART;VALUE=DATE:" + m.date.replaceAll("-", ""),
    "DTEND;VALUE=DATE:" + stamp(end).slice(0, 8),
    "SUMMARY:" + m.teams + " - " + m.format + " " + m.n,
    "LOCATION:" + m.city,
    "DESCRIPTION:" + m.name,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(data);
}
function draw() {
  const only = saved.getAttribute("aria-pressed") === "true";
  const list = (only ? matches : upcoming()).filter(
    (m) =>
      (!only || favorites.has(m.id)) &&
      (!format.value || format.value === m.format) &&
      (!seriesFilter.value || seriesFilter.value === m.name),
  );
  $("fixtures").innerHTML =
    list
      .map(
        (m) =>
          `<div class="fixture-item">${card(m)}<div><button data-star="${m.id}" aria-label="Save ${m.teams} ${m.label}" aria-pressed="${favorites.has(m.id)}">${favorites.has(m.id) ? "★ Saved" : "☆ Save"}</button><a href="${calendar(m)}" download="${m.id}.ics">+ Calendar</a></div></div>`,
      )
      .join("") || "<p>No matches in this selection.</p>";
}
function open(name = "") {
  seriesFilter.value = name;
  format.value = "";
  saved.setAttribute("aria-pressed", "false");
  draw();
  dialog.showModal();
  $("fixtures").scrollTop = 0;
}
function rail() {
  const list = upcoming();
  $("rail").innerHTML =
    list
      .slice(0, 8)
      .map((m) => `<button data-series="${m.name}">${card(m)}</button>`)
      .join("") ||
    '<a href="https://www.cricbuzz.com/cricket-schedule/upcoming-series/all">See the latest fixtures on Cricbuzz ↗</a>';
}
rail();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) rail();
});
$("rail").onclick = (e) => {
  const el = e.target.closest("button");
  if (el) open(el.dataset.series);
};
$("browse").onclick = () => open();
$("dismiss").onclick = () => dialog.close();
seriesFilter.onchange = format.onchange = draw;
saved.onclick = () => {
  saved.setAttribute(
    "aria-pressed",
    String(saved.getAttribute("aria-pressed") !== "true"),
  );
  draw();
};
$("fixtures").onclick = (e) => {
  const id = e.target.dataset.star;
  if (!id) return;
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  try {
    localStorage.setItem("fixture-stars", JSON.stringify([...favorites]));
  } catch {
    /* Keep in memory */
  }
  draw();
  ($("fixtures").querySelector('[data-star="' + id + '"]') || saved).focus({
    preventScroll: true,
  });
};
const strip = $("rail");
function updateArrows() {
  $("prevFixture").disabled = strip.scrollLeft < 1;
  $("nextFixture").disabled =
    strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
}
$("prevFixture").onclick = () => strip.scrollBy({ left: -strip.clientWidth });
$("nextFixture").onclick = () => strip.scrollBy({ left: strip.clientWidth });
strip.onscroll = updateArrows;
new ResizeObserver(updateArrows).observe(strip);
updateArrows();
