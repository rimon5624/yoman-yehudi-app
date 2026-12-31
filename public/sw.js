// Offline-first service worker: precaches the app shell on install, then serves cache-first and refreshes in the
// background. Only same-origin GET requests are cached (Google APIs are never cached).
const CACHE = 'yoman-v__BUILD__';
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    try {
      const res = await fetch('./precache.json', { cache: 'no-store' });
      const files = await res.json();
      await c.addAll(files);
    } catch (err) { await c.addAll(['./', './index.html']); }
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== 'places-data' && k !== 'kosher-data') await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const r = await net;
    if (r) return r;
    if (e.request.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const route = e.notification.data && e.notification.data.route;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) { all[0].focus(); if (route) all[0].postMessage({ route }); return; }
    await self.clients.openWindow('./#' + (route || '/'));
  })());
});
