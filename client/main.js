import { next } from "../game.js";
import "./schedule.js";
import { $, all, esc } from "./dom.js";
import { request as api, matchId } from "./api.ts";
import { follow } from "./live.ts";
import { alerts } from "./notifications.ts";
import { scoreboard, panel } from "./scoreboard.js";
import { setupQuestions } from "./questions.js";
let balls = [],
  session = null,
  points = 0,
  board = [],
  picks = [],
  messages = [],
  toast,
  view = "feed";
const last = () => balls.at(-1);
function notice(t) {
  clearTimeout(toast);
  $("notice").textContent = t;
  toast = setTimeout(() => ($("notice").textContent = ""), 3500);
}

function modal(html) {
  $("body").innerHTML = html;
  $("box").showModal();
}
$("close").onclick = () => $("box").close();
function setUser(s) {
  session = s?.user ? { user: s.user } : null;
  points = 0;
  $("account").textContent = s?.user.name || "Sign in";
  picks = [];
  loadPicks();
}
async function loadPicks() {
  if (session)
    try {
      const data = await api("/predictions");
      picks = data.picks;
      points = data.points;
    } catch (e) {
      notice(e.message);
    }
  predict();
}
function login(signup = false) {
  if (session) {
    modal(
      "<h2>" +
        esc(session.user.name) +
        "</h2><p>" +
        esc(session.user.email) +
        '</p><button class="primary" id="logout">Sign out</button>',
    );
    $("logout").onclick = async () => {
      await api("auth/logout", {}).catch(() => {});
      setUser(null);
      $("box").close();
    };
    return;
  }
  modal(
    "<h2>" +
      (signup ? "Create account" : "Sign in") +
      '</h2><form id="login">' +
      (signup
        ? '<input name="name" required maxlength="36" placeholder="Display name" aria-label="Display name">'
        : "") +
      '<input type="email" autocomplete="email" name="email" required placeholder="Email" aria-label="Email"><input type="password" autocomplete="current-password" required minlength="6" name="password" placeholder="Password · 6+ characters" aria-label="Password"><div role="alert" id="error"></div><button>' +
      (signup ? "Sign up" : "Sign in") +
      '</button></form><button id="switch">' +
      (signup ? "Already a fan? Sign in" : "New here? Create account") +
      "</button>",
  );
  $("switch").onclick = () => login(!signup);
  $("login").onsubmit = async (e) => {
    e.preventDefault();
    try {
      setUser(
        await api(
          "auth/" + (signup ? "signup" : "login"),
          Object.fromEntries(new FormData(e.target)),
        ),
      );
      $("box").close();
      notice("Signed in");
    } catch (e) {
      $("error").textContent = e.message;
    }
  };
}
$("account").onclick = () => login();
$("rules").onclick = () =>
  modal(
    "<h2>How to play</h2><p>Choose one runs range for the upcoming over. Your pick is final. Entries close at the first delivery, including extras.</p><p>Earn 10 points for the exact range, 3 for an adjacent range and 0 otherwise. A shortened final over counts. Unplayed overs are void.</p>",
  );
function ranks() {
  $("body").innerHTML =
    '<h2 id="leaders">Leaderboard</h2><p class="muted">All demo innings · Top 100 fans</p>' +
    (board.length
      ? "<table><tr><th>Fan</th><th>Played</th><th>Points</th></tr>" +
        board
          .map(
            (u, i) =>
              "<tr><td>" +
              (i + 1) +
              ". " +
              esc(u.name) +
              (session?.user.id === u.id ? " (you)" : "") +
              "</td><td>" +
              u.played +
              "</td><td>" +
              u.points +
              "</td></tr>",
          )
          .join("") +
        "</table>"
      : "Be the first to predict an over.");
}
$("ranks").onclick = $("mobileRanks").onclick = () => {
  ranks();
  api("/leaderboard")
    .then((data) => {
      board = data.leaderboard;
      if ($("leaders")) ranks();
    })
    .catch((e) => notice(e.message));
  $("box").showModal();
};
function predict() {
  if (!last()) return;
  const t = next(last()),
    pick = picks.find((p) => p.innings === t.innings && p.over === t.over);
  $("question").innerHTML =
    "How many runs in <b>over " +
    t.over +
    "</b>" +
    (t.innings !== last().innings ? " next innings" : "") +
    "?";
  $("lock").textContent = pick
    ? "Prediction locked"
    : "Locks when over " + t.over + " starts";
  $("pts").textContent = session ? points + " pts" : "+10 pts";
  all("[data-pick]").forEach((el) => {
    el.disabled = !!pick;
    el.classList.toggle("chosen", pick?.bucket === el.dataset.pick);
  });
}
all("[data-pick]").forEach(
  (el) =>
    (el.onclick = async () => {
      if (!session) return login();
      if (!last()) return;
      try {
        picks.unshift(
          await api("/predictions", {
            ...next(last()),
            bucket: el.dataset.pick,
          }),
        );
        predict();
      } catch (e) {
        notice(e.message);
        loadPicks();
      }
    }),
);

all("[data-view]").forEach(
  (el) =>
    (el.onclick = () => {
      view = el.dataset.view;
      all("[data-view]").forEach((btn) => {
        btn.classList.toggle("active", btn === el);
        btn.setAttribute("aria-pressed", String(btn === el));
        $(btn.dataset.view).hidden = btn !== el;
      });
      panel(balls, view);
      chat();
    }),
);
function chat() {
  $("messages").innerHTML =
    messages
      .slice(-60)
      .map((m) => "<p><b>" + esc(m.name) + "</b> &nbsp;" + esc(m.text) + "</p>")
      .join("") ||
    '<p class="muted">No messages yet. Start the conversation.</p>';
  $("messages").scrollTop = $("messages").scrollHeight;
}
$("send").onsubmit = async (e) => {
  e.preventDefault();
  if (!session) return login();
  const i = e.target.elements[0];
  try {
    await api("/chat", { text: i.value });
    i.value = "";
  } catch (e) {
    notice(e.message);
  }
};

function live(label) {
  $("live").textContent = label;
  $("live").classList.toggle("off", label !== "Live");
}

lucide.createIcons();
localStorage.removeItem("session");
localStorage.removeItem("balls");
window.addEventListener("session-expired", () => setUser(null));
api("auth/me")
  .then((data) => {
    if (!session) setUser(data);
  })
  .catch(() => {});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
const notify = alerts(
  $("alerts"),
  notice,
  () => !!session,
  () => login(),
);
setupQuestions(notice);
follow({
  match: matchId,
  snapshot: () => api(""),
  status: live,
  update(data, b) {
    balls = data;
    if (last() && Number($("summary").dataset.innings) < last().innings - last().team)
      $("summary").hidden = true;
    scoreboard(balls);
    predict();
    panel(balls, view);
    if (b?.wicket) notify(b).catch(() => notice("Alert unavailable"));
  },
  message(m) {
    if (m.summary && (!last() || m.summary.innings >= last().innings - last().team)) {
      const s = m.summary;
      $("summary").dataset.innings = s.innings;
      $("summary").hidden = false;
      $("summary").innerHTML =
        "<summary>" +
        ["India", "Australia"][s.team] +
        " " +
        s.score +
        "/" +
        s.wickets +
        " · Innings highlights</summary>" +
        s.lines.map((t) => "<p>" + esc(t) + "</p>").join("");
    }
    if (m.type === "commentary") {
      const el = document.querySelector('[data-seq="' + m.seq + '"] p');
      if (el) el.textContent = m.commentary;
    }
    if (m.type === "chat" && !messages.some((v) => v.id === m.id)) {
      messages = [...messages.slice(-59), m];
      chat();
    }
    if (m.board) {
      board = m.board;
      if ($("box").open && $("leaders")) ranks();
      if (m.type === "sync") {
        messages = m.chat;
        chat();
      }
      loadPicks();
    }
  },
});
