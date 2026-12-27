// Installed only on request. Never caches personal files, links or provider content.
const cacheName='sc-offline-1'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||!url.href.startsWith(self.registration.scope)||url.search||req.headers.has('range')||req.cache==='reload')return
 event.respondWith((async()=>{
 try{
 const response=await fetch(req)
 if(response.status<500)return response
 return await caches.match(req,{cacheName,ignoreVary:true})||response
 }catch{
 return await caches.match(req,{cacheName,ignoreVary:true})||Response.error()
 }
 })())
})
