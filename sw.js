/* FreakyFit — funcionamento offline. Aumente VERSION a cada nova publicação. */
const VERSION = 'freakyfit-v4';
const FONTS = 'freakyfit-fonts';
const SHELL = [
  '/index.html', '/manifest.webmanifest',
  '/css/styles.css', '/css/premium.css', '/css/auth.css',
  '/js/core.js', '/js/data.js', '/js/store.js', '/js/ui.js', '/js/charts.js', '/js/fx3d.js', '/js/widgets.js', '/js/session.js', '/js/views.js', '/js/auth.js', '/js/app.js',
  '/icons/icon-180.png', '/icons/icon-192.png', '/icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== FONTS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function fontResponse(url) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await cache.put(url, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(fontResponse(req.url).catch(() => Response.error()));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(caches.match('/index.html', { cacheName: VERSION }).then(hit => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(url.pathname, { cacheName: VERSION }).then(hit => hit || fetch(req)));
});
