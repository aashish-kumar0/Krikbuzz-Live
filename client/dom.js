export const $ = (id) => document.getElementById(id),
  all = (s) => document.querySelectorAll(s);
export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
