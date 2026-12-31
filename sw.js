const CACHE='aura-shell-v5.1';
const SHELL=['./','./index.html','./style.css?v=5.1','./core.js?v=5.1','./app.js?v=5.1','./icon.svg','./manifest.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('aura-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 e.respondWith(caches.open(CACHE).then(async c=>{
  if(e.request.mode==='navigate')return await c.match('./index.html')||fetch(e.request);
  return await c.match(e.request)||fetch(e.request);
 }));
});

self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const target=list.find(c=>c.url.startsWith(self.registration.scope));return target?target.focus():self.clients.openWindow(self.registration.scope);}));});
