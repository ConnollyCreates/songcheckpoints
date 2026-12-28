// Catalog and playlist shortcuts are independent of playback and of personal marks.
// A provider-owned set is always resolved anew. Only the selected recording is remembered.
(() => {
'use strict';
const Catalog=globalThis.CheckpointCatalog;
const {sourceLink}=globalThis.CheckpointCloud;
const $=name=>document.getElementById(name);
const storageKey='checkpoints/sc/collection/v1',setExample='https://soundcloud.com/nasa/sets/apollo-sounds';
const number=/^[1-9]\d{0,19}$/;
const versionOf=item=>/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(item?.last_modified)?item.last_modified:undefined;
const format=Catalog.format;
// Hand-authored navigation examples for public historical speech. The two cuts
// of the landing call deliberately have distinct IDs, lengths and cue sheets.
const examples=Catalog.indexPack({format,name:'Apollo field notes',tracks:[
  [172374176,13529,[2.3,'Goodnight'],[5.9,'Holiday greeting'],[9.6,'The good Earth']],
  [172374177,24862,[2.5,'Countdown'],[11.7,'Liftoff'],[20.6,'Tower clear']],
  [172374183,14857,[2.8,'Tranquility Base'],[4.4,'Landing call'],[6.2,'Houston replies'],[9.5,'Relief']],
  [172374186,5432,[1.9,'Tranquility Base'],[3.5,'Landing call']],
  [172374187,8814,[2.8,'Ground control'],[5.6,'Crew reply']],
  [172374190,4483,[1.25,'Weather testing'],[3.3,'Response']],
  [172374191,17156,[2.9,'Repeat request'],[5.3,'Second report'],[7.9,'Power fault'],[14.2,'Stand by']],
  [172374192,10890,[2.6,'National goal'],[6.5,'Lunar landing'],[8.4,'Safe return']],
  [172374194,20134,[3.8,'The challenge'],[7.8,'Countdown'],[13.4,'Liftoff']],
  [172374196,27135,[4.8,'The challenge'],[8.5,'The goal'],[15.7,'Commitment'],[22.4,'Closing words']],
  [172034745,13029,[4.3,'Small step'],[8.9,'Giant leap']]
].map(([id,durationMs,...cues])=>({key:'soundcloud:'+id,durationMs,version:'2025-12-31T15:26:08Z',
  points:cues.map(([time,label])=>({time,label}))}))});
function create({host,records,open,warning}){
  let sets=[],muted=new Set(),accepted=null,review=null,download=null,clearing=false;
  const names=new Map();
  try{
    const data=JSON.parse(host?window.checkpointCollection||'{}':localStorage.getItem(storageKey)||'{}');
    if(Array.isArray(data.sets))sets=data.sets.filter(s=>number.test(s?.id)&&sourceLink(s.link)&&
      number.test(s.recording)&&Number.isSafeInteger(s.index)&&s.index>=0&&typeof s.title==='string').slice(0,12);
    if(Array.isArray(data.muted))muted=new Set(data.muted.filter(id=>number.test(id)));
    if(data.accepted){
      accepted=Catalog.indexPack(data.accepted);
      for(const key of accepted.entries.keys()){
        const name=data.names?.[key];
        if(typeof name==='string')names.set(key,name.slice(0,60));
      }
    }
  }catch{warning()}
  function persist(){
    try{
      const data=JSON.stringify({sets,muted:[...muted],accepted:accepted?JSON.parse(Catalog.serialize(accepted)):null,names:Object.fromEntries(names)});
      if(host)host.postMessage({kind:'collection',data});
      else localStorage.setItem(storageKey,data);
    }catch{warning()}
  }
  function showSets(){
    $('sets').replaceChildren();$('recent-sets').hidden=!sets.length;
    for(const s of sets){
      const row=document.createElement('div');
      const go=document.createElement('button');go.className='resume';
      go.textContent=s.title;
      const meta=document.createElement('small');meta.textContent='Reopen · '+(s.subtitle||'Track '+(s.index+1));go.append(meta);
      go.onclick=()=>open(s.link,{resume:s});
      const remove=document.createElement('button');remove.className='forget';remove.textContent='×';
      remove.setAttribute('aria-label','Remove shortcut to '+s.title);
      remove.onclick=()=>{sets=sets.filter(p=>p.id!==s.id);persist();showSets()};
      row.append(go,remove);$('sets').append(row);
    }
  }
  function remember(s){
    if(!s.isSet||!s.track||!s.source?.id)return;
    const row={id:s.source.id,link:s.link,title:s.listName||'SoundCloud playlist',index:s.index,
      recording:s.track.id,subtitle:s.track.title};
    sets=[row,...sets.filter(p=>p.id!==row.id)].slice(0,12);
    persist();showSets();
  }
  function lookup(track,item,preview,personal){
    const key='soundcloud:'+track.id;
    const target={key,durationMs:Math.round(track.duration*1000),version:versionOf(item),preview};
    const suggestion=Catalog.resolve(target,{accepted,examples});
    if(suggestion.source==='shared')suggestion.name=names.get(key)||suggestion.name;
    const match=Catalog.resolve(target,{personal,accepted,examples,muted:muted.has(track.id)});
    if(match.source==='shared')match.name=suggestion.name;
    return {target,suggestion,match};
  }
  function toggle(id,hide){
    if(hide)muted.add(id);else muted.delete(id);
    persist();
  }
  function exportTracks(){
    const tracks=[];
    for(const [id,record] of Object.entries(records)){
      if(!record.durationMs||!record.points?.length)continue;
      tracks.push({key:'soundcloud:'+id,durationMs:record.durationMs,version:record.version,points:record.points});
    }
    return tracks;
  }
  function active(){
    $('pack-active').textContent=accepted?accepted.entries.size+' shared recording'+(accepted.entries.size===1?'':'s')+' on this device.':'No added packs yet.';
    $('clear-pack').hidden=!accepted;
    $('clear-pack').textContent='Remove added checkpoints';clearing=false;
  }
  function reset(){
    review=null;
    $('pack-summary').textContent='';
    $('accept-pack').hidden=$('copy-pack').hidden=$('download-pack').hidden=true;
    if(download){URL.revokeObjectURL(download);download=null}
    active();
  }
  function inspect(){
    reset();
    try{
      const data=$('pack-json').value;
      const index=Catalog.indexPack(data);
      const tracks=[...index.entries.values()].filter(t=>t.key.startsWith('soundcloud:'));
      if(!tracks.length){$('pack-summary').textContent='No SoundCloud recordings here. Use the iPhone Music library for Apple Music or Files packs.';return;}
      const combined=new Map(accepted?.entries);
      let updated=0;
      for(const t of tracks){if(combined.has(t.key))updated++;combined.set(t.key,t)}
      let next;
      try{next=Catalog.indexPack({format,name:'Shared',tracks:[...combined.values()]})}catch{
        $('pack-summary').textContent='These packs together exceed 500 recordings or 500 KB. Try a smaller pack.';return;
      }
      review={next,name:index.name,tracks,data};
      const total=tracks.reduce((n,t)=>n+t.points.length,0);
      $('pack-summary').textContent='“'+index.name+'” · '+tracks.length+' recording'+(tracks.length===1?'':'s')+' · '+total+
        ' cues · '+updated+' shared updates. Unverified source. Your marks stay unchanged.'+
        (tracks.length!==index.entries.size?' Only SoundCloud entries will be added here.':'');
      $('accept-pack').hidden=false;
    }catch{$('pack-summary').textContent='Choose a valid checkpoint pack, up to 500 KB.'}
  }
  $('pack-json').oninput=reset;
  $('pack-file').onchange=async event=>{
    const file=event.target.files?.[0];if(!file)return;
    reset();event.target.value='';
    try{
      if(file.size>Catalog.maxBytes)throw Error();
      $('pack-json').value=await file.text();inspect();
    }catch{$('pack-summary').textContent='Choose a readable JSON file under 500 KB.'}
  };
  $('review-pack').onclick=inspect;
  $('accept-pack').onclick=()=>{
    if(!review||review.data!==$('pack-json').value){reset();return;}
    accepted=review.next;
    for(const t of review.tracks)names.set(t.key,review.name);
    persist();reset();$('pack-json').value='';
    $('pack-summary').textContent='Ready. Matching recordings will load these cues when you play them.';
  };
  $('clear-pack').onclick=()=>{
    if(!clearing){clearing=true;$('clear-pack').textContent='Tap again to remove shared cues only';return;}
    accepted=null;names.clear();persist();reset();
  };
  $('export-pack').onclick=()=>{
    reset();
    const tracks=exportTracks();
    if(!tracks.length){$('pack-summary').textContent='Mark a full recording or reopen a previously marked track first.';return;}
    try{
      const content=Catalog.serialize(Catalog.indexPack({format,name:'Shared checkpoints',tracks}));
      $('pack-json').value=content;
      $('copy-pack').hidden=false;
      $('pack-summary').textContent=tracks.length+' marked recording'+(tracks.length===1?'':'s')+' ready. Check your labels before sharing.';
      if(!host){
        download=URL.createObjectURL(new Blob([content],{type:'application/json'}));
        $('download-pack').href=download;$('download-pack').hidden=false;
      }
    }catch{$('pack-summary').textContent='Check your times and labels. Packs allow up to 500 recordings, 100 cues each and 500 KB total.'}
  };
  $('copy-pack').onclick=async()=>{
    const field=$('pack-json');
    try{await navigator.clipboard.writeText(field.value);$('pack-summary').textContent='Copied. Share this text with a listener.'}
    catch{field.focus();field.select();$('pack-summary').textContent='Text selected. Tap Copy to share it.'}
  };
  // Fragments are decoded locally. They never become a redirect or HTML and
  // opening the invitation does not contact SoundCloud or authorize the sender.
  const maxCode=16000;
  let pending=null;
  function receive(input){
    const text=typeof input==='string'?input.trim():'';
    if(!text.startsWith('SC-CUES:')&&!text.includes('#cues='))return false;
    try{
      if(text.length>maxCode+500)throw Error();
      const encoded=text.startsWith('SC-CUES:')?text.slice(8):text.slice(text.indexOf('#cues=')+6);
      if(!/^[a-zA-Z0-9_-]+$/.test(encoded)||encoded.length>maxCode)throw Error();
      const plain=atob(encoded.replaceAll('-','+').replaceAll('_','/'));
      const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(plain,c=>c.charCodeAt(0))));
      if(!data||typeof data.id!=='string'||!number.test(data.id)||!data.url||sourceLink(data.url)!==data.url||
        (data.url.startsWith('https://soundcloud.com/')&&!data.url.includes('/sets/')))throw Error();
      const index=Catalog.indexPack({...data.pack,name:'Playlist notes'});
      if([...index.entries.keys()].some(key=>!key.startsWith('soundcloud:')))throw Error();
      pending={url:data.url,id:data.id,index};
      const count=index.entries.size,pointCount=[...index.entries.values()].reduce((n,v)=>n+v.points.length,0);
      $('incoming-summary').textContent=count+' recording'+(count===1?'':'s')+' · '+pointCount+' checkpoints';
      $('incoming-link').textContent=data.url;
      $('link').value='';$('error').hidden=true;
      $('incoming').showModal();
    }catch{
      pending=null;$('error').textContent='This invitation isn’t valid. Ask for a new playlist link.';$('error').hidden=false;
      $('link').value='';
    }
    return true;
  }
  function acceptOffer(offer,list){
    const ids=new Set(list.map(t=>'soundcloud:'+t?.id));
    const combined=new Map(accepted?.entries);
    for(const [key,t] of offer.index.entries){
      if(!ids.has(key))return false;
      combined.set(key,t);
    }
    let next;
    try{next=Catalog.indexPack({format,name:'Shared',tracks:[...combined.values()]})}
    catch{return false}
    accepted=next;
    for(const key of offer.index.entries.keys())names.set(key,'Playlist notes');
    persist();reset();return true;
  }
  $('receive').onclick=()=>{
    const offer=pending;pending=null;$('incoming').close();
    if(offer)open(offer.url,{offer});
  };
  $('decline').onclick=()=>$('incoming').close();
  // Closing is asynchronous. A newly opened review owns its own selection.
  $('incoming').onclose=()=>{if(!$('incoming').open)pending=null};
  function invite(s){
    if(!s?.isSet||!s.source?.id)return;
    const ids=new Set(s.list.map(t=>'soundcloud:'+t?.id));
    const tracks=exportTracks().filter(t=>ids.has(t.key));
    const target=$('invite-code');
    target.value='';$('invite-note').textContent='';
    target.hidden=$('copy-invite').hidden=true;
    if(!tracks.length){
      $('invite-summary').textContent='Add a checkpoint on this playlist first. Only your personal marks are included.';
    }else try{
      const pack=JSON.parse(Catalog.serialize(Catalog.indexPack({format,name:'Playlist notes',tracks})));
      const data=new TextEncoder().encode(JSON.stringify({url:s.link,id:s.source.id,pack}));
      if(data.length>maxCode*.75)throw Error();
      const code=btoa(String.fromCharCode(...data)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      const file=!host&&location.protocol==='file:';
      const page=host?'https://song-checkpoints-listen.vastcarol128.chatgpt.site/':location.origin+location.pathname;
      target.value=file?'SC-CUES:'+code:page+'#cloud='+code;
      target.hidden=$('copy-invite').hidden=false;
      $('invite-summary').textContent=tracks.length+' marked recording'+(tracks.length===1?'':'s')+' in this set. Includes the public link, IDs, durations, version dates, times and labels. Review labels before sharing.';
      $('invite-note').textContent=file?'Paste this code in the SoundCloud link field on another device.':
        'Anyone with this link can read these labels and times. The recipient reviews them before adding them.';
    }catch{$('invite-summary').textContent='Too large for a link, or a timing is invalid. Export a pack from the library instead.'}
    $('invite').showModal();
  }
  $('close-invite').onclick=()=>$('invite').close();
  $('copy-invite').onclick=async()=>{
    const target=$('invite-code');
    try{await navigator.clipboard.writeText(target.value);$('invite-note').textContent='Invitation copied. Share it with your listener.'}
    catch{target.focus();target.select();$('invite-note').textContent='Text selected. Tap Copy to share it.'}
  };
  $('sample-set').onclick=()=>open(setExample);
  $('study-link').hidden=!!host;
  showSets();active();
  return {remember,lookup,toggle,showSets,invite,receive,acceptOffer};
}
globalThis.CloudLibrary=Object.freeze({create,setExample,examples});
})();
