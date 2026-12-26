// Adversarial fixture with known answers, not an estimate of catalog coverage.
import assert from 'node:assert/strict';
import '../site/catalog.js';
const {indexPack,match}=globalThis.CheckpointCatalog;
const v1='2025-01-01T12:00:00Z',v2='2026-03-14T10:00:00Z';
const song={title:'Night Drive',artist:'Example',key:'soundcloud:231',durationMs:80000,version:v1,isrc:'code-A'};
const file={...song,title:'Daybreak',isrc:undefined,key:'file:'+'c'.repeat(64),version:undefined};
const store={...song,title:'Growth',key:'store:701',version:undefined,isrc:'code-B'};
const reviewed=[song,file,store];
const catalog=indexPack({format:'checkpoints.v1',name:'Test entries',tracks:reviewed.map(t=>({...t,points:[{time:32,label:'Break'}]}))});
const cases=[
  ['Original in the first playlist',song,true],
  ['Another playlist, same recording',{...song,playlist:'Gym'},true],
  ['Metadata renamed, same ID and version',{...song,title:'Night Drive (Original)'},true],
  ['Duration rounding in a player',{...song,durationMs:80054},true],
  ['Identical file saved under a new name',{...file,title:'New name'},true],
  ['Music item has a store ID and no recording code',{...store,isrc:undefined},true],
  ['Remix with identical artist and title',{...song,key:'soundcloud:232',isrc:'code-C'},false],
  ['Remaster shares a code but has a later intro',{...store,key:'store:702',durationMs:82700},false],
  ['Same upload replaced by a cut of the same length',{...song,version:v2},false],
  ['Preview only',{...song,durationMs:30000,preview:true},false],
  ['Same ID with two extra seconds',{...store,durationMs:82000},false],
  ['Another provider with the same numeric ID',{...song,key:'store:231',version:undefined},false],
  ['Music library ID only',{...store,key:'pid:701'},false],
  ['A different file with the same name',{...file,key:'file:'+'d'.repeat(64)},false],
  ['Track with no submitted checkpoints',{...song,title:'New song',key:'soundcloud:999',isrc:'code-E'},false]
];
const algorithms={
  name:t=>reviewed.some(x=>x.title===t.title&&x.artist===t.artist),
  code:t=>!!t.isrc&&reviewed.some(x=>x.isrc===t.isrc),
  id:t=>reviewed.some(x=>x.key===t.key),
  guarded:t=>!!match(catalog,t)
};
const methods={};
for(const [model,decide] of Object.entries(algorithms)){
  const summary={correct:0,wrong:0,missed:0,declined:0};
  for(const [,item,shouldLoad] of cases)summary[decide(item)?(shouldLoad?'correct':'wrong'):(shouldLoad?'missed':'declined')]++;
  methods[model]=summary;
}
assert.deepEqual(methods.guarded,{correct:6,wrong:0,missed:0,declined:9});
for(const key of ['name','id','code'])assert.ok(methods[key].wrong>0);
const result=cases.map(([label,item,expected])=>({label,expected,...Object.fromEntries(Object.entries(algorithms).map(([key,fn])=>[key,fn(item)]))}));
console.log(JSON.stringify({kind:'scripted identity challenge',methods,cases:result},null,2));
