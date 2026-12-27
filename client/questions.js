import { $, all } from "./dom.js";
import { request as api } from "./api.ts";
export function setupQuestions(notice) {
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
  all(".chips button").forEach(
    (el) => (el.onclick = () => ask(el.textContent)),
  );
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
}
