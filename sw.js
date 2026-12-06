// Mehitha Notes service worker: app shell offline, network-first for fresh code.
const CACHE = 'mnotes-v4';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'qr.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'fonts/jakarta.woff2', 'fonts/fraunces.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const fd = await e.request.formData(); const c = await caches.open('mnotes-share');
      for (const k of await c.keys()) await c.delete(k);
      await c.put('./__share/meta', new Response(JSON.stringify({ title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '' }), { headers: { 'Content-Type': 'application/json' } }));
      let i = 0;
      for (const f of fd.getAll('media')) { if (!f || typeof f === 'string') continue; await c.put('./__share/f' + (i++), new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'file') } })); }
      return Response.redirect(new URL('./?share=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // never touch GitHub API calls
  const isPage = e.request.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request);
      if (r.ok) cache.put(isPage ? 'index.html' : e.request, r.clone());
      return r;
    } catch {
      return (await cache.match(isPage ? 'index.html' : e.request, { ignoreSearch: true })) || (await cache.match('./')) || Response.error();
    }
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.id;
  e.waitUntil((async () => {
    const cs = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of cs) { c.postMessage({ open: id }); return c.focus(); }
    return clients.openWindow('./' + (id ? '?note=' + encodeURIComponent(id) : ''));
  })());
});
