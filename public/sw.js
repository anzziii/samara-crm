const STATIC_CACHE = "samara-static-v5";
// Keep the private cache name stable across service-worker releases so an app
// update never discards the most recent locally saved operational pages.
const PRIVATE_CACHE = "samara-private-v4";
const META_CACHE = "samara-meta-v4";
const OFFLINE_FALLBACK = "/offline.html";
const CACHE_UPDATED_MARKER = "/__samara_cache_updated__";
const STATIC_ASSETS = [
  OFFLINE_FALLBACK,
  "/brand/favicons/favicon-32x32.png",
  "/brand/app-icons/apple-touch-icon.png",
  "/brand/app-icons/android-chrome-192x192.png",
  "/brand/app-icons/android-chrome-512x512.png",
  "/brand/app-icons/app-icon-maskable-192x192.png",
  "/brand/app-icons/app-icon-maskable-512x512.png",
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

function extractStaticAssetUrls(html, pageUrl) {
  const assets = new Set();
  const attributePattern = /(?:src|href)=["']([^"'#]+)["']/g;
  for (const match of html.matchAll(attributePattern)) {
    try {
      const assetUrl = new URL(match[1], pageUrl);
      if (
        assetUrl.origin === self.location.origin
        && (
          assetUrl.pathname.startsWith("/_next/static/")
          || assetUrl.pathname.startsWith("/brand/")
        )
      ) {
        assets.add(assetUrl.href);
      }
    } catch {
      // Ignore malformed optional attributes.
    }
  }
  return [...assets];
}

async function cacheLinkedAssets(response, pageUrl) {
  try {
    const html = await response.clone().text();
    const assetUrls = extractStaticAssetUrls(html, pageUrl);
    const cache = await caches.open(STATIC_CACHE);
    await Promise.all(
      assetUrls.map(async (assetUrl) => {
        try {
          const assetResponse = await fetch(assetUrl, { credentials: "include" });
          if (assetResponse.ok) await cache.put(assetUrl, assetResponse);
        } catch {
          // A page can still be saved even if one optional asset is unavailable.
        }
      }),
    );
  } catch {
    // Non-HTML or unreadable responses do not prevent the page cache update.
  }
}

async function cachePrivatePage(cache, request, response, includeLinkedAssets = true) {
  await cache.put(request, response.clone());
  if (includeLinkedAssets) await cacheLinkedAssets(response, request.url);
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
      // Keep navigations fast. Core-page asset bundles are populated by the
      // background priming flow; visited detail pages reuse the loaded shell.
      await cachePrivatePage(cache, request, response, false);
      await markCacheUpdated();
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await caches.match(OFFLINE_FALLBACK));
  }
}

async function markCacheUpdated() {
  const meta = await caches.open(META_CACHE);
  await meta.put(
    new Request(`${self.location.origin}${CACHE_UPDATED_MARKER}`),
    new Response(new Date().toISOString()),
  );
}

async function readCacheUpdated() {
  const meta = await caches.open(META_CACHE);
  const response = await meta.match(`${self.location.origin}${CACHE_UPDATED_MARKER}`);
  return response ? response.text() : "";
}

async function notifyClients(payload) {
  const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
  windows.forEach((client) => client.postMessage(payload));
}

async function cleanupOldStaticCaches() {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("samara-static-") && key !== STATIC_CACHE)
      .map((key) => caches.delete(key)),
  );
}

async function setPrivateUser(userId) {
  const meta = await caches.open(META_CACHE);
  const marker = new Request(`${self.location.origin}/__samara_private_user__`);
  const current = await meta.match(marker);
  const currentUserId = current ? await current.text() : "";
  if (currentUserId && currentUserId !== userId) {
    await caches.delete(PRIVATE_CACHE);
    await meta.delete(`${self.location.origin}${CACHE_UPDATED_MARKER}`);
  }
  await meta.put(marker, new Response(userId));
}

async function primePrivateRoutes(routes) {
  const cache = await caches.open(PRIVATE_CACHE);
  const results = await Promise.all(
    routes.map(async (route) => {
      try {
        const response = await fetch(route, { credentials: "include" });
        const routeUrl = new URL(route, self.location.origin);
        if (response.ok && response.type === "basic" && new URL(response.url).pathname === routeUrl.pathname) {
          await cachePrivatePage(cache, new Request(routeUrl.href), response);
          return { route: routeUrl.pathname, cached: true };
        }
      } catch {
        // Existing saved pages remain available when a refresh cannot complete.
      }
      return { route: new URL(route, self.location.origin).pathname, cached: false };
    }),
  );
  const cachedRoutes = results.filter((result) => result.cached).map((result) => result.route);
  const failedRoutes = results.filter((result) => !result.cached).map((result) => result.route);
  if (cachedRoutes.length) {
    await markCacheUpdated();
    // Retain the prior app shell until the new release and its linked assets
    // have been saved successfully. This avoids an update creating an offline gap.
    await cleanupOldStaticCaches();
  }
  const lastUpdated = await readCacheUpdated();
  await notifyClients({
    type: "OFFLINE_CACHE_STATUS",
    ready: cachedRoutes.length > 0 || Boolean(lastUpdated),
    cachedRoutes,
    failedRoutes,
    lastUpdated,
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CACHE_PRIVATE_ROUTES") {
    const userId = String(event.data.userId || "");
    const routes = Array.isArray(event.data.routes)
      ? event.data.routes.filter((route) => typeof route === "string" && isSafePrivatePath(new URL(route, self.location.origin).pathname))
      : [];
    event.waitUntil(setPrivateUser(userId).then(() => primePrivateRoutes(routes)));
  }
  if (event.data?.type === "GET_OFFLINE_CACHE_STATUS") {
    event.waitUntil(
      Promise.all([caches.open(PRIVATE_CACHE).then((cache) => cache.keys()), readCacheUpdated()])
        .then(([requests, lastUpdated]) =>
          notifyClients({
            type: "OFFLINE_CACHE_STATUS",
            ready: requests.length > 0,
            cachedRoutes: requests.map((request) => new URL(request.url).pathname),
            failedRoutes: [],
            lastUpdated,
          }),
        ),
    );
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
