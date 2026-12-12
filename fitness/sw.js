/* FitTrack service worker: offline app shell.
   - Precaches the shell on install (missing files are skipped, never fatal).
   - Same-origin GET: cache-first, refreshed in the background so the next load gets updates.
   - Cross-origin requests (Whoop API, proxies, YouTube...) are never intercepted or cached.
   Bump VERSION to force clients onto a fresh cache. */
const VERSION = 'fittrack-v1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css', './css/figures.css', './css/training.css', './css/body.css', './css/insights.css',
  './js/store.js', './js/exercises.js', './js/foods.js', './js/figure.js', './js/charts.js', './js/importers.js', './js/gym.js',
  './js/app.js', './js/training.js', './js/body.js', './js/insights.js', './js/boot.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('fittrack-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch cross-origin / API calls
  if (url.search.includes('code=') || url.hash.includes('access_token')) return; // OAuth redirects go to network
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? './index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    const res = await network;
    return res || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./index.html');
  }));
});
