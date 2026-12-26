// Playback runs entirely in SoundCloud's official player. The local app stores
// public permalinks and the listener's marks, never a copy of the stream.
(() => {
'use strict';
const {drop,limit,format,cueAt}=globalThis.CheckpointRules;
const {trackLink,embedId,fromWidget,loadMarks,plan,SeekCursor}=globalThis.CheckpointCloud;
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
try{
  const data=JSON.parse(host?window.checkpointSaved||'{}':localStorage.getItem(key)||'{}');
  for(const [id,r] of Object.entries(data)){
    if(!/^[1-9]\d{0,19}$/.test(id)||typeof r?.title!=='string'||!trackLink(r.link))continue;
    const points=loadMarks(r.points,0);
    if(points.length)records[id]={title:r.title.slice(0,180),link:trackLink(r.link),points,updated:Number(r.updated)||0};
  }
}catch{warning();}
let session=null, sdkPromise=null, dragging=false, editAt=-1, draft=0, forgetting=null;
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
  const data=JSON.stringify(records);
  try{
    if(host)host.postMessage({kind:'marks',data});
    else localStorage.setItem(key,data);
  }catch{warning();}
}
$('keep').onclick=()=>$('confirm').close();
$('forget').onclick=()=>{
  if(forgetting&&records[forgetting]){
    delete records[forgetting];persist();showRecords();
  }
  $('confirm').close();
};
$('confirm').onclose=()=>{forgetting=null};
function storePoints(s){
  if(s!==session||!s.track)return;
  const {id,link,title}=s.track;
  s.points=loadMarks(s.points,s.track.duration);
  // A preview may omit the end of a track the listener marked earlier.
  const points=loadMarks([...s.points,...s.outside],0);
  if(points.length)records[id]={title,link,points,updated:Date.now()};
  else delete records[id];
  persist();
  renderCues(s);
}
function enableForm(on){
  $('open').disabled=!on;
  $('open').textContent=on?'Open track':'Loading…';
  $('link').disabled=!on;
  $('sample').disabled=!on;
  $('opening').hidden=on;
  $('abort').hidden=on;
  $('recordings').inert=!on;
}
function unload(){
  const old=session;
  session=null;
  if(old){
    clearTimeout(old.timeout);clearTimeout(old.playWait);clearInterval(old.timer);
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
  $('edit').close();$('help').close();
  $('widget').replaceChildren();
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
      const id=embedId(await response.json());
      if(id)return id;
      s.unsupported=true;
    }
  }catch{}finally{clearTimeout(timeout);}
  return null;
}
async function openTrack(input,options={}){
  const link=trackLink(input);
  if(!link){
    $('error').textContent='Paste one public SoundCloud track link. Private links, profiles and playlists can’t be opened here.';
    $('error').hidden=false;$('expand').hidden=true;
    return;
  }
  unload();
  const s=session={link,request:new AbortController(),bound:[],mediaActions:[],playing:false,
    remote:0,started:false,check:0,lastPaint:0,lastPublish:0,lastEvent:0,track:null,widget:null,points:[],lastCue:-2};
  $('link').value=link;enableForm(false);
  const wasShort=!link.startsWith('https://soundcloud.com/');
  const unavailable='SoundCloud couldn’t load this track. Check your connection and try a public recording that allows embeds.';
  s.timeout=setTimeout(()=>fail(s,unavailable,wasShort),28000);
  try{
    const [SC,id]=await Promise.all([sdk(),resolveTrack(s)]);
    if(s!==session)return;
    if(s.unsupported){
      fail(s,'Choose one public SoundCloud track. Private recordings, profiles and sets are unavailable here.');
      return;
    }
    if(!id&&!s.link.startsWith('https://soundcloud.com/')){
      fail(s,'Open the shared link in a browser. Copy the full soundcloud.com/artist/track address and paste it here.',true);
      return;
    }
    if(options.id&&id&&options.id!==id){
      fail(s,'This saved link now points to a different recording. Paste the original track’s current public link.');
      return;
    }
    const target=id?'https://api.soundcloud.com/tracks/'+id:s.link;
    const frame=document.createElement('iframe');
    frame.title='SoundCloud track player';
    frame.setAttribute('allow','autoplay; encrypted-media');
    frame.setAttribute('scrolling','no');
    frame.referrerPolicy='no-referrer';
    const artwork=window.innerWidth>=500;
    frame.src=external+'?url='+encodeURIComponent(target)+'&auto_play=false&visual=false&show_comments=false&hide_related=true&show_artwork='+artwork+'&show_user=true&single_active=true';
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
      widget.getCurrentSound(item=>{
        if(s!==session)return;
        widget.getDuration(ms=>{
          if(s!==session)return;
          const track=fromWidget(item,ms,options.id||id);
          if(!track){fail(s,unavailable);return;}
          s.track=track;
          s.cursor=new SeekCursor(track.duration);
          s.points=loadMarks(records[track.id]?.points,track.duration);
          s.outside=records[track.id]?.points.filter(p=>p.time>=track.duration)||[];
          if(options.sample&&track.id==='172461637'&&!s.points.length){
            s.points=loadMarks([{time:3,label:'Countdown'},{time:8,label:'Launch'},{time:14,label:'Climb'}],track.duration);
          }
          clearTimeout(s.timeout);
          present(s,item.policy==='SNIP'||Number(item.duration)>ms+2000);
        });
      });
    });
    bind('ERROR',()=>fail(s,unavailable));
    bind('PLAY',e=>{
      if(!s.track)return;
      observe(s,e?.currentPosition,true);
      // An initial seek can emit PLAY even though the widget remains paused.
      // Claim media controls only after the widget confirms playback.
      widget.getCurrentSound(item=>{
        if(s===session&&item&&String(item.id)!==s.track.id)
          fail(s,'The recording changed. Open its public link to start a separate set of checkpoints.');
      });
      confirmPlayback(s);
    });
    bind('PAUSE',e=>{
      if(!s.track)return;
      ++s.check;clearTimeout(s.playWait);s.playing=false;
      observe(s,e?.currentPosition,true);updatePlay(s);
      if(!s.cursor.pending)say('Paused · '+format(s.cursor.value)+' · Tap Play to continue.',false,true);
    });
    bind('PLAY_PROGRESS',e=>{if(s.track)observe(s,e?.currentPosition,false)});
    bind('SEEK',e=>{if(s.track)observe(s,e?.currentPosition,true)});
    bind('FINISH',()=>{
      if(!s.track)return;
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
  $('entry').hidden=true;$('player').hidden=$('change').hidden=false;
  $('retry').hidden=true;$('drop').disabled=false;
  $('track-title').textContent=s.track.title;
  $('artist').textContent=s.track.artist+(preview?' · Preview':'');
  $('source-link').href=s.track.link;
  $('total').textContent=format(s.track.duration,false);
  $('seek').max=s.track.duration;
  $('remote').textContent='Remote jumps · 0';
  $('link').value=s.track.link;
  window.scrollTo(0,0);
  say(preview?'SoundCloud is offering a preview.':'Tap Play, or Listen in browser in the player.',false,true);
  renderCues(s);
  installMedia(s);updatePlay(s);
  s.timer=setInterval(()=>{
    if(!s.track||s!==session)return;
    const p=s.cursor.pending;
    if(p&&clock()>=p.expires){
      s.cursor.expire(clock());miss(s);paint(s);
    }
    if((s.playing||s.cursor.pending)&&clock()-s.lastEvent>900){
      s.widget.getPosition(t=>{if(session===s)observe(s,t,true)});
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
    case 'drop':saveHere(s);break;
    default:return false;
  }
  return true;
}
function installMedia(s){
  if(host||!navigator.mediaSession)return;
  const media=navigator.mediaSession;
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
  const list=$('marks'),ticks=$('ticks');
  list.replaceChildren();ticks.replaceChildren();
  $('count').textContent=s.points.length;
  $('hint').textContent=s.points.length?'Tap a cue to jump. Use its sliders to edit.':'Drop a cue here. Next skips 15 seconds until you save one.';
  s.points.forEach((cue,i)=>{
    const tick=document.createElement('i');
    tick.style.left=(100*cue.time/s.track.duration)+'%';ticks.append(tick);
    const name=cueName(s,i),row=document.createElement('div');
    row.className='cue';
    const go=button('cue-go cue-play','',()=>{
      if(session!==s)return;
      seek(s,cue.time);play(s);say(name+' · '+format(cue.time));
    });
    go.setAttribute('aria-label','Play '+name+' at '+format(cue.time));
    for(const [cls,value] of [['dot',symbol('play')],['cue-name',name],['cue-text',format(cue.time)]]){
      const part=document.createElement('span');part.className=cls;part.append(value);go.append(part);
    }
    const edit=button('edit','',()=>openEdit(s,i));
    edit.append(symbol('edit'));edit.setAttribute('aria-label','Edit '+name);
    row.append(go,edit);list.append(row);
  });
  s.lastCue=-2;paint(s);
}
function saveHere(s){
  const t=drop(s.cursor.value,s.track.duration,s.playing&&!s.cursor.pending?0.3:0);
  if(s.points.some(c=>Math.abs(c.time-t)<.05)){say('Already marked at '+format(t));return;}
  s.points.push({time:t,label:''});
  storePoints(s);say('Saved at '+format(t));
}
function updateDraft(time){
  draft=limit(time,session.track.duration);
  $('edit-time').textContent=format(draft);
  const conflict=session.points.some((c,i)=>i!==editAt&&Math.abs(c.time-draft)<.05);
  $('conflict').hidden=!conflict;$('save').disabled=conflict;
}
function openEdit(s,i){
  if(s!==session)return;
  editAt=i;
  $('label').value=s.points[i].label;
  updateDraft(s.points[i].time);
  $('edit').showModal();
}
$('save').onclick=()=>{
  if(!session?.points[editAt]||$('save').disabled)return;
  session.points[editAt]={time:draft,label:$('label').value.trim().slice(0,70)};
  storePoints(session);$('edit').close();say('Saved at '+format(draft));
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
$('form').onsubmit=e=>{e.preventDefault();openTrack($('link').value)};
$('link').oninput=()=>{$('error').hidden=$('expand').hidden=true};
$('sample').onclick=()=>openTrack(sample,{sample:true});
$('change').onclick=$('abort').onclick=()=>{unload();window.scrollTo(0,0);$('link').select();};
$('retry').onclick=()=>{if(session?.track)openTrack(session.track.link,{id:session.track.id})};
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
  s.widget.getPosition(t=>{if(s===session)observe(s,t,true)});
  confirmPlayback(s);
});
showRecords();
})();
