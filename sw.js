/* FreakyFit — funcionamento offline. Aumente VERSION a cada nova publicação. */
const VERSION = 'freakyfit-v8';
const FONTS = 'freakyfit-fonts';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
const SHELL = [
  '/index.html', '/manifest.webmanifest',
  '/css/styles.css', '/css/premium.css', '/css/auth.css',
  '/js/core.js', '/js/data.js', '/js/store.js', '/js/config.js', '/js/cloud.js', '/js/sync.js', '/js/matricula.js', '/js/ui.js', '/js/charts.js', '/js/fx3d.js', '/js/widgets.js', '/js/session.js', '/js/views.js', '/js/auth.js', '/js/app.js',
  '/icons/icon-180.png', '/icons/icon-192.png', '/icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })))
        /* Melhor esforço: se o CDN falhar agora, o fetch guarda a biblioteca no primeiro uso. */
        .then(() => cache.add(new Request(SUPABASE_JS, { mode: 'cors' })).catch(() => {})))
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

async function supabaseLib(req) {
  const hit = await caches.match(SUPABASE_JS, { cacheName: VERSION });
  if (hit) return hit;
  const res = await fetch(SUPABASE_JS, { mode: 'cors' });
  if (res.ok) await (await caches.open(VERSION)).put(SUPABASE_JS, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* A API do Supabase nunca passa pelo cache: dados sempre frescos, erros de rede chegam ao app. */
  if (url.hostname.endsWith('.supabase.co')) return;
  if (req.url === SUPABASE_JS) { event.respondWith(supabaseLib(req)); return; }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(fontResponse(req.url).catch(() => Response.error()));
    return;
  }
  if (url.origin !== self.location.origin) return;

  /* Só o app do aluno abre offline pelo index.html guardado (rotas ficam no hash).
     Painel, admin e qualquer outra página vão direto à rede, sem passar pelo cache. */
  if (req.mode === 'navigate') {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      event.respondWith(caches.match('/index.html', { cacheName: VERSION }).then(hit => hit || fetch(req)));
    }
    return;
  }
  event.respondWith(caches.match(url.pathname, { cacheName: VERSION }).then(hit => hit || fetch(req)));
});
