// Only cache the display and recorded match files. API traffic always goes to
// the service. A new release takes over only once its whole pack is available.
const VERSION = 'offball-ui-3.3.1';
const FILES = [
  '/ground.html','/ground.css','/ground.js',
  '/practice.css','/practice.js','/practice.html','/analysis.js','/drills.js','/opening.js',
  '/', '/index.html', '/matchday.html', '/fixtures.js', '/day.js', '/main.js',
  '/board.js', '/proof.js', '/companion.js', '/style.css', '/matchday.css',
  '/mark.svg', '/statsbomb.png', '/inter.woff2', '/geist-mono.woff2'
];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(VERSION);
  await cache.addAll(FILES.map(path => new Request(path, {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('offball-ui-') && key !== VERSION) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data === 'version') event.ports[0]?.postMessage(VERSION);
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const result = await fetch(event.request, {signal:AbortSignal.timeout(1900)});
      if (result.ok) return result;
    } catch {}
    return await cache.match(url.pathname) || new Response('Connect once to save the replay.', {status:503});
  })());
});
