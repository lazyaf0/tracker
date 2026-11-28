/// <reference lib="webworker" />

const sw = self as unknown as ServiceWorkerGlobalScope;
const manifest = (self as unknown as { __WB_MANIFEST: Array<{ url: string }> }).__WB_MANIFEST ?? [];
const CACHE = "tracker-shell-v1";
const OFFLINE_URLS = ["/", "/index.html", ...manifest.map((entry) => entry.url)];

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      const urls = [...new Set(OFFLINE_URLS)].filter((url) => !url.endsWith(".map"));
      // One missing hashed asset must not leave the app with no active worker.
      await Promise.allSettled(urls.map((url) => cache.add(url)));
      await sw.skipWaiting();
    })
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => sw.clients.claim())
  );
});

sw.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html").then((cached) => cached ?? Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (
          response.ok &&
          (url.pathname.endsWith(".js") ||
            url.pathname.endsWith(".css") ||
            url.pathname.endsWith(".woff2") ||
            url.pathname.endsWith(".png") ||
            url.pathname.endsWith(".svg"))
        ) {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});

sw.addEventListener("push", (event) => {
  let payload: { title?: string; body?: string; url?: string } = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = { body: event.data?.text() };
  }
  event.waitUntil(
    sw.registration.showNotification(payload.title || "Tracker", {
      body: payload.body || "A quick check-in: have you logged your day?",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: payload.url || "/" },
      tag: "tracker-daily"
    })
  );
});

sw.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data?.url as string | undefined) || "/";
  event.waitUntil(
    sw.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => new URL(client.url).origin === sw.location.origin);
      if (existing) {
        existing.focus();
        return existing.navigate(url);
      }
      return sw.clients.openWindow(url);
    })
  );
});
