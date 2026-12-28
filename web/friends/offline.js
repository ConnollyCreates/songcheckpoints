// Installed on request. No personal files, playlist links, or SoundCloud content.
const cacheName='sc-offline-1'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

async function offline(req){
 const scope=self.registration.scope
 const nav=req.mode==='navigate'
 const href=new URL(req.url)
 href.hash=''
 // Some static hosts serve listen.html at /listen. Accept only this
 // application's two public HTML pages, regardless of URL spelling.
 let key=href.href
 if(nav&&key===scope+'listen')key=scope+'listen.html'
 if(nav&&key===scope+'index.html')key=scope
 const stored=await caches.match(key,{cacheName,ignoreVary:true})
 if(!stored)return null
 if(!nav)return stored
 if(![scope,scope+'listen.html'].includes(key)||!stored.ok||stored.type!=='basic'||
    !stored.headers.get('content-type')?.toLowerCase().startsWith('text/html'))return null
 if(!stored.redirected)return stored
 // A navigation in manual redirect mode rejects a redirected cache entry.
 // Reissue the already-decoded, same-origin shell with the security headers.
 const allowed=key===scope?[scope,scope+'index.html']:[scope+'listen',scope+'listen.html']
 if(!allowed.includes(stored.url))return null
 const headers=new Headers(stored.headers)
 headers.delete('content-length')
 headers.delete('content-encoding')
 return new Response(stored.body,{status:200,headers})
}

self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||!url.href.startsWith(self.registration.scope)||url.search||
    req.headers.has('range')||(req.cache==='reload'&&req.mode!=='navigate'))return
 event.respondWith((async()=>{
   let response
   try{response=await fetch(req)}catch{}
   if(response&&response.status<500)return response
   return await offline(req)||response||Response.error()
 })())
})
