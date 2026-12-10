// Air Nem service worker: serves the app from the phone instantly,
// then quietly fetches any updated files in the background
// (so a code change shows up on the next open).
const CACHE = 'airnem-shell-v6';
const SHELL = [
  './', 'index.html', 'styles.css', 'config.js', 'js/app.js', 'js/airports.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's own 10-minute file cache, so a new version never re-saves old files
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const appFile = url.origin === self.location.origin;
  const library = url.hostname === 'cdn.jsdelivr.net';
  if (!appFile && !library) return; // database + photos always go to the network

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = appFile && req.mode === 'navigate' ? 'index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: appFile });
      // app files: always ask GitHub whether there's a newer copy (cheap when nothing changed)
      const fresh = fetch(appFile ? new Request(req.url, { cache: 'no-cache' }) : req).then((res) => {
        if (res.ok) cache.put(key, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});

// ───── push notifications ─────
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Air Nem', body: e.data?.text() }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'Air Nem', {
      body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
      tag: d.tag || undefined, data: { url: d.url || '' },
    });
    // red number on the Home Screen icon
    const open = await self.registration.getNotifications();
    if (self.navigator.setAppBadge) self.navigator.setAppBadge(open.length).catch(() => {});
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL('./' + (e.notification.data?.url || ''), self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) { await w.focus(); return w.navigate ? w.navigate(target) : null; }
    return self.clients.openWindow(target);
  })());
});
