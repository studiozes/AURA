const CACHE='aura-shell-v9';
const SHELL=['./','./index.html','./style-v9.css','./core-v7.1.js','./route-v7.1.js','./social-v8.js','./evidence-v8.js','./models-v9.js','./decision-v9.js','./app-v9.js','./icon.svg','./manifest.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('aura-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 e.respondWith(caches.open(CACHE).then(async c=>{
  if(e.request.mode==='navigate'){
   // Prefer the live shell when reachable; keep startup fast and usable on weak or absent connections.
   const cached=await c.match('./index.html');
   if(cached&&self.navigator.onLine===false)return cached;
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),1800);
   try{const res=await fetch(e.request,{signal:ctrl.signal,cache:'no-cache'});if(res.ok||!cached)return res;return cached;}
   catch(err){if(cached)return cached;throw err;}
   finally{clearTimeout(timer);}
  }
  return await c.match(e.request)||fetch(e.request);
 }));
});
