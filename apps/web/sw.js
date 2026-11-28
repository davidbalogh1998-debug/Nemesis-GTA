/* NEMESIS PWA service worker – csak az alkalmazás-héjat gyorsítótárazza. Az /api/ és a WebSocket SOHA nem kerül gyorsítótárba
   (személyes adat, pénzügy, üzenetek). Offline módban az utoljára betöltött felület nyílik meg, élő adat nélkül. */
const CACHE = 'nemesis-shell-v6-0-0-dev';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return; // API: mindig hálózat
  // hálózat először (mindig a legfrissebb felület), hiba esetén a gyorsítótár
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && (SHELL.includes(u.pathname) || u.pathname.startsWith('/icons/') || u.pathname.startsWith('/vendor/'))) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request).then((m) => m || caches.match('/index.html'))));
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => { const t = e.notification.data && e.notification.data.link || '/'; if (cs[0]) { cs[0].focus(); cs[0].navigate(t).catch(() => null); } else self.clients.openWindow(t); })); });

/* CORE 5.1: web push (csak felhasználói hozzájárulás után iratkozik fel a felület). A push tartalma soha nem tartalmaz privát üzenetszöveget. */
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'NEMESIS', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'NEMESIS', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag || d.link || 'nemesis', data: { link: d.link || '/' } }));
});
self.addEventListener('pushsubscriptionchange', (e) => { /* az új feliratkozást a felület a következő megnyitáskor újra elküldi (hozzájárulással) */ });
