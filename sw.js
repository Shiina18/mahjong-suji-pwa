/* 数筋 service worker。改版时 bump V；页面走 network-first（在线总能拿到新版），牌面与图标 cache-first。 */
const V = 'suji-v2.0.0';
const TILES = ['m', 'p', 's'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `./tiles/${n}${s}.svg`));
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png',
  ...TILES
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  const offline = () => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'));
  const networkFirst = () => fetch(req).then(res => {
    if (res.ok) caches.open(V).then(c => c.put(req, res.clone()));
    return res;
  }).catch(offline);

  e.respondWith(req.mode === 'navigate' ? networkFirst() : caches.match(req, { ignoreSearch: true }).then(hit => hit || networkFirst()));
});
