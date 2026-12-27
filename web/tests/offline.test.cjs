const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm')
const script=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../friends/offline.js'),'utf8')
const scope='https://example.test/music/'
function env(target='listen',live=false){
 let calls=[],listeners={}
 const headers=new Headers({'content-type':'text/html;charset=utf-8','content-security-policy':"default-src 'self'",'content-encoding':'gzip','content-length':'150'})
 const cache={match:async key=>{
   calls.push(key)
   if(key!==scope+'listen.html')return
   return {ok:true,type:'basic',redirected:true,headers,url:new URL(target,scope).href,body:'<title>My library</title>'}
 }}
 const self={registration:{scope},addEventListener:(name,f)=>listeners[name]=f}
 vm.runInNewContext(script,{URL,Headers,Response,caches:cache,self,fetch:async()=>{if(live)return new Response('network');throw Error('offline')}})
 const load=(url,values={})=>{
   let result
   const request={url:new URL(url,scope).href,headers:new Headers(),method:'GET',mode:'navigate',...values}
   listeners.fetch({request,respondWith:p=>result=p})
   return result
 }
 return {calls,load}
}
test('cached player opens through the .html and canonical routes offline',async()=>{
 for(const path of ['listen','listen.html','listen.html#player']){
  const {load,calls}=env(),page=await load(path,{cache:'reload'})
  assert.deepEqual(calls,[scope+'listen.html'])
  assert.equal(page.status,200)
  assert.equal(page.redirected,false)
  assert.equal(page.headers.get('content-encoding'),null)
  assert.equal(page.headers.get('content-length'),null)
  assert.equal(page.headers.get('content-security-policy'),"default-src 'self'")
  assert.match(await page.text(),/My library/)
 }
})
test('unrelated redirects, personal URLs, streaming, partial content and writes stay outside the fallback',async()=>{
 for(const target of ['https://other.test/listen','elsewhere','listen?private=1']){
   const {load}=env(target)
   assert.equal((await load('listen')).type,'error')
 }
 const {calls,load}=env()
 for(const link of ['listen?private=1','https://w.soundcloud.com/player/','https://example.test/elsewhere'])assert.equal(load(link),undefined)
 assert.equal(load('listen',{method:'POST'}),undefined)
 assert.equal(load('preview.mp3',{headers:new Headers({Range:'bytes=0-2'})}),undefined)
 assert.deepEqual(calls,[])
})
test('online navigation always prefers a fresh copy',async()=>{
 const {calls,load}=env('listen',true)
 assert.equal(await (await load('listen')).text(),'network')
 assert.deepEqual(calls,[])
})
