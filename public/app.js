import { stats, next } from "/game.js";
const $ = (id) => document.getElementById(id),
  all = (s) => document.querySelectorAll(s);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
let balls = JSON.parse(localStorage.balls || "[]"),
  session = JSON.parse(localStorage.session || "null"),
  board = [],
  picks = [],
  messages = [],
  toast,
  view = "feed",
  notifications = false;
const last = () => balls.at(-1);
function notice(t) {
  clearTimeout(toast);
  $("notice").textContent = t;
  toast = setTimeout(() => ($("notice").textContent = ""), 3500);
}
async function api(path, data) {
  const res = await fetch(
    "/api/" + (path.startsWith("auth") ? path : "matches/demo" + path),
    {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session?.token,
      },
      body: JSON.stringify(data),
    },
  );
  const json = await res.json();
  if (!res.ok) {
    if (res.status === 401 && session) setUser(null);
    throw Error(json.error);
  }
  return json;
}
function modal(html) {
  $("body").innerHTML = html;
  $("box").showModal();
}
$("close").onclick = () => $("box").close();
function setUser(s) {
  session = s;
  localStorage.session = JSON.stringify(s);
  $("account").textContent = s?.user.name || "Sign in";
  picks = [];
  loadPicks();
}
async function loadPicks() {
  if (session)
    try {
      picks = (await api("/predictions")).picks;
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
      '<input type="email" name="email" required placeholder="Email" aria-label="Email"><input type="password" required minlength="6" name="password" placeholder="Password · 6+ characters" aria-label="Password"><div role="alert" id="error"></div><button>' +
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
  $("pts").textContent = session
    ? (board.find((u) => u.id === session.user.id)?.points || 0) + " pts"
    : "+10 pts";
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
function dot(b) {
  return (
    '<span class="ball ' +
    ({ 4: "four", 6: "six", W: "out" }[b.outcome] || "") +
    '">' +
    b.outcome +
    "</span>"
  );
}
function render() {
  const b = last();
  if (!b) return;
  localStorage.balls = JSON.stringify(balls);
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
  predict();
  panel();
}
function panel() {
  const b = last();
  if (!b) return;
  if (view === "feed")
    $("feed").innerHTML = balls
      .slice()
      .reverse()
      .map(
        (v) =>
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
          '<article class="entry"><time>' +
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
          v.commentary +
          "</p></div></article>",
      )
      .join("");
  if (view === "card")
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
      balls.filter((v) => v.extra).length +
      "</p><table><tr><th>Bowling</th><th>O</th><th>R</th><th>W</th></tr>" +
      [...new Set(balls.map((v) => v.bowler))]
        .map((name) => {
          const vs = balls.filter((v) => v.bowler === name),
            n = vs.filter((v) => !v.extra).length;
          return (
            "<tr><td>" +
            name +
            "</td><td>" +
            Math.floor(n / 6) +
            "." +
            (n % 6) +
            "</td><td>" +
            vs.reduce((r, v) => r + v.runs, 0) +
            "</td><td>" +
            vs.filter((v) => v.wicket).length +
            "</td></tr>"
          );
        })
        .join("") +
      "</table>";
}
all("[data-view]").forEach(
  (el) =>
    (el.onclick = () => {
      view = el.dataset.view;
      all("[data-view]").forEach((btn) => {
        btn.classList.toggle("active", btn === el);
        $(btn.dataset.view).hidden = btn !== el;
      });
      panel();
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
let request = 0;
async function ask(question) {
  const n = ++request;
  $("answer").textContent = "Checking the scorecard…";
  try {
    const a = await api("/ask", { question });
    if (n === request) $("answer").textContent = a.answer;
  } catch (e) {
    $("answer").textContent = e.message;
  }
}
$("ask").onsubmit = (e) => {
  e.preventDefault();
  ask(e.target.elements[0].value);
};
all(".chips button").forEach((el) => (el.onclick = () => ask(el.textContent)));
const Voice = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!Voice) $("mic").remove();
else
  $("mic").onclick = () => {
    const v = new Voice();
    v.lang = "en-IN";
    v.onresult = (e) => {
      const q = e.results[0][0].transcript;
      $("ask").elements[0].value = q;
      ask(q);
    };
    v.onerror = () => notice("Voice unavailable. Type your question.");
    v.start();
    notice("Listening…");
  };
$("alerts").onclick = async () => {
  notifications =
    !notifications &&
    "Notification" in window &&
    (await Notification.requestPermission()) === "granted";
  $("alerts").style.color = notifications ? "#ee5012" : "";
  notice(
    notifications
      ? "Wicket alerts on while this page is open"
      : "Wicket alerts off. Check browser permissions.",
  );
};
function live(label) {
  $("live").textContent = label;
  $("live").classList.toggle("off", label !== "Live");
}
async function connect() {
  try {
    if (!last()) balls = (await api("")).balls;
    render();
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss" : "ws") +
        "://" +
        location.host +
        "/ws?matchId=demo&since=" +
        last().seq,
    );
    let synced = false;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.summary) {
        const s = m.summary;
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
      if (m.type === "ball") {
        if (!last() || m.seq <= last().seq) return;
        if (m.seq !== last().seq + 1) {
          balls = [];
          ws.close();
          return;
        }
        if (m.innings !== last().innings) balls = [];
        balls.push(m);
        if (synced) {
          render();
          if (m.end || m.complete) loadPicks();
          if (m.wicket && notifications)
            navigator.serviceWorker.ready.then((r) =>
              r.showNotification("Wicket! " + m.batter, {
                body: m.score + "/" + m.wickets,
              }),
            );
        }
      } else if (m.type === "commentary") {
        const v = balls.find((v) => v.seq === m.seq);
        if (v) {
          v.commentary = m.commentary;
          panel();
        }
      } else if (m.type === "chat") {
        messages.push(m);
        messages = messages.slice(-60);
        chat();
      } else if (m.type === "sync" || m.type === "board") {
        board = m.board;
        if ($("box").open && $("leaders")) ranks();
        if (m.type === "sync") {
          synced = true;
          messages = m.chat;
          chat();
          live("Live");
          render();
          loadPicks();
        }
        predict();
      }
    };
    ws.onclose = (event) => {
      if (event.code === 4001) {
        balls = [];
        localStorage.removeItem("balls");
      }
      retry();
    };
  } catch {
    retry();
  }
}
function retry() {
  live("Reconnecting");
  setTimeout(connect, 1600);
}
lucide.createIcons();
setUser(session);
connect();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
