const version = "krikbuzz-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c.addAll([
          "/",
          "/style.css",
          "/mark.svg",
          "/stadium.png",
          "/app.js",
          "/game.js",
          "/inter.woff2",
          "/display.woff2",
          "/icons.js",
          "/manifest.json",
        ]),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method === "GET" &&
    !new URL(e.request.url).pathname.startsWith("/api/")
  )
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
