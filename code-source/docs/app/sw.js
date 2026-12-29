'use strict';
/* Garde Palabre ouvrable sans réseau, et prend la nouvelle version dès qu'elle est en ligne. Seuls les fichiers de l'appli passent ici, jamais les messages. */
const V = 'palabre-0.18.0-6fdfd7e5', FILES = ['./', 'app.js', 'app.css', 'logo.svg', 'icone-192.png', 'fonts/bricolage.woff2', 'fonts/instrument.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== V && k.startsWith('palabre-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location.href).pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(V), key = e.request.mode === 'navigate' ? './' : e.request, old = await c.match(key);
    if (old && u.pathname.endsWith('.woff2')) return old;
    const net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(key, r.clone()); return r; });
    if (!old) return net; return Promise.race([net.catch(() => old), new Promise((q) => setTimeout(() => q(old), 4000))]);
  })());
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('./')))); });
