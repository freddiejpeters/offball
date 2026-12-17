// App shell only. The match API is never served from the service worker cache.
const VERSION='offball-ui-2.4';
const FILES=['/','/main.js','/proof.js','/board.js','/companion.js','/style.css','/mark.svg','/statsbomb.png','/inter.woff2','/geist-mono.woff2'];
self.addEventListener('install',ev=>ev.waitUntil((async()=>{
 const c=await caches.open(VERSION);
 await c.addAll(FILES.map(p=>new Request(p,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',ev=>ev.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('offball-ui-')&&key!==VERSION)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',ev=>{
 let url=new URL(ev.request.url);
 if(ev.request.method!=='GET'||url.origin!==location.origin||!FILES.includes(url.pathname))return;
 ev.respondWith((async()=>{
   const c=await caches.open(VERSION);
   try{
    const res=await fetch(ev.request,{signal:AbortSignal.timeout(2300)});
    if(res.ok)return res;
   }catch{}
   return await c.match(url.pathname)||new Response('Open OFFBALL once while connected.',{status:503});
 })());
});
