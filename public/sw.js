const VERSION = "v4";
const STATIC_CACHE = `samara-static-${VERSION}`;
const PRIVATE_CACHE = `samara-private-${VERSION}`;
const META_CACHE = `samara-meta-${VERSION}`;
const OFFLINE_FALLBACK = "/offline.html";
const STATIC_ASSETS = [
  OFFLINE_FALLBACK,
  "/brand/favicons/favicon-32x32.png",
  "/brand/app-icons/android-chrome-192x192.png",
  "/brand/png/transparent/monogram-s/white/monogram-s-white-128w.png",
];

function isSafePrivatePath(pathname) {
  if (pathname === "/" || pathname === "/calendar" || pathname === "/bookings" || pathname === "/reports") {
    return true;
  }
  return /^\/bookings\/[^/]+$/.test(pathname);
}

function isStaticRequest(request) {
  return ["script", "style", "font", "image"].includes(request.destination);
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) void cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PRIVATE_CACHE);
  try {
    const response = await fetch(request);
    if (
      response.ok
      && response.type === "basic"
      && new URL(response.url).pathname === new URL(request.url).pathname
    ) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await caches.match(OFFLINE_FALLBACK));
  }
}

async function setPrivateUser(userId) {
  const meta = await caches.open(META_CACHE);
  const marker = new Request(`${self.location.origin}/__samara_private_user__`);
  const current = await meta.match(marker);
  const currentUserId = current ? await current.text() : "";
  if (currentUserId && currentUserId !== userId) {
    await caches.delete(PRIVATE_CACHE);
  }
  await meta.put(marker, new Response(userId));
}

async function primePrivateRoutes(routes) {
  const cache = await caches.open(PRIVATE_CACHE);
  await Promise.all(
    routes.map(async (route) => {
      try {
        const response = await fetch(route, { credentials: "include" });
        const routeUrl = new URL(route, self.location.origin);
        if (response.ok && response.type === "basic" && new URL(response.url).pathname === routeUrl.pathname) {
          await cache.put(new Request(routeUrl.href), response);
        }
      } catch {
        // Existing saved pages remain available when a refresh cannot complete.
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("samara-") && ![STATIC_CACHE, PRIVATE_CACHE, META_CACHE].includes(key))
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CACHE_PRIVATE_ROUTES") {
    const userId = String(event.data.userId || "");
    const routes = Array.isArray(event.data.routes)
      ? event.data.routes.filter((route) => typeof route === "string" && isSafePrivatePath(new URL(route, self.location.origin).pathname))
      : [];
    event.waitUntil(setPrivateUser(userId).then(() => primePrivateRoutes(routes)));
  }
  if (event.data?.type === "CLEAR_PRIVATE_CACHE") {
    event.waitUntil(Promise.all([caches.delete(PRIVATE_CACHE), caches.delete(META_CACHE)]));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === "/auth/signout") {
    event.waitUntil(Promise.all([caches.delete(PRIVATE_CACHE), caches.delete(META_CACHE)]));
    return;
  }

  if (request.mode === "navigate") {
    if (isSafePrivatePath(url.pathname)) {
      event.respondWith(networkFirstPage(request));
    } else {
      event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_FALLBACK)));
    }
    return;
  }

  if (isStaticRequest(request) || url.pathname.startsWith("/brand/") || url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staleWhileRevalidate(request));
  }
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
