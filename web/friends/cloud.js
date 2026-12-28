// Playback runs entirely in SoundCloud's official player. The local app stores
// public permalinks and the listener's marks, never a copy of the stream.
(() => {
'use strict';
const {drop,limit,format,cueAt}=globalThis.CheckpointRules;
const {sourceLink,trackLink,embedSource,fromWidget,loadMarks,plan,SeekCursor}=globalThis.CheckpointCloud;
const $=id=>document.getElementById(id);
const host=window.webkit?.messageHandlers?.checkpointHost;
const clock=()=>performance.now();
const key='checkpoints/sc/v1';
const sample='https://soundcloud.com/nasa/sts-131-sound-of-launch';
const external='https://w.soundcloud.com/player/';
const say=(message,error=false,transport=false)=>{
  $('status').textContent=message;
  $('status').dataset.type=transport?'transport':'action';
  $('status').classList.toggle('error',error);
};
function post(kind,values={}){
  if(!host)return;
  try{host.postMessage({kind,...values})}catch{}
}
function warning(){
  $('storage').hidden=false;
  $('storage').textContent='Storage is unavailable. Keep this screen open to retain your new checkpoints.';
}
function button(cls,text,action){
  const item=document.createElement('button');
  item.className=cls;
  item.textContent=text;
  item.onclick=action;
  return item;
}
function symbol(id){
  const tag=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(tag.namespaceURI,'use');
  use.setAttribute('href','#i-'+id);tag.append(use);
  return tag;
}
let records=Object.create(null);
const archived=Object.create(null);
const revision=(id,r)=>id+'/'+r.durationMs+'/'+(r.version||'');
try{
  const data=JSON.parse(host?window.checkpointSaved||'{}':localStorage.getItem(key)||'{}');
  for(const [id,r] of Object.entries(data._versions||{})){
    if(/^[1-9]\d{0,19}\/\d+\/[\d:T.Z-]*$/.test(id)&&r?.points&&r?.durationMs)archived[id]=r;
  }
  for(const [id,r] of Object.entries(data)){
    if(!/^[1-9]\d{0,19}$/.test(id)||typeof r?.title!=='string'||!trackLink(r.link))continue;
    const points=loadMarks(r.points,0);
    if(points.length)records[id]={title:r.title.slice(0,180),link:trackLink(r.link),points,durationMs:r.durationMs,version:r.version,updated:Number(r.updated)||0};
  }
}catch{warning();}
let playlists;
let session=null, sdkPromise=null, dragging=false, editAt=-1, draft=0, forgetting=null;
const {profile,sameAudio}=MusicCollections;
const library=window.CloudLibrary.create({host,records,open:openTrack,warning});
function showRecords(){
  const list=Object.entries(records).sort((a,b)=>b[1].updated-a[1].updated);
  $('saved').hidden=!list.length;
  $('recordings').replaceChildren();
  for(const [id,r] of list){
    const row=document.createElement('div');
    const item=button('reopen',r.title,()=>openTrack(r.link,{id}));
    const details=document.createElement('small');
    details.textContent=r.points.length+' checkpoint'+(r.points.length===1?'':'s');
    const remove=button('forget','×',()=>{
      forgetting=id;
      $('forget-title').textContent=r.title;
      $('confirm').showModal();
    });
    remove.setAttribute('aria-label','Forget '+r.title);
    item.append(details);row.append(item,remove);$('recordings').append(row);
  }
}
function persist(){
  const data=JSON.stringify(Object.keys(archived).length?{...records,_versions:archived}:records);
  try{
    if(host)host.postMessage({kind:'marks',data});
    else localStorage.setItem(key,data);
  }catch{warning();}
}
$('keep').onclick=()=>$('confirm').close();
$('forget').onclick=()=>{
  if(forgetting&&records[forgetting]){
    for(const id of Object.keys(archived))if(id.startsWith(forgetting+'/'))delete archived[id];
    delete records[forgetting];persist();showRecords();
  }
  $('confirm').close();
};
$('confirm').onclose=()=>{if(!$('confirm').open)forgetting=null};
function storePoints(s){
  if(s!==session||!s.track||s.preview)return;
  const {id,link,title}=s.track;
  s.points=loadMarks(s.points,s.track.duration);
  // A preview may omit the end of a track the listener marked earlier.
  const points=loadMarks([...s.points,...s.outside],0);
  const previous=records[id];
  if(previous&&!sameAudio(previous,s.target))archived[revision(id,previous)]=previous;
  delete archived[revision(id,s.target)];
  if(points.length)records[id]={title,link,points,updated:Date.now(),
    durationMs:s.preview?records[id]?.durationMs:s.target.durationMs,
    version:s.preview?records[id]?.version:s.target.version};
  else delete records[id];
  if(!s.points.length&&s.suggestion.points.length)library.toggle(id,true);
  s.selected={source:s.points.length?'personal':'none'};
  persist();
  renderCues(s);
}
function enableForm(on){
  $('open').disabled=!on;
  if(on)playlists?.field();else $('open').textContent='Opening…';
  $('homeLists').inert=$('chooser').inert=!on;
  $('opening').textContent='Opening SoundCloud…';
  $('link').disabled=!on;
  $('sample').disabled=!on;
  $('opening').hidden=on;
  $('abort').hidden=on;
  $('recordings').inert=$('sets').inert=$('pack-tools').inert=!on;
  $('sample-set').disabled=!on;$('paste-open').disabled=!on;
}
function unload(){
  const old=session;
  $('flash').hidden=true;
  session=null;
  if(old){
    clearTimeout(old.timeout);clearTimeout(old.saving);clearTimeout(old.refreshList);clearTimeout(old.readWait);clearTimeout(old.playWait);clearInterval(old.timer);
    old.request.abort();
    if(old.widget){
      try{old.widget.pause();}catch{}
      for(const event of old.bound)try{old.widget.unbind(event)}catch{}
    }
    if(!host&&navigator.mediaSession){
      for(const name of old.mediaActions)try{navigator.mediaSession.setActionHandler(name,null)}catch{}
      try{navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null;}catch{}
    }
    post('closed');
  }
  dragging=false;editAt=-1;
  $('edit').close();$('help').close();$('invite').close();
  $('queue').hidden=true;
  $('widget').replaceChildren();
  $('player').classList.remove('preparing','blocked');
  $('providerNotice').hidden=true;
  $('drop').disabled=true;
  $('retry').hidden=true;
  $('marks').replaceChildren();
  $('change').hidden=$('player').hidden=true;
  $('entry').hidden=false;
  $('error').hidden=$('expand').hidden=true;
  enableForm(true);showRecords();
}
function fail(s,message,expand=false){
  if(session!==s)return;
  const link=s.link;
  unload();
  $('link').value=link;
  $('connect').hidden=false;playlists?.field();
  $('error').textContent=message;$('error').hidden=false;
  if(expand){$('expand').href=link;$('expand').hidden=false;}
}
function sdk(){
  if(window.SC?.Widget)return Promise.resolve(window.SC);
  if(sdkPromise)return sdkPromise;
  sdkPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=external+'api.js';script.async=true;script.referrerPolicy='no-referrer';
    const failed=()=>{script.remove();sdkPromise=null;reject(Error('widget'))};
    const watchdog=setTimeout(failed,15000);
    script.onload=()=>{clearTimeout(watchdog);if(window.SC?.Widget)resolve(window.SC);else failed()};
    script.onerror=()=>{clearTimeout(watchdog);failed()};
    document.head.append(script);
  });
  return sdkPromise;
}
async function resolveTrack(s){
  // A numeric ID gives stable saved cues even after a display name changes.
  // Full permalinks are also legal widget inputs when oEmbed is unreachable.
  const timeout=setTimeout(()=>s.request.abort(),6500);
  try{
    const api='https://soundcloud.com/oembed?format=json&url='+encodeURIComponent(s.link);
    const response=await fetch(api,{signal:s.request.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(response.ok){
      const data=await response.json();
      const source=embedSource(data);
      if(source){
        if(typeof data.title==='string')s.listName=data.title.slice(0,140);
        return source;
      }
      s.unsupported=true;
    }
  }catch{}finally{clearTimeout(timeout);}
  return null;
}
function frameReady(s,options,unavailable){
  const widget=s.widget;
  if(!s.isSet){readTrack(s,options.id||s.source?.id,unavailable);return;}
  widget.getSounds(list=>{
    if(session!==s)return;
    if(!Array.isArray(list)||!list.length){fail(s,unavailable);return;}
    if(options.offer&&!library.acceptOffer(options.offer,list)){
      fail(s,'The playlist or pack changed, or your collection is full. No checkpoints were added.');return;
    }
    s.list=list;
    completeList(s);
    widget.getCurrentSoundIndex(i=>{
      if(session!==s)return;
      const resume=options.resume;
      if(resume&&!options.refreshed&&String(list[i]?.id)!==resume.recording){
        // The owner may have reordered or trimmed the playlist. Reload paused
        // with the new start index. Widget.skip would begin playback.
        const found=list.findIndex(t=>String(t?.id)===resume.recording);
        const start=found<0?0:found;
        if(i!==start){openTrack(s.link,{row:s.row,resume:{...resume,index:start},refreshed:true});return;}
      }
      // The widget clears callbacks after delivering a getter. Re-entering
      // getCurrentSoundIndex in its own callback loses the second read.
      queueMicrotask(()=>readTrack(s,null,unavailable));
    });
  });
}
function changing(s){
  ++s.check;
  clearTimeout(s.saving);s.saving=null;
  clearTimeout(s.playWait);clearTimeout(s.readWait);
  $('edit').close();editAt=-1;dragging=false;
  $('controls').inert=true;$('drop').disabled=true;
  $('marks').replaceChildren();$('ticks').replaceChildren();
  say('Checking this recording…');
  $('count').textContent='–';$('now-cue').textContent='';
  $('source-info').textContent='Checking this recording…';
  $('toggle-suggestions').hidden=true;
  $('track-title').textContent='Loading next recording…';$('artist').textContent='';
  $('source-link').removeAttribute('href');
  $('queue').inert=true;$('queueBody').replaceChildren();
  s.track=null;s.playing=false;s.points=[];s.outside=[];s.started=false;s.blocked=false;
  $('providerNotice').hidden=true;
}
// Only getCurrentSound can confirm the identity of a new recording. SoundCloud
// can emit PAUSE / FINISH for the old item after changing the current index.
// Ignore those timestamps and cancel stale asynchronous reads and editor state.
function unavailableInSet(s,i,item){
  clearTimeout(s.timeout);clearInterval(s.timer);
  s.index=i;s.blocked=true;s.list[i]=item;s.expectedPlay=null;
  $('player').classList.remove('preparing');
  $('player').classList.add('blocked');
  $('entry').hidden=true;$('player').hidden=$('change').hidden=false;
  $('queue').hidden=false;$('controls').inert=false;$('queue').inert=false;
  $('track-title').textContent='Track '+(i+1)+' unavailable';
  $('artist').textContent='';
  $('remote').textContent='';
  $('retry').hidden=true;
  $('drop').disabled=true;
  showQueue(s);
  playlists?.remember(s);playlists?.display(s);
  say('SoundCloud can’t play this recording here. Choose another track.',false,true);
  if(!host&&navigator.mediaSession)try{
    navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null;
  }catch{}
  post('closed');window.scrollTo(0,0);
}
function readTrack(s,expected,unavailable){
  if(session!==s)return;
  const ticket=++s.read,readingSince=clock();
  const current=()=>s===session&&ticket===s.read;
  changing(s);
  const widget=s.widget;
  const message=unavailable||'This recording is unavailable in the embedded player. Try another track.';
  clearTimeout(s.timeout);s.timeout=setTimeout(()=>fail(s,message),18000);
  function retry(){
    if(current())s.readWait=setTimeout(read,200);
  }
  function read(){
    if(!current())return;
    const load=i=>{
      if(!current())return;
      widget.getCurrentSound(item=>{
        if(!current())return;
        const verified=s.isSet&&item?.id&&String(s.list[i]?.id)===String(item.id);
        if(verified&&(item.policy==='BLOCK'||item.sharing==='private'||item.streamable===false)){
          unavailableInSet(s,i,item);return;
        }
        if(s.isSet&&(!item?.permalink_url||!verified||
          (expected&&String(item.id)!==expected&&clock()-readingSince<2300))){
          retry();return;
        }
        widget.getDuration(ms=>{
          if(!current())return;
          const track=fromWidget(item,ms,expected);
          if(!track){
            if(s.isSet&&!ms&&!item?.duration){retry();return;}
            fail(s,message);return;
          }
          clearTimeout(s.timeout);
          s.index=i;s.track=track;s.cursor=new SeekCursor(track.duration);
          s.lastPaint=s.lastEvent=s.lastPublish=0;
          s.preview=item.policy==='SNIP'||Number(item.duration)>ms+2000;
          const fresh=library.lookup(track,item,s.preview,[]).target;
          let compatible=records[track.id];
          if(!sameAudio(compatible,fresh)){
            compatible=null;
            if(!s.preview){
              const other=archived[revision(track.id,fresh)];
              if(sameAudio(other,fresh))compatible=other;
            }
          }
          s.outside=compatible?.points?.filter(p=>p.time>=track.duration)||[];
          const personal=loadMarks(compatible?.points,track.duration);
          const {target,match,suggestion}=library.lookup(track,item,s.preview,personal);
          s.target=target;s.suggestion=suggestion;s.selected=match;
          s.points=match.points;
          if(s.sample&&track.id==='172461637'&&!s.points.length){
            s.points=loadMarks([{time:3,label:'Countdown'},{time:8,label:'Launch'},{time:14,label:'Climb'}],track.duration);
            s.selected={source:'example',name:'Launch notes'};
          }
          // An old, locally marked track can be exported after a full reopen.
          const old=records[track.id];
          if(old&&!old.durationMs&&!s.preview){
            old.durationMs=target.durationMs;old.version=target.version;persist();
          }
          if(s.isSet){s.list[i]=item;showQueue(s);if(s.source?.kind==='playlists')library.remember(s);}
          playlists?.remember(s);
          $('controls').inert=false;$('queue').inert=false;
          present(s,s.preview);
          if(s.isSet){
            widget.getPosition(t=>{if(current())observe(s,t,true)});
            confirmPlayback(s);
          }
        });
      });
    };
    if(s.isSet)widget.getCurrentSoundIndex(load);else load(0);
  }
  read();
}
function showQueue(s){
  const selector=$('song-picker');selector.replaceChildren();
  s.list.forEach((item,i)=>{
    const title=item?.sharing==='private'?'Private track':item?.title||'Track '+(i+1);
    const option=new Option((i+1)+' · '+title,String(i));
    option.disabled=item?.policy==='BLOCK'||item?.sharing==='private'||item?.streamable===false;
    selector.add(option);
  });
  selector.value=String(s.index);
  $('queue-label').textContent='Track '+(s.index+1)+' of '+s.list.length+'  ▾';
  $('prev-song').disabled=s.index<=0;
  $('next-song').disabled=s.index+1>=s.list.length;
}
// The widget initially knows every ID but can supply song titles in batches.
function completeList(s) {
  const waits=[380,900,1800,3500,6500,14000];
  function refresh(){
    if(s!==session||!s.list.some(t=>!t?.title)||!waits.length)return;
    s.refreshList=setTimeout(()=>{
      if(session!==s)return;
      s.widget.getSounds(items=>{
        if(session!==s||!Array.isArray(items))return;
        const known=new Map(items.filter(t=>t?.title&&t?.id).map(t=>[String(t.id),t]));
        let changed=false;
        s.list=s.list.map(t=>{
          const info=known.get(String(t?.id));
          if(t?.title||!info)return t;
          changed=true;return info;
        });
        if(changed&&(s.track||s.blocked)){showQueue(s);playlists?.display(s)}
        refresh();
      });
    },waits.shift());
  }
  refresh();
}
function chooseSong(index){
  const s=session;
  if(!s?.isSet||(!s.track&&!s.blocked)||!Number.isInteger(index)||index<0||index>=s.list.length||s.index===index)return false;
  const id=String(s.list[index]?.id||'');
  s.expectedPlay={id,link:trackLink(s.list[index]?.permalink_url),at:clock()};
  // Disable all cue actions before starting an asynchronous track change.
  changing(s);
  s.widget.skip(index);
  if(!s.track&&!s.blocked)readTrack(s,id||null);
  return true;
}
function syncTrack(s){
  if(session!==s||!s.isSet||!s.track)return;
  const ticket=s.read;
  s.widget.getCurrentSoundIndex(i=>{
    if(session===s&&ticket===s.read&&i!==s.index&&Number.isInteger(i))queueMicrotask(()=>{if(ticket===s.read)readTrack(s)});
  });
}
function refreshOrigin(s){
  const source=s.selected.source;
  const label=source==='personal'?'My checkpoints':source==='shared'?'Shared · '+s.selected.name:
    source==='example'?'Example · '+s.selected.name:s.suggestion.points.length?'Suggestions hidden':
    s.preview?'Preview · Shared cues off':'No match yet · Add your own';
  $('source-info').textContent=label;$('source-info').dataset.source=source;
  $('toggle-suggestions').hidden=!s.suggestion.points.length||source==='personal';
  $('toggle-suggestions').textContent=source==='none'?'Show':'Hide';
}
$('toggle-suggestions').onclick=()=>{
  const s=session;if(!s?.track||s.selected.source==='personal'||!s.suggestion.points.length)return;
  const hide=s.selected.source!=='none';library.toggle(s.track.id,hide);
  s.selected=hide?{source:'none'}:s.suggestion;
  s.points=hide?[]:s.suggestion.points.map(p=>({...p}));
  renderCues(s);
};
$('song-picker').onchange=e=>chooseSong(Number(e.target.value));
$('next-song').onclick=()=>chooseSong(session?.index+1);
$('prev-song').onclick=()=>chooseSong(session?.index-1);
async function openTrack(input,options={}){
  if(library.receive(input))return;
  const link=options.row?.kind==='users'?profile(input):sourceLink(input);
  if(!link){
    $('error').textContent='Paste one public SoundCloud track or playlist. Private links and profiles can’t be opened here.';
    $('error').hidden=false;$('expand').hidden=true;
    return;
  }
  unload();
  const s=session={link,row:options.row,listName:options.row?.kind==='users'?options.row.author+' · Uploads':options.row?.title,read:0,sample:!!options.sample,request:new AbortController(),bound:[],mediaActions:[],playing:false,
    remote:0,started:false,check:0,lastPaint:0,lastPublish:0,lastEvent:0,track:null,widget:null,points:[],lastCue:-2};
  $('link').value=link;enableForm(false);$('connect').hidden=true;
  const wasShort=!link.startsWith('https://soundcloud.com/');
  const unavailable='SoundCloud couldn’t load this track. Check your connection and try a public recording that allows embeds.';
  s.timeout=setTimeout(()=>fail(s,unavailable,wasShort),28000);
  try{
    const [SC,source]=await Promise.all([sdk(),options.row?{kind:options.row.kind,id:options.row.id}:resolveTrack(s)]);
    if(s!==session)return;
    if(s.unsupported){
      fail(s,'Choose a public SoundCloud track or playlist. Private recordings and profiles are unavailable here.');
      return;
    }
    if(!source&&!s.link.startsWith('https://soundcloud.com/')){
      fail(s,'Open the shared link in a browser. Copy the full soundcloud.com address and paste it here.',true);
      return;
    }
    s.source=source||((options.resume&&!wasShort)?{kind:'playlists',id:options.resume.id}:null);
    s.isSet=source?['playlists','users'].includes(source.kind):link.includes('/sets/');
    if(options.offer&&(!s.isSet||s.source?.id!==options.offer.id)){
      fail(s,'This playlist identity could not be confirmed. No checkpoints were added.');return;
    }
    if((options.id&&(s.isSet||(source&&options.id!==source.id)))||
       (options.resume&&(!s.isSet||s.source?.id!==options.resume.id))){
      fail(s,'This saved link now points to a different recording. Paste the original track’s current public link.');
      return;
    }
    const target=s.source?'https://api.soundcloud.com/'+s.source.kind+'/'+s.source.id:s.link;
    const frame=document.createElement('iframe');
    frame.title=s.isSet?'SoundCloud playlist player':'SoundCloud track player';
    frame.setAttribute('allow','autoplay; encrypted-media');
    frame.setAttribute('scrolling','no');
    frame.referrerPolicy='no-referrer';
    const artwork=window.innerWidth>=510;
    frame.src=external+'?url='+encodeURIComponent(target)+'&auto_play=false&visual=false&show_comments=false&hide_related=true&show_artwork='+artwork+'&show_user=true&single_active=true'+
      (s.isSet?'&start_track='+(options.resume?.index||0):'');
    // A hidden iframe initializes its waveform canvas at zero width. Give
    // the official player a layout box while its SDK prepares the recording.
    $('player').classList.add('preparing');$('player').hidden=false;
    $('widget').replaceChildren(frame);
    const widget=s.widget=SC.Widget(frame);
    function bind(name,callback){
      const evt=SC.Widget.Events[name];
      widget.bind(evt,value=>{if(session===s)callback(value)});
      s.bound.push(evt);
    }
    bind('READY',()=>{
      if(s.track||s.preparing)return;
      s.preparing=true;
      frameReady(s,options,unavailable);
    });
    bind('ERROR',()=>fail(s,unavailable));
    const forCurrent=e=>s.track&&(!e?.soundId||String(e.soundId)===s.track.id);
    bind('PLAY',e=>{
      if(s.isSet&&!forCurrent(e)){readTrack(s);return;}
      if(!s.track)return;
      if(s.isSet)syncTrack(s);
      observe(s,e?.currentPosition,true);
      // An initial seek can emit PLAY even though the widget remains paused.
      // Claim media controls only after the widget confirms playback.
      if(!s.isSet)widget.getCurrentSound(item=>{
        if(s===session&&item&&String(item.id)!==s.track.id)
          fail(s,'The recording changed. Open its public link to start a separate set of checkpoints.');
      });
      confirmPlayback(s);
    });
    bind('PAUSE',e=>{
      if(!forCurrent(e))return;
      ++s.check;clearTimeout(s.playWait);s.playing=false;
      observe(s,e?.currentPosition,true);updatePlay(s);
      if(!s.cursor.pending)say('Paused · '+format(s.cursor.value)+' · Tap Play to continue.',false,true);
    });
    bind('PLAY_PROGRESS',e=>{if(forCurrent(e))observe(s,e?.currentPosition,false)});
    bind('SEEK',e=>{if(forCurrent(e))observe(s,e?.currentPosition,true)});
    bind('FINISH',e=>{
      if(!forCurrent(e))return;
      if(s.isSet)queueMicrotask(()=>syncTrack(s));
      ++s.check;clearTimeout(s.playWait);s.playing=false;
      s.cursor.pending=null;s.cursor.actual=s.track.duration;
      updatePlay(s);paint(s);say('End of track · Tap Play to start again.',false,true);
    });
  }catch{fail(s,unavailable,wasShort);}
}
function confirmPlayback(s){
  const ticket=++s.check;
  s.widget.isPaused(paused=>{
    if(s!==session||s.check!==ticket||typeof paused!=='boolean')return;
    const first=!s.started;
    s.playing=!paused;
    if(!paused){
      clearTimeout(s.playWait);s.started=true;
      $('retry').hidden=true;
      if(first&&s.cursor.pending)s.widget.seekTo(Math.round(s.cursor.pending.time*1000));
      if(($('status').dataset.type==='transport'&&!s.cursor.pending)||$('status').classList.contains('error'))
        say('Playing · Drop a checkpoint to save a moment.');
    }
    updatePlay(s);
  });
}
function present(s,preview){
  $('player').classList.remove('preparing','blocked');
  const requested=s.expectedPlay;
  if(requested?.id&&requested.id!==s.track.id&&clock()-requested.at<8000){
    $('tryOriginal').hidden=!requested.link;
    if(requested.link)$('tryOriginal').href=requested.link;
    $('providerNotice').hidden=false;
    s.expectedPlay=null;
  }
  $('entry').hidden=true;$('player').hidden=$('change').hidden=false;
  $('retry').hidden=true;$('drop').disabled=!!preview;
  $('track-title').textContent=s.track.title;
  $('artist').textContent=s.track.artist+(preview?' · Preview':'');
  $('source-link').href=s.track.link;
  $('total').textContent=format(s.track.duration,false);
  $('seek').max=s.track.duration;
  $('remote').textContent='Remote jumps · '+s.remote;
  $('link').value=s.isSet?s.link:s.track.link;
  $('queue').hidden=!s.isSet;
  $('share-set').hidden=!s.isSet||s.source?.kind!=='playlists';
  window.scrollTo(0,0);
  say(preview?'SoundCloud preview · Checkpoint editing is off.':'Tap Play to start or choose a track.',false,true);
  renderCues(s);
  installMedia(s);updatePlay(s);
  clearInterval(s.timer);
  s.timer=setInterval(()=>{
    if(!s.track||s!==session)return;
    if(s.isSet&&clock()-(s.lastSync||0)>1000){s.lastSync=clock();syncTrack(s);}
    if(!s.track)return;
    const p=s.cursor.pending;
    if(p&&clock()>=p.expires){
      s.cursor.expire(clock());miss(s);paint(s);
    }
    if((s.playing||s.cursor.pending)&&clock()-s.lastEvent>900){
      const ticket=s.read;
      s.widget.getPosition(t=>{if(session===s&&ticket===s.read)observe(s,t,true)});
      confirmPlayback(s);
    }
  },600);
}
function miss(s){
  if(s.cursor.missed){
    say('The jump wasn’t confirmed. Start playback in SoundCloud, then tap the cue again.',true);
    $('retry').hidden=false;
  }
}
function observe(s,ms,force){
  if(s!==session||!s.track)return;
  const now=clock();
  const pending=s.cursor.pending;
  if(Number.isFinite(ms)){
    if(ms>180&&s.expectedPlay?.id===s.track.id)s.expectedPlay=null;
    s.lastEvent=now;
    s.cursor.observe(ms,now);
    if(pending&&!s.cursor.pending)miss(s);
  }
  if(force||now-s.lastPaint>90)paint(s);
  // A paused seek may be the final progress event. Publish the confirmed
  // destination right away, even inside the regular playback update interval.
  if(!s.cursor.pending&&(pending||force||now-s.lastPublish>2500))publish(s);
}
function paint(s){
  if(s!==session||!s.track)return;
  const t=dragging?Number($('seek').value):s.cursor.value;
  s.lastPaint=clock();
  $('time').textContent=format(t);
  $('fill').style.width=(t/s.track.duration*100)+'%';
  if(!dragging)$('seek').value=t;
  $('seek').setAttribute('aria-valuetext',format(t));
  const current=cueAt(t,s.points);
  if(s.lastCue!==current){
    s.lastCue=current;
    $('now-cue').textContent=current<0?(s.points.length?'Intro':''):cueName(s,current);
    [...$('marks').children].forEach((row,i)=>row.classList.toggle('active',i===current));
  }
}
function updatePlay(s){
  $('play').setAttribute('aria-label',s.playing?'Pause':'Play');
  $('play-icon').setAttribute('href',s.playing?'#i-pause':'#i-play');
  publish(s);
}
function publish(s){
  if(s!==session||!s.track)return;
  s.lastPublish=clock();
  const {duration,title,artist}=s.track,position=s.cursor.actual;
  if(host){post('state',{playing:s.playing,position,duration,title,artist});return;}
  try{
    const media=navigator.mediaSession;
    media.playbackState=s.playing?'playing':'paused';
    if(position>=0&&position<=duration)media.setPositionState?.({duration,position,playbackRate:1});
  }catch{}
}
function play(s){
  if(s.playing)return;
  if(s.isSet){
    s.expectedPlay={id:s.track.id,link:s.track.link,at:clock()};
    $('providerNotice').hidden=true;
  }
  if(s.cursor.value>=s.track.duration-.04)seek(s,0);
  clearTimeout(s.playWait);
  s.playWait=setTimeout(()=>{
    if(s===session&&!s.playing){
      say('Tap Listen in browser or Play inside the SoundCloud frame to start playback.',true);
      $('retry').hidden=false;
    }
  },2500);
  s.widget.play();
}
function pause(s){clearTimeout(s.playWait);s.widget.pause();}
function seek(s,time){
  if(!Number.isFinite(time))return;
  s.cursor.request(time,clock());
  $('retry').hidden=true;
  s.widget.seekTo(Math.round(s.cursor.value*1000));
  paint(s);
}
function jump(s,direction,source){
  if(s.isSet){
    const {next,previous}=globalThis.CheckpointRules;
    const result=direction==='next'?next(s.cursor.value,s.points,s.track.duration):previous(s.cursor.value,s.points);
    if(typeof result==='string'&&chooseSong(s.index+(direction==='next'?1:-1))){
      if(source==='Remote'){$('remote').textContent='Remote jumps · '+(++s.remote);post('jump',{direction,target:0})}
      return;
    }
  }
  const target=plan(direction,s.cursor.value,s.points,s.track.duration);
  seek(s,target);
  const label=direction==='next'?'Next':'Previous';
  if(source==='Remote'){
    $('remote').textContent='Remote jumps · '+(++s.remote);
    post('jump',{direction,target});
  }
  say(source+' · '+label+' → '+format(target));
}
function command(action,source='Screen',position){
  const s=session;
  if(!s?.track)return false;
  switch(action){
    case 'play':play(s);break;
    case 'pause':case 'stop':pause(s);break;
    case 'toggle':s.playing?pause(s):play(s);break;
    case 'next':case 'previous':jump(s,action,source);break;
    case 'scrub':seek(s,position);say('Position · '+format(s.cursor.value));break;
    case 'drop':if(!s.preview)saveHere(s,source==='Screen');break;
    default:return false;
  }
  return true;
}
function installMedia(s){
  if(host||!navigator.mediaSession)return;
  const media=navigator.mediaSession;
  if(s.mediaActions.length){
    try{media.metadata=new MediaMetadata({title:s.track.title,artist:s.track.artist,album:'SoundCloud'})}catch{}
    return;
  }
  try{media.metadata=new MediaMetadata({title:s.track.title,artist:s.track.artist,album:'SoundCloud'})}catch{}
  const install=(name,action)=>{
    try{
      media.setActionHandler(name,e=>{if(session===s)command(action,'Remote',e?.seekTime)});
      s.mediaActions.push(name);return true;
    }catch{return false;}
  };
  if(!install('nexttrack','next'))install('seekforward','next');
  if(!install('previoustrack','previous'))install('seekbackward','previous');
  for(const a of ['play','pause','stop'])install(a,a);
  install('seekto','scrub');
}
function cueName(s,i){return s.points[i].label||'Checkpoint '+(i+1)}
function renderCues(s){
  refreshOrigin(s);
  const ticket=s.read,list=$('marks'),ticks=$('ticks');
  list.replaceChildren();ticks.replaceChildren();
  $('count').textContent=s.points.length;
  $('hint').textContent=s.points.length?'Tap a cue to jump. Use its sliders to edit.':s.isSet?'Drop your first checkpoint while listening.':'Drop a checkpoint here. Next skips 15 seconds until you save one.';
  s.points.forEach((cue,i)=>{
    const tick=document.createElement('i');
    tick.style.left=(100*cue.time/s.track.duration)+'%';ticks.append(tick);
    const name=cueName(s,i),row=document.createElement('div');
    row.className='cue';
    const go=button('cue-go cue-play','',()=>{
      if(session!==s||ticket!==s.read||!s.track)return;
      seek(s,cue.time);play(s);say(name+' · '+format(cue.time));
    });
    go.setAttribute('aria-label','Play '+name+' at '+format(cue.time));
    for(const [cls,value] of [['dot',symbol('play')],['cue-name',name],['cue-text',format(cue.time)]]){
      const part=document.createElement('span');part.className=cls;part.append(value);go.append(part);
    }
    const edit=button('edit','',()=>{if(session===s&&ticket===s.read&&s.track)openEdit(s,i)});
    edit.append(symbol('edit'));edit.setAttribute('aria-label','Edit '+name);
    row.append(go,edit);list.append(row);
    edit.disabled=!!s.preview;
  });
  s.lastCue=-2;paint(s);playlists?.display(s);
}
function saveHere(s,reveal){
  const t=drop(s.cursor.value,s.track.duration,s.playing&&!s.cursor.pending?0.3:0);
  // Take the time at the tap. Confirm the recording before attaching it.
  // Some embedded players advance before the play event reaches this page.
  if(s.saving)return;
  const ticket=s.read,id=s.track.id;
  $('drop').disabled=true;
  const token=s.saving=setTimeout(()=>{
    if(session!==s||s.read!==ticket||s.saving!==token)return;
    s.saving=null;$('drop').disabled=!!s.preview;
    say('Couldn’t verify the track. Tap again to save.',true);
  },3000);
  s.widget.getCurrentSound(item=>{
    if(s!==session||s.read!==ticket||s.saving!==token||!s.track)return;
    clearTimeout(token);s.saving=null;$('drop').disabled=!!s.preview;
    if(!item||String(item.id)!==id||item.policy==='SNIP'||item.policy==='BLOCK'||
        (s.target.version&&s.target.version!==item.last_modified)){
      say('The recording changed. Nothing was saved.',true);
      if(s.isSet)queueMicrotask(()=>{if(s===session&&ticket===s.read)readTrack(s)});
      return;
    }
    saveConfirmed(s,t,reveal);
  });
}
// On an iPhone the new row can be below Safari's bottom bar. Keep the
// edit action beside the confirmation, bound to the exact point after sorting.
function confirmMark(s,point,already=false,reveal=false){
  if(!point)return;
  const time=format(point.time),ticket=s.read,status=$('status');
  say((already?'Already marked at ':'Saved at ')+time);
  const quick=button('editSaved','Edit',()=>{
    if(!quick.isConnected||session!==s||!s.track||s.read!==ticket||s.preview)return;
    const index=s.points.indexOf(point);
    if(index!==-1)openEdit(s,index);
  });
  quick.setAttribute('aria-label','Edit saved checkpoint at '+time);
  quick.prepend(symbol('edit'));
  status.dataset.type='saved';
  status.append(quick);
  if(reveal){
    const screen=window.visualViewport;
    const bottom=screen?screen.offsetTop+screen.height:window.innerHeight;
    const rect=$('drop').getBoundingClientRect();
    if(rect.bottom>0&&rect.top<bottom&&status.getBoundingClientRect().bottom>bottom)
      status.scrollIntoView({block:'nearest',inline:'nearest'});
  }
}
function saveConfirmed(s,t,reveal){
  const duplicate=s.points.find(c=>Math.abs(c.time-t)<.05);
  if(duplicate){confirmMark(s,duplicate,true,reveal);return;}
  // A Siri drop or a delayed widget reply may arrive while a different
  // checkpoint is being edited. Sorting can move it to another row.
  const editing=$('edit').open?s.points[editAt]?.time:undefined;
  s.points.push({time:t,label:''});
  storePoints(s);playlists?.mode('marks');
  if(editing!==undefined){
    editAt=s.points.findIndex(c=>c.time===editing);
    if(editAt<0)$('edit').close();
    else updateDraft(draft);
  }
  confirmMark(s,s.points.find(c=>c.time===t),false,reveal);
}
function updateDraft(time){
  draft=limit(time,session.track.duration);
  $('edit-time').textContent=format(draft);
  const conflict=session.points.some((c,i)=>i!==editAt&&Math.abs(c.time-draft)<.05);
  $('conflict').hidden=!conflict;$('save').disabled=conflict;
}
function openEdit(s,i){
  if(s!==session||s.preview)return;
  editAt=i;
  $('label').value=s.points[i].label;
  updateDraft(s.points[i].time);
  $('edit').showModal();
}
$('save').onclick=()=>{
  if(!session?.points[editAt]||$('save').disabled)return;
  session.points[editAt]={time:draft,label:$('label').value.trim().slice(0,70)};
  storePoints(session);$('edit').close();
  confirmMark(session,session.points.find(c=>c.time===draft));
};
$('remove').onclick=()=>{
  if(!session?.points[editAt])return;
  session.points.splice(editAt,1);storePoints(session);$('edit').close();say('Checkpoint deleted.');
};
$('cancel').onclick=()=>$('edit').close();
$('move').onclick=()=>updateDraft(session.cursor.value);
$('preview').onclick=()=>{seek(session,Math.max(0,draft-2));play(session);};
for(const btn of document.querySelectorAll('[data-by]')){
  btn.onclick=()=>updateDraft(draft+Number(btn.dataset.by));
}
$('seek').oninput=()=>{if(session?.track){dragging=true;paint(session);}};
$('seek').onpointercancel=()=>{dragging=false;if(session?.track)paint(session)};
$('seek').onchange=e=>{dragging=false;command('scrub','Screen',Number(e.target.value));};
$('share-set').onclick=()=>library.invite(session);
$('sample').onclick=()=>openTrack(sample,{sample:true});
$('change').onclick=$('abort').onclick=()=>{unload();window.scrollTo(0,0);$('link').select();};
$('retry').onclick=()=>{if(session?.track){const s=session;openTrack(s.link,s.isSet?{row:s.row,resume:s.source?{index:s.index,recording:s.track.id,id:s.source.id}:undefined}:{id:s.track.id})}};
$('tips').onclick=()=>$('help').showModal();
$('close-help').onclick=()=>$('help').close();
for(const name of ['next','previous','drop','play']){
  $(name).onclick=()=>command(name==='play'?'toggle':name);
}
if(host){
  $('back').href='#';
  $('back').onclick=e=>{e.preventDefault();unload();post('exit')};
  window.checkpointCommand=command;
  window.checkpointStorageFailure=warning;
}
window.addEventListener('pagehide',unload);
window.addEventListener('offline',()=>{
  if(session?.track){say('The network is offline. Reconnect to continue streaming.',true);$('retry').hidden=false;}
});
document.addEventListener('visibilitychange',()=>{
  const s=session;
  if(document.hidden||!s?.track)return;
  const ticket=s.read;syncTrack(s);
  s.widget.getPosition(t=>{if(s===session&&ticket===s.read)observe(s,t,true)});
  confirmPlayback(s);
});
showRecords();
playlists=ProfileUI.mount({open:openTrack,stop:unload,active:()=>session,choose:chooseSong,command,library,records,warning});
})();
