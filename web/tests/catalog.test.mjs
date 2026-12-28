import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../site/rules.js';
import '../site/sc-track.js';
import '../site/catalog.js';

const {sourceLink,trackLink,embedSource,embedId}=globalThis.CheckpointCloud;
const {indexPack,match,resolve,serialize,eligible}=globalThis.CheckpointCatalog;
const set='https://soundcloud.com/nasa/sets/apollo-sounds';
const item={key:'soundcloud:172374176',durationMs:13529,version:'2025-12-31T15:26:08Z'};
const sheet={...item,points:[{time:2,label:'Lift'},{time:8,label:'Close'}]};
const pack={format:'checkpoints.v1',name:'A friend',tracks:[sheet]};
test('set links are allowed only as sources, with a numeric provider identity after resolution',()=>{
  assert.equal(sourceLink('Listen to this! '+set+'?si=thing'),set);
  assert.equal(sourceLink('m.soundcloud.com/nasa/sets/apollo-sounds/'),set);
  assert.equal(trackLink(set),null);
  for(const x of [set+'/s-secret',set+'?secret_token=private',set+' '+set,'https://soundcloud.com/you/sets/likes',
    'https://soundcloud.com/test/sets/%2f','http://other.test/artist/sets/mix','https://x@soundcloud.com/user/sets/song'])assert.equal(sourceLink(x),null);
  const html=target=>({html:'<iframe src="https://w.soundcloud.com/player/?url='+encodeURIComponent(target)+'"></iframe>'});
  const base='https://api.soundcloud.com/playlists/55323442';
  assert.deepEqual(embedSource(html(base)),{kind:'playlists',id:'55323442'});
  assert.equal(embedId(html(base)),null);
  for(const bad of [base+'?secret_token=hidden',base+'/items',base.replace('playlists','users'),base.replace('api.','wrong.')])
    assert.equal(embedSource(html(bad)),null);
});
test('exact recording is independent of title, playlist order, and first play',()=>{
  const index=indexPack(pack);
  for(const title of ['Name','Renamed',''])assert.deepEqual(match(index,{...item,title}).points,sheet.points);
  for(const other of [{key:'store:172374176'},{key:'soundcloud:172374177'},{durationMs:15000},{durationMs:0},
    {version:'changed'},{version:undefined},{preview:true}])assert.equal(match(index,{...item,...other}),null);
  assert.ok(match(index,{...item,durationMs:13583}));
  const copy=resolve(item,{accepted:index});copy.points[0].time=12;
  assert.equal(match(index,item).points[0].time,2);
});
test('personal edits survive replacement, opt-out and missing coverage',()=>{
  const mine=[{time:3,label:'Mine'}],accepted=indexPack(pack),examples=indexPack({...pack,name:'Studio'});
  assert.equal(resolve(item,{personal:mine,accepted,examples}).source,'personal');
  assert.deepEqual(resolve(item,{personal:mine,accepted,muted:true}).points,mine);
  assert.equal(resolve(item,{accepted,examples}).source,'shared');
  assert.equal(resolve(item,{accepted,examples,muted:true}).source,'none');
  assert.equal(resolve(item,{examples}).source,'example');
  assert.equal(resolve(item,{}).source,'none');
  assert.equal(resolve({...item,preview:true},{accepted,examples}).source,'none');
});
test('pack exchange is portable, bounded and carries no authority, links or local library IDs',()=>{
  const dirty={...pack,verified:true,tracks:[{...sheet,role:'creator',history:'private',audio:'blob',title:'private'}]};
  const safe=serialize(indexPack(dirty));
  assert.deepEqual(JSON.parse(safe),pack);
  assert.ok(eligible('store:85188213'));assert.ok(eligible('file:'+'a'.repeat(64)));
  for(const key of ['store:0','pid:123','apple:300','file:x','__proto__','soundcloud:10\n','spotify:10','demo:signal-run-v1'])assert.equal(eligible(key),false);
  for(const tracks of [[],[sheet,sheet],[{...sheet,key:'pid:1'}],[{...sheet,durationMs:1}],
    [{...sheet,points:[{time:0,label:'abc\u202e'}]}],[{...sheet,points:[{time:1,label:'a'.repeat(110)}]}],
    [{...sheet,points:[{time:1,label:'A'},{time:.9,label:'B'}]}],[{...sheet,points:[{time:1,label:'A'},{time:1.01,label:'B'}]}],
    [{...sheet,points:[{time:13.5,label:'Past end'}]}],[{...sheet,points:[{time:'0',label:''}]}],
    [{...sheet,points:[]}],[{...sheet,points:[{time:NaN,label:''}]}]])assert.throws(()=>indexPack({...pack,tracks}));
  for(const bad of [null,{}, {...pack,format:'checkpoints.v2'}, {...pack,name:''},{...pack,name:'\n'}])assert.throws(()=>indexPack(bad));
});
test('one lookup per unique key also handles a 10,000-entry playlist with repeats and a late addition',()=>{
  const tracks=Array.from({length:250},(_,n)=>({...sheet,version:undefined,key:'store:'+(n+1)}));
  const approved=indexPack({...pack,tracks});
  const queue=Array.from({length:10000},(_,i)=>({...item,key:'store:'+(i%500+1)}));
  const ids=new Set(queue.map(t=>t.key));assert.equal(ids.size,500);
  assert.equal(queue.filter(t=>match(approved,t)).length,5000);
  assert.equal(match(approved,{...item,key:'store:999999'}),null);
});
test('the iPhone starter pack covers our imported file and every Apollo player ID',async()=>{
  await import('../site/cloud-library.js');
  const {readFileSync}=await import('node:fs');
  const {createHash}=await import('node:crypto');
  const read=file=>readFileSync(new URL('../../App/Resources/'+file,import.meta.url));
  const pack=indexPack(read('PlaylistStarter.json').toString('utf8'));
  const key='file:'+createHash('sha256').update(read('SignalRun.m4a')).digest('hex');
  assert.deepEqual(match(pack,{key,durationMs:80000}).points.map(p=>p.time),[16,32,48,64]);
  assert.equal(pack.entries.size,12);
  assert.equal([...pack.entries.values()].reduce((n,t)=>n+t.points.length,0),36);
  for(const [id,entry] of globalThis.CloudLibrary.examples.entries){
    assert.ok(id.startsWith('soundcloud:'));
    assert.deepEqual(match(pack,entry),entry);
  }
});
