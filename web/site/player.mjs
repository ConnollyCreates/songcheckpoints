import { limit, drop, format, normalize, next, previous, cueAt, route } from './core.mjs';

const $ = id => document.getElementById(id);
const audio = document.querySelector('audio');
const demoCues = ['Drums','Marimba','Full band','Piano'].map((label,i) => ({time:(i+1)*16,label}));
const demo = {key:'signal-run-v1',title:'Signal Run',duration:80,levels:[0.858, 0.833, 0.749, 0.573, 0.676, 0.626, 0.532, 0.407, 1.0, 0.964, 0.684, 0.74, 0.902, 0.774, 0.788, 0.673, 0.747, 0.715, 0.574, 0.422, 0.819, 0.694, 0.824, 0.783, 0.96, 0.873, 0.791, 0.705, 0.696, 0.641, 0.589, 0.538, 0.851, 0.768, 0.83, 0.589, 0.634, 0.608, 0.546, 0.499, 0.242, 0.406, 0.742, 0.576, 0.685, 0.654, 0.567, 0.478, 0.867, 0.776, 0.773, 0.515, 0.526, 0.551, 0.484, 0.646, 0.685, 0.646, 0.574, 0.598, 0.657, 0.653, 0.604, 0.598, 0.182, 0.209, 0.219, 0.249, 0.286, 0.324, 0.231, 0.209, 0.148, 0.167, 0.221, 0.169, 0.206, 0.223, 0.198, 0.211, 0.16, 0.197, 0.21, 0.192, 0.207, 0.281, 0.188, 0.201, 0.14, 0.181, 0.216, 0.167, 0.183, 0.16, 0.132, 0.112, 0.883, 0.769, 0.766, 0.645, 0.67, 0.625, 0.612, 0.546, 0.363, 0.432, 0.754, 0.625, 0.703, 0.71, 0.676, 0.55, 0.859, 0.74, 0.768, 0.58, 0.649, 0.592, 0.558, 0.666, 0.267, 0.372, 0.324, 0.403, 0.65, 0.656, 0.632, 0.586, 0.395, 0.325, 0.287, 0.289, 0.327, 0.267, 0.3, 0.213, 0.282, 0.199, 0.246, 0.184, 0.301, 0.272, 0.283, 0.265, 0.309, 0.255, 0.282, 0.25, 0.317, 0.197, 0.251, 0.221, 0.212, 0.183, 0.172, 0.183, 0.245, 0.19, 0.147, 0.039]};
const tracks = [demo];
const base = 'checkpoints/v2/';
const history = [];
const inMemory = new Map();
let current = demo, points = [], editor, url, dragging = false, lastCue = -2;
let pendingSeek = null;
let mediaSupport = false, switchID = 0, repeat = true;
let filesLoaded = false, requestPlayback = false, demoLoaded = false;
const defaultFileHint = $('file-status').textContent;

function storageWarning(message) {
  $('storage').hidden = false;
  $('storage').textContent = message;
}
function read(key, fallback) {
  if (inMemory.has(key)) return inMemory.get(key);
  try { const value = localStorage.getItem(base+key); return value == null ? fallback : JSON.parse(value); }
  catch { return fallback; }
}
function write(key,value) {
  inMemory.set(key,value);
  try { localStorage.setItem(base+key, JSON.stringify(value)); }
  catch { storageWarning('Browser storage is unavailable. Changes will last only until you close this tab.'); }
}
function note(text, error=false, log=true) {
  $('status').textContent = text;
  $('status').classList.toggle('error',error);
  if (!log) return;
  history.unshift(new Date().toLocaleTimeString()+'  '+text);
  if(history.length>100)history.pop();
  if($('settings').open) showLog();
}
function node(tag, cls, text) {
  const el = document.createElement(tag);
  if(cls) el.className=cls;
  if(text!=null) el.textContent=text;
  return el;
}
function icon(id) {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use');
  svg.setAttribute('aria-hidden','true');use.setAttribute('href','#i-'+id);svg.append(use);
  return svg;
}
function button(cls,label,onTap) {
  const el=node('button',cls);
  el.setAttribute('aria-label',label);
  el.onclick=onTap;
  return el;
}
function show(id) {
  const dialog=$(id);
  if(!dialog.open)dialog.showModal();
}
function saveCues() {
  points=normalize(points,current.duration);
  write('marks/'+current.key,points);
  renderCues();
}
function renderCues() {
  const list=$('cues');list.replaceChildren();
  $('count').textContent=points.length;
  $('hint').hidden=!points.length;
  if (!points.length) list.append(node('p','muted empty','Tap Drop checkpoint to save a moment. With no cues, Next jumps ahead 15 seconds.'));
  points.forEach((point,index)=>{
    const name=point.label||'Checkpoint '+(index+1);
    const row=node('div','cue');
    const go=button('cue-play','Play '+name+' at '+format(point.time),()=>{
      seek(point.time); start(); note('Playing '+name+' · '+format(point.time));
    });
    const disc=node('span','dot');disc.append(icon('play'));
    go.append(disc,node('span','cue-name',name),node('span','cue-text',format(point.time)));
    const edit=button('edit','Edit '+name,()=>openEditor(index));
    edit.append(icon('tune'));row.append(go,edit);list.append(row);
  });
  lastCue=-2; refresh();
}

function draw(time) {
  const canvas=$('wave'), ctx=canvas.getContext('2d');
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const dpr=Math.min(3,window.devicePixelRatio||1);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const len=current.duration||1;
  const xAt=t=>3+Math.min(1,Math.max(0,t/len))*(w-6);
  const head=xAt(time), levels=current.levels;
  ctx.lineCap='round';
  function line(x, a, b, color, size){
    ctx.beginPath();ctx.moveTo(x,a);ctx.lineTo(x,b);ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke();
  }
  const bars=Math.max(40,Math.round(w/4.5));
  for(let i=0;i<bars;i++) {
    const x=3+(w-6)*i/(bars-1);
    const height=levels?.[Math.floor((i+.35)/bars*levels.length)] ?? .12;
    const half=Math.max(1.5,height*(h-18)/2);
    line(x,h/2-half,h/2+half,x<=head?'#6cf5c9':'#477982',Math.max(1.6,(w/bars)*.56));
  }
  for(const point of points) {
    const x=xAt(point.time);
    line(x,8,h-7,'#ffc277',1.7);
    ctx.beginPath();ctx.arc(x,6,3.5,0,Math.PI*2);ctx.fillStyle='#ffc277';ctx.fill();
  }
  line(head,5,h-5,'#e7fff6',3);
}
function position() {
  return pendingSeek?.time ?? (audio.currentTime || 0);
}
function refresh(time=position()) {
  if(!Number.isFinite(time))time=0;
  $('time').textContent=format(time);
  $('total').textContent=format(Math.round(current.duration),false);
  $('seek').max=current.duration;
  if(!dragging) $('seek').value=time;
  $('seek').setAttribute('aria-valuetext',format(time)+' of '+format(Math.round(current.duration),false));
  const i=cueAt(time,points);
  if(i!==lastCue){
    lastCue=i;
    $('now-cue').textContent=i<0?'Intro':points[i].label||'Checkpoint '+(i+1);
    [...$('cues').children].forEach((row,j)=>row.classList.toggle('active',i===j));
  }
  draw(time);
}
function updateMedia() {
  const session=navigator.mediaSession;
  if(!session)return;
  try {
    session.playbackState=audio.paused?'paused':'playing';
    if(Number.isFinite(audio.duration)&&audio.duration>0)session.setPositionState?.({
      duration:audio.duration, position:Math.min(audio.duration,Math.max(0,position())),playbackRate:audio.playbackRate
    });
  } catch {}
}
function setInfo() {
  if(!('mediaSession' in navigator)||!('MediaMetadata' in window))return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title:current.title,artist:'Song Checkpoints',album:current===demo?'Wheel test':'My files',
      artwork:[192,512].map(n=>({src:new URL('icon-'+n+'.png',document.baseURI).href,sizes:n+'x'+n,type:'image/png'}))
    });
  }catch {}
}
function updatePlay() {
  $('play').setAttribute('aria-label',audio.paused?'Play':'Pause');
  $('play').replaceChildren(icon(audio.paused?'play':'pause'));
  updateMedia();
}
function start() {
  const ticket=switchID;
  requestPlayback=true;
  if(current===demo&&!demoLoaded)return;
  if(audio.error){audio.load();}
  if(audio.ended && !pendingSeek)audio.currentTime=0;
  const promise=audio.play();
  if(promise)promise.catch(e=>{
    if(switchID===ticket&&e.name!=='AbortError')note('Tap Play in Safari or choose another file.',true);
  });
}
// Before the first user-initiated Play, iPhone Safari may report 0 even
// after assigning currentTime. Keep the requested cue until real playback
// confirms it. This also handles two hardware events inside a pending seek.
function applyPendingSeek() {
  if(!pendingSeek || audio.readyState===0)return;
  // A rapid A → B → A sequence of currentTime writes can leave the decoder
  // stuck seeking. Each press still moves the logical playhead immediately.
  // Once the in-flight seek settles, send only the latest requested time.
  pendingSeek.queued=audio.seeking;
  if(pendingSeek.queued)return;
  try {audio.currentTime=pendingSeek.time;} catch {}
}
function reconcileSeek() {
  if(!pendingSeek || audio.seeking || !audio.readyState)return;
  if(pendingSeek.queued){applyPendingSeek();return;}
  if(audio.paused)return;
  if(Math.abs(audio.currentTime-pendingSeek.time)<0.7){
    pendingSeek=null;
    return;
  }
  if(pendingSeek.retryAt==null) {
    pendingSeek.retryAt=performance.now();
    applyPendingSeek();
  } else if(performance.now()-pendingSeek.retryAt>2200) {
    pendingSeek=null;
    note('This seek didn’t land. Tap the saved cue to retry.',true);
  }
}
function seek(at) {
  if(!Number.isFinite(at))return;
  pendingSeek={time:limit(at,current.duration)};
  applyPendingSeek();
  refresh();updateMedia();
}
function toggle() {
  if(audio.paused){
    start();
    note(current===demo&&position()<15?'Try Next for the drums at 0:16.':'Playing from '+format(position()));
  }else{requestPlayback=false;audio.pause();note('Paused at '+format(position()));}
}
function jump(forward,source='Screen') {
  const time=position();
  const target=forward?next(time,points,current.duration):previous(time,points);
  const pos=tracks.indexOf(current);
  const where=route(target,pos,tracks.length,repeat);
  const action=source+' · '+(forward?'Next':'Previous')+' · ';
  if(where.stop){audio.pause();seek(0);note(action+'End of queue');return;}
  if(where.index!==pos){choose(tracks[where.index],!audio.paused);note(action+'Changed song');return;}
  seek(where.time);
  const name=points.find(p=>p.time===where.time)?.label;
  note(action+(name||format(where.time,false)));
}
function installMedia() {
  if(!navigator.mediaSession?.setActionHandler)return;
  const bind=(name,fn)=>{try{navigator.mediaSession.setActionHandler(name,fn);return true;}catch{return false;}};
  const n=bind('nexttrack',()=>jump(true,'Remote')), p=bind('previoustrack',()=>jump(false,'Remote'));
  mediaSupport=n&&p;
  bind('play',()=>{start();note('Remote · Play');});
  bind('pause',()=>{requestPlayback=false;audio.pause();note('Remote · Pause');});
  bind('stop',()=>{requestPlayback=false;audio.pause();seek(0);note('Remote · Stop');});
  bind('seekto',info=>{seek(info.seekTime);note('Remote · Seek');});
  if(!n)bind('seekforward',()=>jump(true,'Remote'));
  if(!p)bind('seekbackward',()=>jump(false,'Remote'));
}
function choose(track,play=false) {
  const ticket=++switchID;
  pendingSeek=null;
  requestPlayback=play;
  if($('edit-sheet').open) $('edit-sheet').close();
  audio.pause();
  const old=url;
  current=track;
  // Fetch the small demo once. An authenticated host may ignore
  // Range and return application/octet-stream, so give WebKit the
  // complete recording with a known MIME type before the first seek.
  const waiting=track===demo&&!demoLoaded;
  for(const id of ['play','next','previous','drop','seek'])$(id).disabled=waiting;
  $('cues').inert=waiting;
  if(waiting){
    note('Opening the wheel test…');
    demoReady.then(()=>{if(switchID===ticket)choose(track,requestPlayback);});
    return;
  }
  url=track.blob?URL.createObjectURL(track.blob):null;
  repeat=!!read('repeat/'+track.key,track===demo);
  audio.loop=repeat;
  audio.src=url||'SignalRun.m4a';
  audio.load();
  if(old)URL.revokeObjectURL(old);
  $('title').textContent=track.title;
  $('source').textContent=track===demo?'Wheel test'.toUpperCase():'ON THIS DEVICE';
  points=normalize(read('marks/'+track.key,track===demo?demoCues:[]),track.duration);
  setInfo();renderCues();updatePlay();
  if(play)start();
  note(track===demo?(play?'Try Next for the drums at 0:16.':'Press Play, then try Next on your wheel.') :
       (play?'Playing from this device':'Ready to play · audio stays on this device'));
}

// Only local browser storage is used. No file or song name goes to a server.
const dbPromise = new Promise(resolve=>{
  try {
    const open=indexedDB.open('song-checkpoints-files',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('recordings',{keyPath:'key'});
    open.onerror=open.onblocked=()=>resolve(null);
    open.onsuccess=()=>resolve(open.result);
  } catch {resolve(null);}
});
async function dbAction(op, value) {
  const db=await dbPromise;
  if(!db)throw Error('Storage unavailable');
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('recordings',op.startsWith('get')?'readonly':'readwrite');
    const store=tx.objectStore('recordings');
    const request=value===undefined?store[op]():store[op](value);
    tx.oncomplete=()=>resolve(request.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('Storage unavailable'));
  });
}
// Some WebKit data stores reject File / Blob objects during structured
// cloning. Store ordinary bytes and rebuild one object URL per selected song.
// Read one recording at a time to avoid loading all binary values at once.
const filesReady = dbAction('getAllKeys').then(async keys=>{
  for(const key of keys) {
    const row=await dbAction('get',key);
    if(!row||!(row.duration>0))continue;
    if(row.bytes) {
      row.blob=new Blob([row.bytes],{type:row.mime});
      delete row.bytes;
    }
    if(row.blob instanceof Blob)tracks.push(row);
  }
}).catch(()=>storageWarning('Files are available for this session only. Browser storage is unavailable.'))
  .finally(()=>{filesLoaded=true;if($('library-sheet').open) renderTracks();});

function probe(blob) {
  return new Promise((resolve,reject)=>{
    const sample=new Audio(), src=URL.createObjectURL(blob);
    const done=()=>{
      clearTimeout(timer);
      const duration=sample.duration;
      sample.onloadedmetadata=null;sample.onerror=null;
      sample.removeAttribute('src');sample.load();URL.revokeObjectURL(src);
      if(Number.isFinite(duration)&&duration>0)resolve(duration);
      else reject(Error('Unreadable audio'));
    };
    const timer=setTimeout(done,12000);
    sample.onloadedmetadata=done;sample.onerror=done;sample.preload='metadata';sample.src=src;sample.load();
  });
}
async function identify(blob) {
  if(!globalThis.crypto?.subtle) return 'file-'+blob.name+'-'+blob.size+'-'+blob.lastModified;
  const bytes=await blob.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function waveform(file,duration) {
  if(duration>420||file.size>18*1024*1024||!window.OfflineAudioContext)return null;
  try{
    const context=new OfflineAudioContext(1,1,11025);
    const decoded=await context.decodeAudioData(await file.arrayBuffer());
    const samples=decoded.getChannelData(0), bins=140;
    const span=Math.max(1,Math.floor(samples.length/bins));
    const peaks=Array.from({length:bins},(_,i)=>{
      let energy=0;
      for(let k=i*span;k<Math.min((i+1)*span,samples.length);k+=5)energy+=samples[k]**2;
      return Math.sqrt(energy);
    });
    const peak=Math.max(0.01,...peaks);
    return peaks.map(n=>Math.max(.04,n/peak));
  }catch{return null;}
}
function renderTracks() {
  const box=$('tracks');box.replaceChildren();
  tracks.forEach(track=>{
    const row=node('div','track'+(current===track?' selected':''));
    const pick=button('pick-track','Choose '+track.title,()=>{
      $('library-sheet').close();choose(track,true);
    });
    const glyph=node('span','track-icon');glyph.append(icon(track===demo?'wheel':'wave'));
    const name=node('span','track-name',track.title);
    const cues=normalize(read('marks/'+track.key,track===demo?demoCues:[]),track.duration);
    name.append(node('small','',(track===demo?'Wheel test · ':'')+format(Math.round(track.duration),false)+' · '+cues.length+' cues'));
    pick.append(glyph,name);row.append(pick);
    if(track!==demo) {
      const del=button('discard','Remove '+track.title,async()=>{
        if(!confirm('Remove this browser copy? Your original file and saved cues will stay intact.'))return;
        try {await dbAction('delete',track.key);}
        catch {if(!track.transient){$('file-status').textContent='Couldn’t remove this copy. Please try again.';return;}}
        if(current===track)choose(demo);
        const index=tracks.indexOf(track);
        if(index>0)tracks.splice(index,1);renderTracks();
      });
      del.append(icon('trash'));row.append(del);
    }
    box.append(row);
  });
  if(!filesLoaded)box.append(node('p','muted','Opening files…'));
}

$('audio-files').onchange=async event=>{
  const files=[...event.target.files];
  if(!files.length)return;
  event.target.value='';event.target.disabled=true;
  const result=$('file-status');
  result.textContent='Opening audio…';
  const imported=[],failed=[];
  try {
    await filesReady;
    for(const file of files) {
      try {
        const duration=await probe(file);
        const key=await identify(file);
        let record=tracks.find(track=>track.key===key);
        if(!record) {
          record={key, title:file.name.replace(/\.[a-zA-Z0-9]{1,7}$/,'')||file.name, duration, blob:file,levels:await waveform(file,duration)};
          try {
            const {blob,...meta}=record;
            const bytes=await file.arrayBuffer();
            await dbAction('put',{...meta,bytes,mime:file.type||'audio/mpeg'});
          }
          catch {
            record.transient=true;
            storageWarning('Browser storage is full or disabled. Keep this tab open for this audio.');
          }
          tracks.push(record);
        }
        imported.push(record);
      } catch {failed.push(file.name);}
    }
    renderTracks();
    if(failed.length){
      result.textContent='Couldn’t read '+failed[0]+'. Choose an unprotected MP3, M4A or WAV.';
    }else if(imported.length&&$('library-sheet').open){
      $('library-sheet').close();
      choose(imported[0]);
      note('Imported · Press Play to begin');
    }
  }finally{event.target.disabled=false;}
};

function openEditor(index) {
  const mark=points[index];if(!mark)return;
  editor={index,time:mark.time};
  $('label').value=mark.label;
  $('edit-time').textContent=format(editor.time);
  $('edit-error').hidden=true;
  show('edit-sheet');
}
function editTime(value) {
  editor.time=limit(value,current.duration);
  $('edit-time').textContent=format(editor.time);
  $('edit-error').hidden=true;
}
document.querySelectorAll('[data-delta]').forEach(el=>el.onclick=()=>editTime(editor.time+Number(el.dataset.delta)));
$('cancel').onclick=()=>$('edit-sheet').close();
$('move').onclick=()=>editTime(position());
$('preview').onclick=()=>{seek(Math.max(0,editor.time-2));start();};
$('save').onclick=()=>{
  if(points.some((p,i)=>i!==editor.index&&Math.abs(p.time-editor.time)<.05)){
    $('edit-error').textContent='Another cue is already here. Move this one slightly.';
    $('edit-error').hidden=false;return;
  }
  points[editor.index]={time:editor.time,label:$('label').value.trim()};
  saveCues();$('edit-sheet').close();note('Saved at '+format(editor.time));
};
$('remove').onclick=()=>{
  points.splice(editor.index,1);saveCues();$('edit-sheet').close();note('Checkpoint deleted');
};
$('drop').onclick=()=>{
  const time=drop(position(),current.duration,read('offset',true) ? .3 : 0);
  if(points.some(p=>Math.abs(time-p.time)<.05)){
    note('Already marked at '+format(time));return;
  }
  points.push({time,label:''});
  saveCues();note('Dropped checkpoint at '+format(time));
};
function showLog(){
  $('events').replaceChildren(...history.map(text=>node('div','',text)));
  $('copy-log').textContent='Copy log';
}
$('copy-log').onclick=async()=>{
  try {await navigator.clipboard.writeText([...history].reverse().join('\n')); $('copy-log').textContent='Copied';}
  catch {const range=document.createRange();range.selectNodeContents($('events'));const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);$('copy-log').textContent='Select Copy from the menu';}
};
$('library').onclick=()=>{$('file-status').textContent=defaultFileHint;renderTracks();show('library-sheet');};
$('close-library').onclick=()=>$('library-sheet').close();
document.querySelector('.sc-link').addEventListener('click',()=>{
  requestPlayback=false;
  audio.pause();
  $('library-sheet').close();
});
$('tips').onclick=()=>show('help');
$('demo-play').onclick=()=>{$('help').close();choose(demo,true);};
$('options').onclick=()=>{
  $('repeat').checked=repeat;
  $('offset').checked=!!read('offset',true);
  $('restore').hidden=current!==demo;
  $('device-status').textContent=mediaSupport?'Media controls registered. A “Remote” entry confirms a command reached this tab.':'No Next and Previous support reported. Use the on-screen controls.';
  showLog();show('settings');
};
$('repeat').onchange=()=>{
  repeat=$('repeat').checked;audio.loop=repeat;write('repeat/'+current.key,repeat);
};
$('offset').onchange=()=>write('offset',$('offset').checked);
$('restore').onclick=()=>{
  if(current!==demo)return;
  for(const cue of demoCues) if(!points.some(p=>Math.abs(p.time-cue.time)<.05))points.push({...cue});
  saveCues();$('settings').close();note('Test cues restored');
};
document.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>el.closest('dialog').close());
document.querySelectorAll('dialog').forEach(el=>el.onclick=e=>{if(e.target===el)el.close();});

$('play').onclick=toggle;
$('next').onclick=()=>jump(true);
$('previous').onclick=()=>jump(false);
$('seek').oninput=event=>{dragging=true;refresh(Number(event.target.value));};
$('seek').onchange=event=>{dragging=false;seek(Number(event.target.value));note('Moved to '+format(position()));};
$('seek').onpointercancel=()=>{dragging=false;refresh();};
audio.onloadedmetadata=()=>{
  if(Number.isFinite(audio.duration)&&audio.duration>0)current.duration=audio.duration;
  applyPendingSeek();refresh();updateMedia();
};
audio.ontimeupdate=()=>{reconcileSeek();if(!dragging)refresh();};
audio.onplay=audio.onpause=updatePlay;
audio.onplaying=()=>{reconcileSeek();updatePlay();};
audio.onseeked=()=>{reconcileSeek();if(!dragging)refresh();updateMedia();};
audio.onended=()=>{
  pendingSeek=null;
  if(repeat){seek(0);start();return;}
  const i=tracks.indexOf(current);
  if(i+1<tracks.length)choose(tracks[i+1],true);
  else note('End of queue · Press Play to restart');
};
audio.onerror=()=>{
  if(current===demo&&url){
    // A few desktop media backends accept HTTP sources only.
    const old=url;
    url=null;
    audio.src='SignalRun.m4a';
    audio.load();
    URL.revokeObjectURL(old);
    if(requestPlayback)start();
    return;
  }
  note('Couldn’t open this audio. Reload in Safari or import another file.',true);
};
async function prepareDemo(){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const response=await fetch('SignalRun.m4a',{signal:controller.signal});
    if(!response.ok)return;
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength>1024 && String.fromCharCode(...new Uint8Array(bytes,4,4))==='ftyp'){
      demo.blob=new Blob([bytes],{type:'audio/mp4'});
    }
  }catch{
    // Use the HTTP media element directly if fetch is unavailable.
  }finally{
    clearTimeout(timeout);
    demoLoaded=true;
  }
}
const demoReady=prepareDemo();
window.addEventListener('resize',()=>refresh());
document.addEventListener('visibilitychange',()=>{if(!document.hidden){updatePlay();refresh();}});
installMedia();choose(demo);
