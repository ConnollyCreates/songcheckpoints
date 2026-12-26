// Keep each SoundCloud track or public set in its own session with a separate marker store.
// The official widget owns all media. Only user-supplied public links enter it.
(() => {
'use strict';
const {next,previous,normalize,limit}=globalThis.CheckpointRules;
const reserved=new Set(['discover','stream','search','you','charts','upload','settings','stations','pages','groups','tags','sets','signin','messages','terms-of-use','people']);
const tabs=new Set(['sets','reposts','tracks','likes','albums','popular-tracks','followers','following','comments','spotlight','station']);
const digits=/^[1-9]\d{0,19}$/;
function sourceLink(input, allowSets=true) {
  if(typeof input!=='string'||input.length>3000)return null;
  const links=input.match(/https?:\/\/[^\s<>"“”]+/gi);
  if(links?.length>1)return null;
  let value=(links?.[0]||input.trim()).replace(/[.,!?;:)\]}’]+$/,'');
  if(/^(?:(?:www|m|on)\.)?soundcloud\.com\//i.test(value))value='https://'+value;
  if(!/^https?:\/\/[a-z.]+\//i.test(value)||value.includes('\\')||/\/\.{1,2}(?:\/|$)/.test(value))return null;
  let url;
  try{url=new URL(value)}catch{return null;}
  if(url.username||url.password||url.port||url.searchParams.has('secret_token'))return null;
  const path=url.pathname.replace(/\/$/,'');
  if(['on.soundcloud.com','soundcloud.app.goo.gl'].includes(url.hostname)){
    return /^\/[a-zA-Z0-9_-]{4,160}$/.test(path)?'https://'+url.hostname+path:null;
  }
  if(!['m.soundcloud.com','www.soundcloud.com','soundcloud.com'].includes(url.hostname))return null;
  const set=path.match(/^\/([\w-]{1,150})\/sets\/[\w-]{1,250}$/);
  if(allowSets&&set&&!reserved.has(set[1].toLowerCase()))return 'https://soundcloud.com'+path;
  const match=path.match(/^\/([\w-]{1,150})\/([\w-]{1,250})$/);
  if(!match||reserved.has(match[1].toLowerCase())||tabs.has(match[2].toLowerCase()))return null;
  return 'https://soundcloud.com'+path;
}
const trackLink=input=>sourceLink(input,false);
function embedSource(response) {
  // Treat oEmbed as untrusted data. Never inject HTML received over the network.
  const src=typeof response?.html==='string'&&response.html.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i);
  if(!src)return null;
  try{
    const frame=new URL(src[1].replaceAll('&amp;','&'));
    if(frame.origin!=='https://w.soundcloud.com'||frame.pathname!=='/player/'||
        frame.searchParams.has('secret_token'))return null;
    const key=frame.searchParams.get('url')||'';
    const match=key.match(/^https?:\/\/api\.soundcloud\.com\/(tracks|playlists)\/([1-9]\d{0,19})$/);
    return match?{kind:match[1],id:match[2]}:null;
  }catch{return null;}
}
function embedId(response) {
  const source=embedSource(response);
  return source?.kind==='tracks'?source.id:null;
}
function fromWidget(item,ms,expectedId) {
  const id=String(item?.id||''),link=trackLink(item?.permalink_url);
  const length=Number(ms)>0?Number(ms):Number(item?.duration);
  if(!link?.startsWith('https://soundcloud.com/')||!digits.test(id)||(expectedId&&id!==expectedId)
      ||item.policy==='BLOCK'||item.sharing==='private'||item.streamable===false
      ||!Number.isFinite(length)||length<=0)return null;
  return {id,title:String(item.title||'Untitled').slice(0,180),artist:String(item.user?.username||'SoundCloud').slice(0,100),
    link,duration:length/1000};
}
const loadMarks=(list,duration)=>normalize(list,duration);
function plan(direction,seconds,marks,duration) {
  const result=direction==='next'?next(seconds,marks,duration):previous(seconds,marks);
  return typeof result==='number'?limit(result,duration):0;
}
// Events and async getters can report the old time after a seek. Keep a
// separate requested destination, then release it on confirmation or expiry.
class SeekCursor {
  constructor(duration){this.duration=duration;this.actual=0;this.pending=null;this.missed=false;}
  get value(){return this.pending?.time??this.actual;}
  request(at,now){
    if(!Number.isFinite(at))return;
    this.pending={time:limit(at,this.duration),expires:now+4500};
    this.missed=false;
  }
  observe(ms,now){
    if(!Number.isFinite(ms)||ms<0||ms>(this.duration+1)*1000)return;
    this.actual=Math.min(ms/1000,this.duration);
    if(!this.pending)return;
    if(Math.abs(this.actual-this.pending.time)<.45)this.pending=null;
    else this.expire(now);
  }
  expire(now){
    if(this.pending&&now>=this.pending.expires){this.pending=null;this.missed=true;}
  }
}
globalThis.CheckpointCloud=Object.freeze({sourceLink,embedSource,trackLink,embedId,fromWidget,loadMarks,plan,SeekCursor});
})();
