const CACHE = "samara-static-v3-forest-icon";
const STATIC_ASSETS = ["/brand/favicons/favicon-32x32.png", "/brand/app-icons/android-chrome-192x192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/brand/")) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() || {};
  } catch {
    payload = { body: event.data?.text() || "A new booking was created." };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "New Samara booking", {
      body: payload.body || "Open Samara CRM to view the booking.",
      icon: "/brand/app-icons/android-chrome-192x192.png",
      badge: "/brand/png/transparent/monogram-s/white/monogram-s-white-128w.png",
      tag: payload.notificationId || "samara-new-booking",
      renotify: true,
      silent: false,
      timestamp: Date.now(),
      vibrate: [180, 80, 180],
      actions: [{ action: "open", title: "Open booking" }],
      data: { url: payload.url || "/", type: payload.type || "booking" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((client) => client.url === target);
      if (existing) return existing.focus();
      return clients.openWindow(target);
    }),
  );
});
