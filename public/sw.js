const BASE="/Munyar-Voice/";
const CACHE="munyar-voice-static-v4";
const FILES=[BASE,BASE+"style.css",BASE+"app.js",BASE+"firebase-config.js",BASE+"manifest.webmanifest",BASE+"icon.svg",BASE+"privacy.html",BASE+"terms.html"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==self.location.origin||u.pathname.includes("/.well-known/"))return;e.respondWith(fetch(r).then(res=>{if(res.ok&&u.pathname.startsWith(BASE)){const copy=res.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(r,copy)))}return res}).catch(()=>caches.match(r).then(c=>c||Response.error())))});
