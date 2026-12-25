// Page code: network first, so updates arrive. Bible data and fonts: cache first, they do not change under one version.
const SHELL = 'selah-shell-1', DATA = 'selah-data-1';
const FILES = ['/app/', '/app/style.css', '/app/app.js', '/app/lib.js', '/fonts/fonts.css', '/manifest.webmanifest', '/icons/icon.svg', '/data/index.json'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const css = await (await fetch('/fonts/fonts.css')).text();
  await (await caches.open(SHELL)).addAll(FILES.filter((f) => !f.startsWith('/data')));
  await (await caches.open(DATA)).addAll(['/data/index.json', ...[...css.matchAll(/url\((.*?)\)/g)].map((m) => m[1])]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('selah-') && k !== SHELL && k !== DATA) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fixed = url.pathname.startsWith('/data/') || url.pathname.endsWith('.woff2');
  e.respondWith((async () => {
    const store = await caches.open(fixed ? DATA : SHELL);
    const hit = await store.match(e.request, { ignoreSearch: true });
    if (fixed && hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.status === 200) e.waitUntil(store.put(e.request, res.clone()));
      return res;
    } catch (err) { if (hit) return hit; throw err; }
  })());
});
