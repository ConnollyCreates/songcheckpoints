// The same catalog runs in Safari, in the native SoundCloud sheet and in the trial.
// An accepted pack is data only. Its name never grants it a creator role.
(() => {
'use strict';
const format='checkpoints.v1',maxBytes=500000,maxTracks=500;
const eligible=key=>typeof key==='string'&&/^(?:(?:store|soundcloud):[1-9]\d{0,19}|file:[a-f0-9]{64})$/.test(key);
function requireValue(ok){if(!ok)throw Error('This checkpoint pack is incomplete or incompatible.');}
function text(value,max) {
  requireValue(typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value));
  return value.trim();
}
function indexPack(input) {
  const pack=typeof input==='string'?(requireValue(input.length<=maxBytes),JSON.parse(input)):input;
  requireValue(pack?.format===format&&Array.isArray(pack.tracks)&&pack.tracks.length>0&&pack.tracks.length<=maxTracks);
  const name=text(pack.name,60);requireValue(name.length>0);
  const entries=new Map();
  for(const item of pack.tracks){
    const {key,durationMs,points,version}=item||{};
    requireValue(eligible(key)&&!entries.has(key)&&Number.isSafeInteger(durationMs)&&durationMs>=500&&durationMs<=86400000);
    requireValue(Array.isArray(points)&&points.length>0&&points.length<=100);
    const track={key,durationMs};
    if(version!==undefined){
      requireValue(key.startsWith('soundcloud:')&&typeof version==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(version));
      track.version=version;
    }
    let last=-1;
    track.points=points.map(point=>{
      const {time,label}=point||{};
      requireValue(Number.isFinite(time)&&time>=0&&time*1000<=durationMs-500&&time-last>=.049999);
      last=time;
      return {time,label:text(label,70)};
    });
    entries.set(key,track);
  }
  const index={name,entries};
  requireValue(new TextEncoder().encode(serialize(index)).length<=maxBytes);
  return index;
}
function serialize(index){return JSON.stringify({format,name:index.name,tracks:[...index.entries.values()]});}
function match(index,recording){
  if(!index||!recording||recording.preview)return null;
  const {key,durationMs,version}=recording;
  const sheet=index.entries.get(key);
  if(!sheet||!Number.isFinite(durationMs)||durationMs<=0||Math.abs(durationMs-sheet.durationMs)>350||
     (sheet.version&&sheet.version!==version)||sheet.points.at(-1).time*1000>durationMs-450)return null;
  return sheet;
}
function resolve(recording,{personal,accepted,examples,muted}={}){
  if(personal?.length)return {source:'personal',name:'My checkpoints',points:personal.map(p=>({...p}))};
  if(!muted)for(const [source,index] of [['shared',accepted],['example',examples]]){
    const hit=match(index,recording);
    if(hit)return {source,name:index.name,points:hit.points.map(p=>({...p}))};
  }
  return {source:'none',name:'',points:[]};
}
globalThis.CheckpointCatalog=Object.freeze({format,eligible,indexPack,match,resolve,serialize,maxTracks,maxBytes});
})();
