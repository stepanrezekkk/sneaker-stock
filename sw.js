// Online: always fetch the app fresh (GitHub Pages lets browsers reuse a copy for 10 minutes).
// Offline: fall back to the last copy, so the app still opens in the storage room with no signal.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.includes('script.google') || e.request.url.includes('api.pckt.sh')) return;
  const own = new URL(e.request.url).origin === self.location.origin;
  const net = own ? fetch(e.request.url, { cache: 'no-store' }) : fetch(e.request);
  e.respondWith(net.then(r => {
    const c = r.clone(); caches.open('v2').then(k => k.put(e.request, c)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
