const test=require('node:test'),assert=require('node:assert/strict')
require('../friends/rules.js')
require('../friends/sc-track.js')
require('../friends/collections.js')
const {profile,entry,describe,collect,curated,itemsFor,safeLoad,sameAudio,route}=globalThis.MusicCollections
const sc='https://soundcloud.com/',set=sc+'djay/sets/2026'
const embed=(kind,id,author='djay')=>({html:'<iframe src="https://w.soundcloud.com/player/?url='+encodeURIComponent('https://api.soundcloud.com/'+kind+'/'+id)+'&amp;visual=true"></iframe>',author_name:'DJ',author_url:sc+author,title:'My list by DJ'})
test('handle, profile URL, sets URL and mobile share text reach the right destination',()=>{
 for(const raw of ['@DJay','djay',sc+'djay',sc+'djay/sets/?si=2','m.soundcloud.com/djay/'])assert.equal(profile(raw),sc+'djay')
 assert.deepEqual(entry('Listen to My Set on #SoundCloud '+set+'?si=123'),{links:[set]})
 assert.deepEqual(entry('https://on.soundcloud.com/abcd?token=abc'),{links:['https://on.soundcloud.com/abcd']})
 assert.deepEqual(entry('@djay'),{handle:sc+'djay'})
 assert.deepEqual(entry(set+'\n'+set+'?si=2\n'+sc+'dj/sets/another'),{links:[set,sc+'dj/sets/another']})
})
test('invalid, credential, private or non-provider addresses never become playlists',()=>{
 for(const bad of ['','@','https://soundcloud.com.evil.test/user',set+'?secret_token=42',sc+'discover',sc+'djay/sets/name/s-secret',sc+'djay/track/s-foo','https://user:pass@soundcloud.com/name','https://open.spotify.com/user/abc',set+' https://other.test/random','https://soundcloud.com/you/likes'])assert.equal(entry(bad),null,bad)
 assert.equal(describe(set,{html:'<iframe src="https://evil.org/player/?url=ok"></iframe>'}),null)
 assert.equal(describe(set,embed('users',121)),null)
 assert.equal(describe(sc+'djay',embed('playlists',13)),null)
 assert.equal(profile('https://soundcloud.com/djay/sets/2026'),null)
})
test('oEmbed has distinct identities and strips tracking, markup and unsupported artwork',()=>{
 const playlist=describe(set,{...embed('playlists',2),thumbnail_url:'https://evil.org/p.jpg'})
 assert.equal(playlist.key,'playlists:2');assert.equal(playlist.owner,'djay');assert.equal(playlist.title,'My list');assert.equal(playlist.art,'')
 assert.equal(describe(sc+'djay',embed('users',2)).key,'users:2')
 assert.equal(describe(sc+'djay/live',embed('tracks',2)).key,'tracks:2')
 assert.equal(describe('https://on.soundcloud.com/zx123',embed('playlists',2)).key,'playlists:2')
})
test('choosing two of three, reimporting an alias and opening another profile never overwrites listening position',()=>{
 const p1=describe(set,embed('playlists',1)), p2=describe(set+'b',embed('playlists',2)),p3=describe(set+'c',embed('playlists',3,'djay'))
 const old={...p1,index:4,recording:'28',subtitle:'Finale',count:9}
 const merged=collect([old],[p1,p2,p3],new Set([p1.key,p2.key]))
 assert.equal(merged.length,2)
 assert.equal(merged.find(v=>v.key===p1.key).recording,'28')
 assert.equal(merged.find(v=>v.key===p1.key).index,4)
 assert.equal(itemsFor(merged,'djay').length,2)
 assert.equal(itemsFor(merged,'other').length,0)
 assert.deepEqual(safeLoad(JSON.stringify([...merged,{...p1,key:'wrong'},{...p3,link:'javascript:alert(1)'}])),merged)
 assert.deepEqual(safeLoad('not valid'),[])
 assert.equal(curated('nasa').length>=2,true)
 assert.deepEqual(curated('djay'),[])
})
test('no accidental carry over when SoundCloud replaces a recording',()=>{
 const old={durationMs:43129,version:'2025-02-03T10:05:33Z'}
 assert.equal(sameAudio(old,{...old,durationMs:43479}),true)
 assert.equal(sameAudio(old,{...old,durationMs:43480}),false)
 assert.equal(sameAudio(old,{...old,version:'2025-02-05T10:05:33Z'}),false)
 assert.equal(sameAudio(old,{...old,preview:true}),false)
})
test('preserve prior local links and accept only the current root’s invite format',()=>{
 for(const tag of ['#install','#guides','#results','#try=2-once','#cues=AAAA','#guide=AAAA'])assert.ok(route(tag).startsWith('listen.html'))
 assert.equal(route('#sets=xxx'),null)
 assert.equal(route('#cloud=xxx'),null)
 assert.equal(route('#guide=//badsite.com'),null)
})
test('rich clipboard selections import only explicitly supplied public playlist URLs',()=>{
 const {copiedPlaylists}=MusicCollections
 const html='<a href="'+set+'?si=123">My list</a><a href="'+set+'">cover</a>'+
  '<a href="https://malicious.test/lookalike/sets/foo"></a><a href="'+sc+'user/sets/road/"></a>'+
  '<a href="'+sc+'user/sets/secret?secret_token=s-test"></a><a href="'+sc+'user/sets/night/s-hidden"></a>'
 assert.deepEqual(copiedPlaylists(html),[set,sc+'user/sets/road'])
 assert.deepEqual(copiedPlaylists(''),[])
 assert.deepEqual(copiedPlaylists('<img src="'+set+'"><a href="javascript:alert(1)">ignore</a>'),[])
})
