const version = "krikbuzz-__VERSION__";
const assets = [
  "/",
  "/style.css",
  "/mark.svg",
  "/stadium.png",
  "/app.js",
  "/inter.woff2",
  "/display.woff2",
  "/icons.js",
  "/manifest.json",
];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(version).then((c) => c.addAll(assets))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("krikbuzz-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    url.origin === location.origin &&
    assets.includes(url.pathname) &&
    e.request.method === "GET"
  )
    e.respondWith(fetch(e.request).catch(() => caches.match(url.pathname)));
});
self.addEventListener("push", (e) => {
  const { title, body, tag } = e.data.json();
  e.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/mark.svg" }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients
      .matchAll({ type: "window" })
      .then((w) => w[0]?.focus() || self.clients.openWindow("/")),
  );
});
