import {swipeDirection,letterIndex,suggestFiles,trialFields,trialOptions,trialReport,sameSheet,bundleGuide,parseGuide,readPack,estimatedTime,seekURL,durationText as fmt,parseClock,place,pick,byTime,shareCode,readInvite,canApply,calendar,visible} from './model.js'
const $=s=>document.getElementById(s), all=s=>Array.from(document.querySelectorAll(s)), audio=document.querySelector('audio')
const escape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const icons={settings:'M4 7h7m4 0h5m-16 10h3m4 0h9 M11 4v6M7 14v6',play:'M7 4L20 12L7 20Z',pause:'M6 5h4v14H6zM15 5h4v14h-4z',next:'M4 5l11 7-11 7zM19 5v14',prev:'M20 5L9 12l11 7zM5 5v14',skip:'M2 5l8 7-8 7zM11 5l8 7-8 7zM22 5v14',back:'M22 5l-8 7 8 7zM13 5l-8 7 8 7zM2 5v14',pin:'M8 3h8l-1 7 4 5H5l4-5zM12 15v6',more:'M4 12h.2m7.7 0h.2m7.7 0h.2',mark:'M6 21V5q0-2 2-2h8q2 0 2 2v16l-6-4zM10 10h4m-2-2v4',disc:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5.5 12Q6 7 11 6',library:'M4 4v16M9 4v16M14 5l5 15',plus:'M12 5v14M5 12h14',search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',share:'M5 9H3v12h18V9h-2M12 15V2M7 7l5-5 5 5',x:'M6 6l12 12M6 18L18 6',edit:'M6 20l-3 1 1-5L17 3l4 4L8 20zM15 5l4 4',shortcut:'M2 9l10-6 10 6-10 6zM2 15l10 6 10-6',wave:'M3 10v4M7 6v12M12 3v18M17 8v8M21 10v4',check:'M4 12l6 6L21 6'}
function svg(name){return '<svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(name==='more'?3.5:1.9)+'" fill="'+(['play','pause','next','prev','back','skip'].includes(name)?'currentColor':'none')+'" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'}
all('[data-icon]').forEach(b=>b.innerHTML=svg(b.dataset.icon))
let toastTimer
function toast(s){clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3000)}
function info(s){$('status').textContent=s}
function dialog(t,html){$('dialogTitle').textContent=t;$('body').innerHTML=html;$('body').scrollTop=0;if(!$('sheet').open)$('sheet').showModal();$('sheet').scrollTop=0}
const close=()=>$('sheet').close()
$('doneDialog').onclick=close
const button=(id,text,cls='minor')=>'<button id="'+id+'" class="'+cls+'">'+text+'</button>'
const dbPromise=new Promise((resolve,reject)=>{
 const req=indexedDB.open('checkpoints-listen-1',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('tracks')
 req.onsuccess=()=>resolve(req.result)
 req.onerror=()=>reject(req.error)
}).catch(()=>null)
async function fileDB(op,id,file){
 const db=await dbPromise
 if(!db)throw Error('Local file storage is unavailable. Try Safari outside Private Browsing.')
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('tracks',op==='get'?'readonly':'readwrite')
 const store=tx.objectStore('tracks')
 const r=op==='put'?store.put(file,id):store[op](id)
 tx.oncomplete=()=>resolve(r.result)
 tx.onabort=()=>reject(tx.error||Error('Cannot update files. Check your available storage.'))
 })
}
const key='sc-listen-v1'
let state={points:{},pinned:[],files:[],sheets:[],recent:[],limit:2,sort:'recent',wheel:false}
try{Object.assign(state,JSON.parse(localStorage.getItem(key)||'{}'))}catch{toast('Only this session is available. Check browser storage.')}
function save(){try{localStorage.setItem(key,JSON.stringify(state));return true}catch{toast('Couldn’t save changes. Free up storage.');return false}}
let demos=[],current,sheetTrack,sourceURL='',generation=0,waiting=null,activePage='player',filter='all',maxRows=60,maxGuides=35,guideData,queue=[],wants=false,remoteTime=0,remoteNow=-1,dragging=false
let playRequest=0
const tracks=()=>[...demos,...state.files,...state.sheets]
const find=id=>tracks().find(t=>t.id===id)
const marks=t=>state.points[t.id]||t.cues||[]
function image(t){
 if(!t.local)return t.id+'.svg'
 const seed=t.id.slice(5),hue=parseInt(seed.slice(0,4),16)%360
 const bars=Array.from({length:11},(_,i)=>{
 const h=8+parseInt(seed[i+5],16)*2.8
 return '<rect x="'+(23+i*5)+'" y="'+(50-h/2)+'" width="3" height="'+h+'" rx="1.5"/>'
 }).join('')
 const art='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl('+hue+',68%,50%)"/><stop offset="1" stop-color="hsl('+((hue+68)%360)+',58%,15%)"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><g fill="none" stroke="white" opacity=".2"><circle cx="50" cy="50" r="39"/><circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="45"/></g><g fill="#fff">'+bars+'</g></svg>'
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art)
}
const pos=()=>waiting??(Number.isFinite(audio.currentTime)?audio.currentTime:0)
const duration=()=>Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:current.duration
const scrollMemory={library:0,browse:0}
function go(name){
 const previous=activePage
 if(previous in scrollMemory)scrollMemory[previous]=previous===name?0:window.scrollY
 if(activePage==='companion'&&name!=='companion')stopTimer()
 activePage=name
 all('.page').forEach(p=>p.hidden=p.id!==name)
 all('nav button').forEach(b=>{const on=b.id===(name==='companion'?'browse':name)+'Tab';b.classList.toggle('selected',on);b.setAttribute('aria-current',on?'page':'false')})
 $('mini').hidden=name==='player'||name==='companion'
 if(name==='library')renderList()
 if(name==='settings')settings()
 if(name==='browse')catalog()
 if(name==='player')draw()
 window.scrollTo(0,scrollMemory[name]||0)
}
for(const page of ['player','library','browse','settings'])$(page+'Tab').onclick=()=>go(page)
$('home').onclick=()=>location.assign('./')
$('resume').onclick=()=>go('player')
$('goGuides').onclick=$('returnGuides').onclick=()=>go('browse')
$('showLibrary').onclick=()=>go('library')
function sync(){
 const mode=wants?'pause':'play'
 $('miniPlay').innerHTML=$('play').innerHTML=svg(mode)
 $('play').setAttribute('aria-label',wants?'Pause':'Play')
 if('mediaSession' in navigator)try{navigator.mediaSession.playbackState=wants?'playing':'paused'}catch{}
}
function select(track,autoplay=false,order=null,loading=false){
 if(track.sheet){showGuide(track);return}
 const token=++generation
 audio.pause();audio.removeAttribute('src');audio.load()
 if(sourceURL)URL.revokeObjectURL(sourceURL)
 sourceURL='';clearTimeout(attempt);waiting=null;wants=autoplay;current=track;dragging=false;remoteNow=-1
 queue=order||tracks().filter(t=>!t.sheet).map(t=>t.id)
 state.last=track.id
 if(autoplay)recent(track)
 save()
 $('title').textContent=$('miniTitle').textContent=track.title
 $('artist').textContent=track.artist
 $('source').textContent=track.local?'ON THIS DEVICE':'ORIGINAL'
 $('cover').src=$('artMini').src=image(track)
 $('pin').setAttribute('aria-pressed',state.pinned.includes(track.id))
 $('seek').max=track.duration
 info('Play a track and save a moment.')
 $('play').disabled=true
 renderMarks();sync();if(!loading||activePage==='player')go('player')
 const bind=blob=>{
 if(generation!==token)return
 if(blob){sourceURL=URL.createObjectURL(blob);audio.src=sourceURL}else audio.src=track.file
 $('play').disabled=false
 if(wants)play()
 }
 // Use a complete typed Blob so Safari can seek on hosts without byte-range support.
 const file=track.local?fileDB('get',track.id).then(value=>value?.bytes instanceof ArrayBuffer?new Blob([value.bytes],{type:value.type}):value):fetch(track.file).then(async r=>{
  if(!r.ok)throw Error('Audio unavailable.')
  return new Blob([await r.arrayBuffer()],{type:track.file.endsWith('m4a')?'audio/mp4':'audio/mpeg'})
 })
 file.then(b=>{if(!b)throw Error('Missing file. Import this file again.');bind(b)}).catch(e=>{
  if(generation!==token)return
  if(!track.local){bind();return}
  waiting=null;clearTimeout(attempt);wants=false;sync();info(e.message)
 })
}
function recent(t){state.recent=[t.id,...state.recent.filter(x=>x!==t.id)].slice(0,500)}
function play(){
 const token=generation,request=++playRequest
 wants=true;sync();recent(current);save()
 audio.play().then(()=>{if(generation===token&&wants){info('Tap a time to jump, or mark one of your own.');media()}}).catch(err=>{
 if(generation!==token||!wants||request!==playRequest||err.name==='NotSupportedError'&&sourceURL&&!current.local)return
 wants=false;sync()
 info(err.name==='NotAllowedError'?'Ready. Tap Play to start.':'Couldn’t start audio. Try Play again.')
 })
}
function pause(){wants=false;audio.pause();sync();info('Paused. Tap a checkpoint to listen.')}
$('play').onclick=$('miniPlay').onclick=()=>wants?pause():play()
let attempt, firstAttempt=0,requestedAt=0,seekBegan=0
function reconcile(){
 clearTimeout(attempt)
 if(waiting===null||!current)return
 const now=performance.now()
 if(now-seekBegan>15000){waiting=null;draw();info('Couldn’t reach that time. Tap to try again.');return}
 if(audio.readyState>0&&!audio.seeking){
  if(!firstAttempt)firstAttempt=now
  const gap=audio.currentTime-waiting
  const cushion=requestedAt&&!audio.paused?Math.min(.85,(now-requestedAt)/1000+.12):.12
  if(gap>=-.12&&gap<=cushion){
   waiting=null;draw();mediaPosition();return
  }
  if(now-firstAttempt>=3500){
   waiting=null;draw();info('Jump missed. Tap the time again.');return
  }
  if(!requestedAt||now-requestedAt>=130){
   requestedAt=now
   try{audio.currentTime=waiting}catch{}
  }
 }
 const token=generation
 attempt=setTimeout(()=>{if(token===generation)reconcile()},90)
}
function seek(t,start=false){
 if(!current||!Number.isFinite(t))return
 waiting=Math.max(0,Math.min(duration()-.1,t))
 firstAttempt=0;requestedAt=0;seekBegan=performance.now()
 reconcile()
 if(start&&!wants){
  if(!$('play').disabled)play()
  else{wants=true;sync()}
 }
 draw()
}
function move(dir,wrap=true){
 const i=queue.indexOf(current.id)
 let next=i+dir
 if(next>=queue.length&&!wrap){pause();info('End of queue.');return}
 next=(next+queue.length)%queue.length
 const t=find(queue[next]);if(t)select(t,true,queue)
}
function jump(dir,remote=false){
 const time=remote&&performance.now()-remoteTime<650&&remoteNow>=0?remoteNow:pos()
 const target=pick(time,marks(current),dir,duration())
 remoteTime=performance.now();remoteNow=target??-1
 if(target===null){if(marks(current).length)seek(marks(current)[0].time,true);else seek(Math.min(time+15,duration()-.5),true)}
 else seek(target,true)
 if(remote)info('Received a media button press.')
}
$('prev').onclick=()=>jump(-1);$('next').onclick=()=>jump(1)
$('skip').onclick=()=>move(1);$('back').onclick=()=>move(-1)
function media(){
 if(!('mediaSession' in navigator))return
 const s=navigator.mediaSession
 try{s.metadata=new MediaMetadata({title:current.title,artist:current.artist,album:'Song Checkpoints',artwork:[{src:new URL(image(current),location.href).href,type:'image/svg+xml'}]})}catch{}
 for(const [name,fn] of Object.entries({play,pause,previoustrack:()=>state.wheel?jump(-1,true):move(-1),nexttrack:()=>state.wheel?jump(1,true):move(1),seekto:e=>seek(e.seekTime),seekforward:()=>jump(1,true),seekbackward:()=>jump(-1,true)})){
 try{s.setActionHandler(name,fn)}catch{}
 }
}
audio.onloadedmetadata=()=>{if(!current)return;reconcile();draw()}
audio.onplaying=()=>{wants=true;sync();reconcile()}
audio.onpause=()=>{if(audio.paused&&!audio.ended&&audio.readyState>0&&!audio.seeking){wants=false;sync()}}
audio.onended=()=>move(1,false)
audio.onerror=()=>{
 if(!audio.getAttribute('src'))return
 if(current&&!current.local&&sourceURL&&audio.src===sourceURL){
  URL.revokeObjectURL(sourceURL);sourceURL='';audio.src=current.file;audio.load()
  if(wants)play()
  return
 }
 waiting=null;clearTimeout(attempt);info('Cannot play this recording. Check the file format.');wants=false;sync()
}
audio.ontimeupdate=()=>{if(activePage==='player')draw()}
audio.onseeked=()=>{reconcile();draw();if(!audio.paused)mediaPosition()}
function mediaPosition(){
 if(!current||!navigator.mediaSession?.setPositionState)return
 try{navigator.mediaSession.setPositionState({duration:duration(),position:Math.min(pos(),duration()),playbackRate:audio.playbackRate})}catch{}
}
$('seek').oninput=e=>{dragging=true;draw(+e.target.value)}
$('seek').onchange=e=>{dragging=false;seek(+e.target.value)}
$('seek').onblur=()=>{dragging=false}
function draw(value){
 if(!current||activePage!=='player')return
 const c=$('wave'),width=c.clientWidth,height=c.clientHeight
 if(!width||!height)return
 const durationS=duration(), t=value??(dragging?+$('seek').value:pos()), pts=marks(current)
 $('seek').max=durationS;if(!dragging)$('seek').value=t
 $('seek').setAttribute('aria-valuetext',fmt(t,true)+' of '+fmt(durationS))
 $('now').textContent=fmt(t);$('duration').textContent=fmt(durationS)
 const selected=byTime(pts,t)
 $('section').textContent=selected?.label||'Intro'
 all('#marks [data-time]').forEach(b=>b.parentElement.classList.toggle('active',+b.dataset.time===selected?.time))
 const dpr=Math.min(3,devicePixelRatio)
 if(c.width!==Math.round(width*dpr)||c.height!==Math.round(height*dpr)){c.width=Math.round(width*dpr);c.height=Math.round(height*dpr)}
 const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height)
 const x=t/durationS*width
 const bars=current.wave96||[]
 const n=Math.floor(width/4.3)
 for(let i=0;i<n;i++){
 const left=i*width/n,h=bars.length?Math.max(2,bars[Math.floor(i*bars.length/n)]/100*(height-16)):5
 ctx.fillStyle=left<=x?'#cdfa78':'#515666'
 ctx.fillRect(left,(height-h)/2,2.65,h)
 }
 for(const p of pts){
 const px=p.time/durationS*width;ctx.fillStyle=p.personal?'#fff':'#cdfa78'
 ctx.fillRect(px-1,6,2,height-11);ctx.beginPath();ctx.arc(px,5,3.2,0,2*Math.PI);ctx.fill()
 }
 ctx.fillStyle='#fff';ctx.fillRect(Math.min(x,width-2),1,2.25,height-2)
}
window.addEventListener('resize',()=>draw())
function renderMarks(){
 $('amount').textContent=marks(current).length||''
 $('marks').innerHTML=rows(current)
 draw()
}
function rows(t){
 return marks(t).map((p,i)=>'<div class="line"><button data-time="'+p.time+'"><span class="clock">'+fmt(p.time,true)+'</span><strong><b>'+escape(p.label||'Moment '+(i+1))+'</b><small>'+(p.personal?'Saved by you':p.shared?'Shared':t.sheet?'Suggested section':'Original')+'</small></strong></button><button class="rowIcon" data-edit="'+i+'" aria-label="Edit '+escape(p.label)+'">'+svg('edit')+'</button></div>').join('')||'<p class="blank">No saved moments yet.</p>'
}
function changed(t,points){
 state.points[t.id]=points
 save()
 if(t.id===current.id)renderMarks()
 if(t.sheet&&activePage==='companion')showGuide(t,false)
}
function feedback(t,message){if(t.id===current.id&&activePage==='player')info(message);else toast(message)}
function placeHere(t,time,manual=false,label='',offset=manual?0:.3){
 const result=place(marks(t),time,t.duration,t.sheet?0:state.limit,label,offset)
 if(result.status==='limit'){
 const fee=state.price==='year'?'$9.99 / year':'$6.99 once'
 dialog('More room for moments','<p>You saved '+state.limit+' personal checkpoint'+(state.limit===1?'':'s')+' on this track. All your marks stay playable and editable.</p><p><b>Unlimited · '+fee+'</b></p><p class="muted">Pricing study only. No purchase or payment information. Preview unlimited local marks on this device for free.</p>'+button('preview','Try unlimited for free','big')+button('stay','Keep current limit'))
 $('preview').onclick=()=>{close();state.condition??={limit:state.limit,price:state.price||'once'};state.limit=0;save();placeHere(t,time,manual,label,offset)}
 $('stay').onclick=close
 return
 }
 if(result.status==='invalid'){feedback(t,'Choose a time within the track.');return}
 if(result.status==='duplicate'){feedback(t,'Already marked near '+fmt(result.point.time,true));return}
 changed(t,result.points)
 feedback(t,'Saved at '+fmt(result.point.time,true)+' · Tap the pencil to name it.')
 navigator.vibrate?.(12)
}
function drop(){placeHere(current,pos())}
$('drop').onclick=$('miniDrop').onclick=drop
function editor(t,i){
 const p=marks(t)[i],time=p?.time??pos()
 dialog(p?'Edit checkpoint':'Add checkpoint','<label>Label<input maxlength="60" placeholder="Chorus, solo, drop…" id="label"></label><label>Track time<input id="at" type="text" value="'+fmt(time,true)+'" autocapitalize="off"></label><div class="pair">'+button('earlier','−0.5s')+button('later','+0.5s')+'</div><p id="validation" role="alert"></p>'+button('saveMark','Save checkpoint','big')+(p?button('deleteMark','Remove checkpoint','minor danger'):''))
 $('label').value=p?.label||''
 function nudge(delta){const t0=parseClock($('at').value);if(t0!==null)$('at').value=fmt(Math.min(t.duration-.5,Math.max(0,t0+delta)),true)}
 $('earlier').onclick=()=>nudge(-.5);$('later').onclick=()=>nudge(.5)
 $('saveMark').onclick=()=>{
 const x=parseClock($('at').value),name=$('label').value.trim().slice(0,60)
 if(x===null||x>=t.duration){$('validation').textContent='Enter a time inside this track, like 0:32.';return}
 if(marks(t).some((m,j)=>j!==i&&Math.abs(m.time-x)<.25)){$('validation').textContent='Another mark is already here.';return}
 if(!p){close();placeHere(t,x,true,name);return}
 const points=marks(t).slice()
 points[i]={...p,time:x,label:name||'Moment '+(i+1)}
 changed(t,points.sort((a,b)=>a.time-b.time));close()
 }
 if(p)$('deleteMark').onclick=()=>{changed(t,marks(t).filter((_,j)=>i!==j));close();feedback(t,'Checkpoint removed')}
}
$('manual').onclick=()=>editor(current,-1)
$('marks').onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.edit!==undefined)editor(current,+b.dataset.edit)
 else seek(+b.dataset.time,true)
}
function togglePin(t){
 const on=state.pinned.includes(t.id)
 state.pinned=on?state.pinned.filter(i=>i!==t.id):[t.id,...state.pinned]
 if(t.id===current.id)$('pin').setAttribute('aria-pressed',!on)
 save()
 if(activePage==='library')renderList();
 toast(on?'Unpinned':'Pinned to the top of Library')
}
$('pin').onclick=()=>togglePin(current)
function options(t){
 dialog('Track options','<p><b>'+escape(t.title)+'</b></p>'+button('star',state.pinned.includes(t.id)?'Unpin':'Pin to Library')+button('sheetApply','Find section times')+button('reset','Reset checkpoints','minor danger')+(t.local||t.sheet?button('remove','Remove from this device','minor danger'):''))
 $('star').onclick=()=>{togglePin(t);close()}
 $('sheetApply').onclick=()=>{close();if(t.local){go('library');reviewFiles();return}$('catalogQuery').value=t.title;go('browse')}
 if(!t.local&&!t.sheet)$('sheetApply').hidden=true
 $('reset').onclick=()=>{
  dialog('Reset checkpoints?','<p>Remove your changes for this track and restore the original list. This can’t be undone.</p>'+button('yesReset','Reset this track','minor danger'))
  $('yesReset').onclick=()=>{delete state.points[t.id];save();renderMarks();if(activePage==='library')renderList();if(t.sheet&&activePage==='companion')showGuide(t,false);close()}
 }
 if($('remove'))$('remove').onclick=()=>{
 dialog('Remove track?','<p>Delete this copy and its checkpoints. The original file stays untouched.</p>'+button('erase','Remove track','minor danger'))
 $('erase').onclick=async()=>{
  if(t.local)try{await fileDB('delete',t.id)}catch{toast('Couldn’t delete this recording.');close();return}
  state.files=state.files.filter(x=>x.id!==t.id);state.sheets=state.sheets.filter(x=>x.id!==t.id)
  state.pinned=state.pinned.filter(i=>i!==t.id);state.recent=state.recent.filter(i=>i!==t.id);queue=queue.filter(i=>i!==t.id)
  delete state.points[t.id];if(t.id===current.id)select(demos[0]);filter='all';save();close();go('library')
 }
 }
}
$('details').onclick=()=>options(current)
function shareTrack(t){
 try{
 const pts=marks(t),code=t.sheet?bundleGuide(t,pts):shareCode(t,pts)
 const url=location.origin+location.pathname+(t.sheet?'#guide=':'#cues=')+code
 const note=t.sheet?'This link includes the song, artist or version and '+pts.length+' labeled times. Check your labels before sharing. Your friend will review the recording.':pts.length+' timestamps and labels. No song title is added.'+(t.local?' Includes a file fingerprint. Your friend needs the exact same file.':'')
 dialog(t.sheet?'Share song guide':'Share checkpoints','<p>'+note+'</p><p class="muted">Anyone with the link can see these details. No audio or listening history is included.</p><input id="invite" readonly aria-label="Invitation link"><p class="muted" id="linkInfo"></p>'+button('copy','Copy link','big')+(navigator.share?button('nativeShare','Share…'):''))
 $('invite').value=url
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('linkInfo').textContent='Link copied.'}catch{$('invite').select();$('linkInfo').textContent='Select and copy the link.'}}
 if($('nativeShare'))$('nativeShare').onclick=()=>navigator.share({title:'Song Checkpoints',url}).catch(()=>{})
 }catch(e){toast(e.message)}
}
$('share').onclick=()=>shareTrack(current)
function inviteGuide(){
 let g
 try{g=parseGuide(location.hash.slice(7))}catch{toast('Damaged or incomplete song guide.');return}
 const existing=find(g.id)
 if(existing&&!sameSheet(existing,g)){toast('The recording or version conflicts with your library.');return}
 dialog('Review song guide','<p><b>'+escape(g.title)+'</b><br>'+escape(g.artist)+' · '+fmt(g.duration)+'</p><p class="muted">A listener shared these times. Check your version. Your current marks will stay in place.</p>'+g.cues.map(c=>'<p>'+fmt(c.time,true)+' · '+escape(c.label)+'</p>').join('')+'<label class="check"><input type="checkbox" id="confirmInvite">I checked the recording and timing.</label>'+button('acceptGuide','Save song guide','big')+button('decline','Decline'))
 const end=()=>{history.replaceState({},'',location.pathname+location.search);close()}
 $('decline').onclick=end
 $('acceptGuide').disabled=true
 $('confirmInvite').onchange=e=>$('acceptGuide').disabled=!e.target.checked
 $('acceptGuide').onclick=()=>{
 if(!$('confirmInvite').checked)return
 const t=existing||g,points=existing?marks(t).slice():[]
 for(const p of g.cues)if(p.time<t.duration&&!points.some(x=>Math.abs(x.time-p.time)<.05))points.push(p)
 if(!existing)state.sheets.unshift(g)
 changed(t,points.sort((a,b)=>a.time-b.time));end();showGuide(t)
 }
}
function invitation(){
 const study=trialOptions(location.hash);if(study){offerTrial(study);return}
 if(['#files','#preferences','#player'].includes(location.hash)){
   go({'#files':'library','#preferences':'settings','#player':'player'}[location.hash])
   history.replaceState({},'',location.pathname+location.search);return
 }
 if(location.hash==='#results'){feedbackForm();history.replaceState({},'',location.pathname);return}
 if(location.hash.startsWith('#guide=')){inviteGuide();return}
 if(location.hash==='#install'){setup();history.replaceState({},'',location.pathname);return}
 if(location.hash==='#guides'){go('browse');history.replaceState({},'',location.pathname);return}
 if(!location.hash.startsWith('#cues='))return
 let offer
 try{offer=readInvite(location.hash.slice(6))}catch{toast('The invitation is damaged or incomplete.');return}
 const t=tracks().find(x=>canApply(x,offer))
 if(!t){
 dialog('Same recording required','<p>Choose the same unmodified audio file from Files to review this invitation. There’s no audio in the link.</p>'+button('importLink','Choose an audio file','big'))
 $('importLink').onclick=()=>{close();$('files').click()}
 return
 }
 dialog('Review checkpoints','<p><b>'+escape(t.title)+'</b></p><p class="muted">Add new moments to this recording. Existing times take priority.</p>'+offer.points.map(x=>'<p>'+fmt(x.time,true)+' · '+escape(x.label)+'</p>').join('')+button('accept','Add checkpoints','big')+button('decline','Decline'))
 const end=()=>{history.replaceState({},'',location.pathname+location.search);close()}
 $('decline').onclick=end
 $('accept').onclick=()=>{
 const points=marks(t).slice()
 for(const p of offer.points)if(!points.some(x=>Math.abs(x.time-p.time)<.05))points.push({...p,shared:true})
 changed(t,points.sort((a,b)=>a.time-b.time));end();select(t);info('Shared checkpoints added. Tap a time to play.')
 }
}
window.addEventListener('hashchange',()=>{if(current)invitation()})
function row(t,guide=false){
 const id=guide?'data-sheet':'data-id'
 const n=guide?t.points.length:marks(t).length
 const art=t.sheet||guide?'<span class="art">'+svg('wave')+'</span>':'<img loading="lazy" alt="" src="'+image(t)+'">'
 return '<div class="line"><button '+id+'="'+escape(t.id)+'">'+art+'<strong><b>'+(state.pinned.includes(t.id)?'★ ':'')+escape(t.title)+'</b><small>'+escape(t.artist)+' · '+fmt(t.duration)+' · '+n+(t.sheet||guide?' sections':' marks')+'</small></strong></button>'+(guide?'':'<button class="rowIcon" data-options="'+escape(t.id)+'" aria-label="Options for '+escape(t.title)+'">'+svg('more')+'</button>')+'</div>'
}
let browsing=[]
function showLetter(i){
 const rowIndex=Number(i)
 if(!Number.isInteger(rowIndex)||rowIndex<0||rowIndex>=browsing.length)return
 if(rowIndex>=maxRows){maxRows=rowIndex+60;renderList()}
 const row=$('trackList').children[rowIndex]
 if(row){row.scrollIntoView({block:'start'});row.querySelector('button')?.focus({preventScroll:true})}
}
$('jumpList').onclick=e=>{
 const b=e.target.closest('[data-row]');if(!b)return
 showLetter(b.dataset.row)
}
let gesture=null
$('cover').addEventListener('touchstart',e=>{
 const finger=e.touches[0]
 gesture=e.touches.length===1?{x:finger.clientX,y:finger.clientY,start:performance.now()}:null
},{passive:true})
$('cover').addEventListener('touchcancel',()=>{gesture=null})
$('cover').addEventListener('touchend',e=>{
 if(!gesture||e.touches.length)return
 const finger=e.changedTouches[0]
 const dir=swipeDirection(finger.clientX-gesture.x,finger.clientY-gesture.y,performance.now()-gesture.start)
 gesture=null
 if(dir&&queue.length>1)move(dir)
},{passive:true})
let order=[]
function renderList(){
 $('reviewFiles').hidden=!state.files.length||!['all','files'].includes(filter)
 const list=visible(tracks(),{query:$('search').value,filter,sort:state.sort,pinned:state.pinned,recent:state.recent,points:Object.fromEntries(tracks().map(t=>[t.id,marks(t)]))})
 browsing=list
 const letters=letterIndex(list,state.sort,state.pinned)
 $('jumpList').hidden=list.length<25||letters.length<2
 $('jumpList').innerHTML=letters.map(([name,index])=>'<button data-row="'+index+'" aria-label="Jump to '+name+'">'+name+'</button>').join('')
 order=list.filter(t=>!t.sheet).map(t=>t.id)
 $('trackList').innerHTML=list.slice(0,maxRows).map(t=>row(t)).join('')||'<p class="blank">No matches. Try another filter or add a track.</p>'
 $('moreTracks').hidden=list.length<=maxRows
 $('totals').textContent=list.length+(list.length===1?' track':' tracks')
 $('order').textContent={recent:'Recently played',name:'Title · A–Z',artist:'Artist · A–Z'}[state.sort]
 all('[data-filter]').forEach(b=>{b.classList.toggle('chosen',b.dataset.filter===filter);b.setAttribute('aria-pressed',b.dataset.filter===filter)})
}
$('search').oninput=()=>{maxRows=60;renderList();if(scrollY>100)window.scrollTo(0,70)}
$('filters').onclick=e=>{const f=e.target.closest('button')?.dataset.filter;if(f){maxRows=60;filter=f;renderList()}}
$('order').onclick=()=>{state.sort={recent:'name',name:'artist',artist:'recent'}[state.sort];save();renderList()}
$('moreTracks').onclick=()=>{
 $('trackList').insertAdjacentHTML('beforeend',browsing.slice(maxRows,maxRows+60).map(t=>row(t)).join(''))
 maxRows+=60;$('moreTracks').hidden=browsing.length<=maxRows
}
$('trackList').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.options)options(find(b.dataset.options));else select(find(b.dataset.id),true,order)}
$('import').onclick=()=>$('files').click()
async function reviewFiles(){
 const review=$('reviewFiles')
 review.disabled=true
 try{
 if(!guideData)await catalog()
 if(!guideData){toast('Reconnect to find suggested times.');return}
 const hits=suggestFiles(state.files,guideData,state.points)
 if(!hits.length){
 dialog('No new matches','<p>We look for a single song with a matching filename and duration within two seconds. No audio leaves this device.</p><p>Try filenames like Artist – Title. For another version, use Add time on the player.</p>'+button('closeReview','Done','big'))
 $('closeReview').onclick=close;return
 }
 const choices=hits.slice(0,40)
 dialog('Review song versions','<p>'+hits.length+' possible matches. Check the recording and timing before adding sections. Your own marks stay in place.</p>'+choices.map(({guide:g,file:f},i)=>'<label class="check verifyFile"><input type="checkbox" data-file-match="'+i+'"><span><b>'+escape(f.title)+'</b> · '+fmt(f.duration)+'<small>'+escape(g.artist)+' · '+escape(g.title)+' · '+fmt(g.duration)+'</small><small>'+g.points.slice(0,4).map(p=>fmt(p.time)+' '+escape(p.label)).join(' · ')+'</small></span></label>').join('')+'<p class="muted">SALAMI estimates only. Check for edits, mixes and live versions.'+(hits.length>40?' Review up to 40 tracks at once.':'')+'</p>'+button('acceptFiles','Add selected guides','big'))
 const selected=()=>all('[data-file-match]:checked').map(c=>choices[Number(c.dataset.fileMatch)])
 $('acceptFiles').disabled=true
 for(const c of all('[data-file-match]'))c.onchange=()=>{$('acceptFiles').disabled=!selected().length}
 $('acceptFiles').onclick=()=>{
 const requested=selected()
 if(!requested.length)return
 for(const pair of requested)applyGuide(pair.file,pair.guide)
 renderList();close();toast('Added sections to '+requested.length+' recording'+(requested.length===1?'':'s')+'.')
 }
 }finally{review.disabled=false}
}
$('reviewFiles').onclick=reviewFiles
async function metadata(file){
 const a=new Audio();a.preload='metadata'
 const url=URL.createObjectURL(file)
 try{
 const length=await new Promise((ok,no)=>{
 const timer=setTimeout(()=>no(Error('Could not read audio.')),15000)
 a.onloadedmetadata=()=>{clearTimeout(timer);ok(a.duration)}
 a.onerror=()=>{clearTimeout(timer);no(Error('Unsupported recording.'))};a.src=url
 })
 if(!Number.isFinite(length)||length<1||length>86400)throw Error('Unsupported duration.')
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
 const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 return {id:'file:'+digest,duration:length,local:true,artist:'On this device',title:file.name.replace(/\.[^.]+$/,'').slice(0,120)||'Untitled'}
 }finally{URL.revokeObjectURL(url)}
}
$('files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value=''
 if(!files.length)return
 $('import').disabled=true
 const results=[],failed=[]
 const oldImport=$('import').innerHTML
 for(const [index,file] of files.entries()){
 $('import').textContent='Adding '+(index+1)+' / '+files.length
 try{
 if(file.size>100*1024*1024||!file.size)throw Error('Use files up to 100 MB.')
 const t=await metadata(file)
 try{await fileDB('put',t.id,file)}
 catch{await fileDB('put',t.id,{bytes:await file.arrayBuffer(),type:file.type||'audio/mpeg'})}
 if(!find(t.id))state.files.unshift(t)
 results.push(t);save()
 }catch(e){failed.push(file.name+' · '+e.message)}
 }
 $('import').disabled=false;$('import').innerHTML=oldImport
 if(results.length){
 filter='all';$('search').value='';scrollMemory.library=0
 select(results[0],false,[...new Set([...results.map(x=>x.id),...tracks().filter(t=>!t.sheet).map(t=>t.id)])])
 info('Ready on this device. Tap Play to start.')
 }
 if(failed.length){dialog('Files skipped','<p>'+failed.map(escape).join('<br>')+'</p>')}
 else invitation()
}
let guideResults=[]
async function catalog(){
 try{
 if(!guideData){
 $('catalog').textContent='Loading guides…'
 const r=await fetch('salami.json')
 if(!r.ok)throw Error()
 guideData=await r.json()
 }
 const q=$('catalogQuery').value.trim()
 const results=q?visible(guideData,{query:q,sort:'artist'}):guideData
 guideResults=results
 $('resultTitle').textContent=q?'Matches':'Suggested moments'
 $('catalogCount').textContent=results.length.toLocaleString('en-US')+' songs'
 $('catalog').innerHTML=results.slice(0,maxGuides).map(t=>row(t,true)).join('')||'<p class="blank">No match yet. Use New to start your own song guide.</p>'
 $('moreSheets').hidden=results.length<=maxGuides
 }catch{$('catalog').textContent='Reconnect to load suggestions. Your saved guides are in Library.'}
}
$('catalogQuery').oninput=()=>{maxGuides=35;catalog();if(scrollY>250)window.scrollTo(0,190)}
$('moreSheets').onclick=()=>{
 $('catalog').insertAdjacentHTML('beforeend',guideResults.slice(maxGuides,maxGuides+35).map(t=>row(t,true)).join(''))
 maxGuides+=35;$('moreSheets').hidden=guideResults.length<=maxGuides
}
if('IntersectionObserver' in window){
 const lazy=new IntersectionObserver(entries=>{
 for(const row of entries)if(row.isIntersecting&&!row.target.hidden&&!row.target.closest('[hidden]'))row.target.click()
 },{rootMargin:'0px 0px 220px 0px'})
 lazy.observe($('moreTracks'));lazy.observe($('moreSheets'))
}
$('catalog').onclick=e=>{
 const id=e.target.closest('[data-sheet]')?.dataset.sheet;if(!id)return
 if(find(id)){showGuide(find(id));return}
 const t=guideData.find(x=>x.id===id)
 const match=state.files.find(x=>x.title.toLowerCase()===t.title.toLowerCase()&&Math.abs(x.duration-t.duration)<2)
 dialog('Check your version','<p><b>'+escape(t.title)+'</b><br>'+escape(t.artist)+' · '+fmt(t.duration)+'</p><p class="muted">These sections are estimates from SALAMI. Edits, remixes and live recordings can differ.</p><p>'+t.points.slice(0,6).map(x=>fmt(x.time)+' '+escape(x.label)).join(' · ')+'</p><label class="check"><input type="checkbox" id="confirmVersion">I checked the version and timing.</label>'+button('saveSheet','Use guide','big')+(match?button('applyFile','Add to matching local file'):''))
 $('saveSheet').disabled=true
 if(match)$('applyFile').disabled=true
 $('confirmVersion').onchange=e=>{$('saveSheet').disabled=!e.target.checked;if(match)$('applyFile').disabled=!e.target.checked}
 $('saveSheet').onclick=()=>{if(!$('confirmVersion').checked)return;const copy={id,title:t.title,artist:t.artist,duration:t.duration,cues:t.points,sheet:true};state.sheets.unshift(copy);save();close();showGuide(copy)}
 if(match)$('applyFile').onclick=()=>{if(!$('confirmVersion').checked)return;applyGuide(match,t);close();select(match)}
}
function applyGuide(file,t){
 const points=marks(file).slice()
 for(const p of t.points)if(p.time<file.duration-.1&&!points.some(x=>Math.abs(x.time-p.time)<.25))points.push({...p,shared:true})
 changed(file,points.sort((a,b)=>a.time-b.time))
}
$('custom').onclick=()=>{
 dialog('New song guide','<p class="muted">Use with music already playing elsewhere. No connection or account required.</p><form id="newGuide"><label>Song<input id="songName" maxlength="110" required></label><label>Artist or version<input id="singer" maxlength="100"></label><label>Duration<input type="text" id="length" placeholder="3:45" required></label><p id="error" role="alert"></p>'+button('create','Save guide','big')+'</form>')
 $('newGuide').onsubmit=e=>{
 e.preventDefault();const d=parseClock($('length').value),title=$('songName').value.trim()
 if(!title||!d||d<1){$('error').textContent='Enter a title and a duration like 3:45.';return}
 const t={id:'manual:'+crypto.randomUUID(),title,artist:$('singer').value.trim()||'Personal guide',duration:d,sheet:true}
 state.sheets.unshift(t);save();close();showGuide(t)
 }
}
let timer={id:null,time:0,anchor:null},ticks
const timedPosition=()=>estimatedTime(timer,Date.now(),sheetTrack.duration)
function stopTimer(){
 if(timer.anchor!==null&&sheetTrack)timer={...timer,time:timedPosition(),anchor:null}
 clearInterval(ticks)
}
function refreshTimer(){
 if(activePage!=='companion'||!$('guideClock'))return
 let time=timedPosition()
 if(time>=sheetTrack.duration){stopTimer();$('manualFeedback').textContent='End of song. Enter a new time to sync again.'}
 const running=timer.anchor!==null
 $('guideClock').textContent=fmt(time,true)
 $('timerToggle').textContent=running?'Pause timer':time>0?'Resume':'Start at 0:00'
 $('timerToggle').disabled=$('guideDrop').disabled=time>=sheetTrack.duration
 $('timerLabel').textContent=running?'Estimated position':time>0?'Timer paused':'Manual timer'
 $('guideMeter').value=time
 all('#guideMarks .line').forEach(el=>el.classList.toggle('active',+el.querySelector('[data-time]').dataset.time===byTime(marks(sheetTrack),time)?.time))
}
function runTimer(seconds){
 stopTimer()
 timer={id:sheetTrack.id,time:seconds,anchor:Date.now()}
 $('manualFeedback').textContent='Resync after a pause, seek or ad in your music app.'
 refreshTimer();ticks=setInterval(refreshTimer,150)
}
const addShortcut='https://www.icloud.com/shortcuts/e80b75f0dbdd4678a7385ce4ffcaaae8'
const downloadShortcut=(name,label,cls='minor')=>'<a class="'+cls+'" id="install'+name+'" download="'+name+'.shortcut" href="'+name+'.shortcut">'+label+'</a>'
function guideTime(t){
 stopTimer();refreshTimer()
 const time=fmt(Math.round(t))
 dialog('Jump to '+time,'<p>Check that the same recording is playing in your music app. Pause the timer during ads or previews.</p><a class="big" id="launchSeek" href="'+escape(seekURL(t))+'">Jump to '+time+' in Shortcuts</a><p class="muted">This sends only the time to CheckpointSeek. Return here and sync the timer after the jump.</p>'+downloadShortcut('CheckpointSeek','Install CheckpointSeek')+'<details><summary>Other ways to jump</summary><p>Drag your player to <b>'+time+'</b> or <a target="_blank" rel="noopener" href="'+addShortcut+'">add Seek to time</a> by Matthew Cassinelli and type the time when prompted.</p><a class="minor" id="launch" href="shortcuts://run-shortcut?name=Seek%20to%20time">Run Seek to time</a>'+button('copyTime','Copy '+time)+'</details>')
 $('copyTime').onclick=async()=>{try{await navigator.clipboard.writeText(time);$('copyTime').textContent='Copied'}catch{$('copyTime').textContent='Enter '+time+' manually'}}
 $('launchSeek').onclick=()=>{$('manualTime').value=time;close()}
}
function showGuide(t,open=true){
 if(timer.id!==t.id){stopTimer();timer={id:t.id,time:0,anchor:null}}
 sheetTrack=t
 if(open){if(wants)pause();go('companion');recent(t);save()}
 const keep=open?'':$('manualTime')?.value
 $('companionBody').innerHTML='<div class="row"><span class="kicker">TIME GUIDE · '+fmt(t.duration)+'</span><span class="row"><button id="shareGuide" aria-label="Share guide" class="rowIcon">'+svg('share')+'</button><button id="guideOptions" class="rowIcon" aria-label="Guide options">'+svg('more')+'</button></span></div><h1>'+escape(t.title)+'</h1><p class="muted">'+escape(t.artist)+'</p><p class="note">Play this song in your music app. Start the timer with the song or sync it to the time you see. It can’t read the other app.</p><div class="timeCard"><div class="row"><div><small id="timerLabel">Manual timer</small><b id="guideClock">0:00.0</b></div>'+button('timerToggle','Start at 0:00')+'</div><progress id="guideMeter" aria-label="Estimated progress" max="'+t.duration+'" value="0"></progress>'+button('guideDrop',svg('mark')+'Drop checkpoint','big')+'</div><div class="timeInputs"><input type="text" inputmode="text" id="manualTime" placeholder="0:45" aria-label="Time on your player" maxlength="12">'+button('syncTime','Sync timer')+button('manualAdd','Save time')+'</div><p id="manualFeedback" role="status" class="note">Enter seconds or minutes and seconds, like 1:30.</p><div class="row sectionTitle"><h2>Moments</h2><button id="setupGuide" class="lite">Set up shortcut</button></div><div id="guideMarks">'+rows(t)+'</div>'
 if(keep)$('manualTime').value=keep
 if(timer.anchor!==null)$('manualFeedback').textContent='Resync after a pause, seek or ad in your music app.'
 $('guideOptions').onclick=()=>options(t)
 $('shareGuide').onclick=()=>shareTrack(t)
 function fromField(sync){
 const time=parseClock($('manualTime').value)
 if(time===null||time>=t.duration){$('manualFeedback').textContent='Use a time before '+fmt(t.duration)+'.';return}
 $('manualTime').blur()
 if(sync)runTimer(time)
 else placeHere(t,time,true)
 }
 $('syncTime').onclick=()=>fromField(true)
 $('manualAdd').onclick=()=>fromField(false)
 $('guideDrop').onclick=()=>placeHere(t,timedPosition(),true,'',timer.anchor===null?0:.3)
 $('timerToggle').onclick=()=>{
 if(timer.anchor===null)runTimer(timer.time)
 else{stopTimer();refreshTimer();$('manualFeedback').textContent='Timer paused. Playback in your music app is separate.'}
 }
 $('setupGuide').onclick=setup
 $('guideMarks').onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.edit!==undefined)editor(t,+b.dataset.edit)
 else guideTime(+b.dataset.time)
 }
 refreshTimer()
}
function setup(){
 dialog('On your iPhone','<p>Use Safari to download each shortcut. Open the file in Downloads or Files, check the single <b>Seek</b> action, then choose <b>Add Shortcut</b>. Keep its name.</p><h3>1 · Test your music app</h3>'+downloadShortcut('Jump45','Get Jump45','big')+'<p>Play a full song in Apple Music, Spotify or SoundCloud. Run Jump45 near the start and again after 1:10. The same song should land at 0:45 each time.</p><a class="minor" href="shortcuts://run-shortcut?name=Jump45">Run installed Jump45</a><h3>2 · Jump to your checkpoints</h3>'+downloadShortcut('CheckpointSeek','Get CheckpointSeek','big')+'<p>From Guides, pick a song and tap a saved time. Choose Jump to send just the seconds to CheckpointSeek.</p><a class="minor" id="testSeek" href="'+escape(seekURL(30))+'">Test a jump to 0:30</a><p class="muted">Each app decides whether to accept Seek. Your subscription stays with that app. Use full, seekable tracks and stop during ads or previews. Test while parked.</p><details><summary>Trouble installing?</summary><p>Confirm the file name ends in .shortcut. Or <a target="_blank" rel="noopener" href="'+addShortcut+'">add Seek to time from iCloud</a> by Matthew Cassinelli and type 0:45 when it asks. Use the music app’s timeline if it ignores Seek.</p><p>Both downloads contain one local Seek action. Shortcuty signed the files during development. No online signing service runs when you listen.</p></details><details><summary>Add to Home Screen</summary><p>In Safari, use Share → Add to Home Screen. Import files in the window you’ll keep using. Safari and Home Screen storage can differ.</p></details>'+button('tryGuide','Open song guides','big')+button('tryNow','Play a demo'))
 $('tryNow').disabled=$('tryGuide').disabled=!current
 $('tryGuide').onclick=()=>{close();go('browse')}
 $('tryNow').onclick=()=>{close();select(demos[0],true)}
}
$('install').onclick=$('shortcuts').onclick=setup
$('install').disabled=$('settingsTab').disabled=false
function offerTrial(study){
 const info=study.limit?'Try '+study.limit+' free personal checkpoint'+(study.limit===1?'':'s')+' on each audio track, then preview unlimited marks for '+(study.price==='year'?'$9.99 per year':'$6.99 once')+'.':'Try unlimited personal checkpoints on every audio track for free.'
 dialog('Try this version','<p>'+info+'</p><p class="muted">No charges or sign-up. Your existing marks stay available. When you finish, you can share answers from Settings → Test results.</p>'+button('joinTest','Start test','big')+button('noTest','Keep my settings'))
 const done=()=>{close();history.replaceState({},'',location.pathname)}
 $('noTest').onclick=done
 $('joinTest').onclick=()=>{Object.assign(state,study,{condition:study,answers:{}});save();done();go('player')}
}
function feedbackForm(){
 const trial=state.condition||{limit:state.limit,price:state.price||'once'}
 let values={...state.answers}
 const fields=Object.entries(trialFields).map(([key,[title,choices]])=>'<label class="testField"><span>'+escape(title)+'</span><select id="rating-'+key+'" data-answer="'+key+'"><option value="">Skip</option>'+Object.entries(choices).map(([id,name])=>'<option value="'+id+'">'+escape(name)+'</option>').join('')+'</select></label>').join('')
 dialog('Test results','<p>Try Jump45 before and after 0:45 on the same full track. Select only what you tried. Test car controls while parked.</p><p class="muted">Answers stay here until you choose to share. No song names, account details or listening history.</p>'+fields+'<h3>What you’ll share</h3><textarea readonly rows="6" id="resultText" aria-label="Results to share"></textarea><p id="copied" role="status"></p>'+button('copyResults','Copy answers','big')+(navigator.share?button('shareResults','Share answers…'):'')+button('clearResults','Clear these answers','minor danger'))
 const render=()=>{$('resultText').value=trialReport({...trial,answers:values});$('copied').textContent=''}
 for(const el of all('[data-answer]')){
 el.value=values[el.dataset.answer]||''
 el.onchange=()=>{values[el.dataset.answer]=el.value;state.answers=values;save();render()}
 }
 render()
 $('copyResults').onclick=async()=>{try{await navigator.clipboard.writeText($('resultText').value);$('copied').textContent='Copied. You can paste this into a message.'}catch{$('resultText').select();$('copied').textContent='Copy the selected text.'}}
 if($('shareResults'))$('shareResults').onclick=()=>navigator.share({text:$('resultText').value}).catch(()=>{})
 $('clearResults').onclick=()=>{state.answers={};save();feedbackForm();$('copied').textContent='Cleared.'}
}
async function offlineSettings(){
 const msg=$('offlineStatus'),saveButton=$('offlineSave'),removeButton=$('offlineRemove')
 const name='sc-offline-1'
 const root=new URL('./',location.href)
 const assets=['./','index.html','listen.html','collections.js','profiles.js','rules.js','sc-track.js','catalog.js','cloud-library.js','cloud.js','player.css','cloud.css','playlists.css','app.css','app.js','model.js','demo.json','app.webmanifest','icon-180.png','icon-192.png','icon-512.png','salami.json','night.mp3','coast.mp3','SignalRun.m4a','night.svg','coast.svg','signal.svg']
 const files=assets.map(f=>new URL(f,root).href)
 if(!('serviceWorker'in navigator)||!('caches'in window)){
 msg.textContent='This browser needs a connection. Try Safari in a regular tab.'
 saveButton.hidden=removeButton.hidden=true
 return
 }
 function show(ready){
 msg.textContent=ready?'Ready offline. Refresh this copy after an update. Your browser can reclaim storage.':'Save the app, three originals and guides here for offline listening. About 6 MB.'
 removeButton.hidden=!ready
 saveButton.textContent=ready?'Refresh offline copy':'Save for offline listening'
 saveButton.disabled=removeButton.disabled=false
 }
 removeButton.hidden=true
 saveButton.disabled=true
 try{
 const ready=(await caches.has(name))&&!!(await navigator.serviceWorker.getRegistration(root.href))
 show(ready)
 }catch{msg.textContent='Local storage unavailable. Try Safari outside Private Browsing.';return}
 saveButton.onclick=async()=>{
 saveButton.disabled=removeButton.disabled=true
 msg.textContent='Saving the player, music and guides…'
 try{
 const reg=await navigator.serviceWorker.register(new URL('offline.js',root).href,{scope:root.href})
 if(!reg.active)await Promise.race([navigator.serviceWorker.ready,new Promise((_,rej)=>setTimeout(()=>rej(Error('Installation timeout')),17000))])
 const cache=await caches.open(name)
 try{await cache.addAll(files.map(url=>new Request(url,{cache:'reload'})))}catch(e){if(!(await cache.keys()).length)await caches.delete(name);throw e}
 show(true)
 }catch{
 saveButton.disabled=removeButton.disabled=false
 msg.textContent='Couldn’t save a complete copy here. Stay online, check storage and try again.'
 }
 }
 removeButton.onclick=async()=>{
 try{
 const reg=await navigator.serviceWorker.getRegistration(root.href)
 if(reg?.active?.scriptURL===new URL('offline.js',root).href)await reg.unregister()
 await caches.delete(name)
 show(false);toast('Offline copy removed. Your own files and marks stay here.')
 }catch{msg.textContent='Couldn’t remove the offline copy. Try again.'}
 }
}
function settings(){
 $('preferences').innerHTML='<button id="feedbackForm" class="banner">'+svg('check')+'<span><b>Test results</b><small>Share your answers when you’re ready</small></span></button><h3 class="guideLabel">Listening</h3><button class="banner" id="remind">'+svg('mark')+'<span><b>Remind me to listen</b><small>One calendar alert at a time</small></span></button><label class="setting"><span>Media buttons<small>For this player only. Test while parked.</small></span><select id="wheel"><option value="off">Tracks</option><option value="on">Checkpoints</option></select></label><p class="note">Lock Screen, headphone and steering wheel controls depend on the browser and vehicle. They don’t override another player.</p><h3 class="guideLabel">Offline</h3><p id="offlineStatus" class="note" role="status"></p>'+button('offlineSave','Save for offline listening')+'<button id="offlineRemove" class="minor" hidden>Remove offline copy</button><h3 class="guideLabel">Pricing preview · no charges</h3><label class="setting"><span>Personal marks<small>Per audio track</small></span><select id="limit"><option value="1">1 free</option><option value="2">2 free</option><option value="0">Unlimited</option></select></label><label class="setting"><span>Offer to test</span><select id="offer"><option value="once">$6.99 once</option><option value="year">$9.99 yearly</option></select></label><p class="note">Suggested marks and external guides are free. Changing the limit keeps all existing marks available.</p>'+button('backup','Export checkpoints and guides')+button('restore','Restore checkpoints and guides')+'<input type="file" id="restoreFile" hidden accept=".json,application/json">'+button('friend','Invite a friend')+button('setupAgain','iPhone setup')
 $('backup').disabled=$('restore').disabled=!current
 offlineSettings()
 $('feedbackForm').onclick=feedbackForm
 $('wheel').value=state.wheel?'on':'off';$('wheel').onchange=e=>{state.wheel=e.target.value==='on';save();if(wants)media()}
 $('limit').value=String(state.limit);$('limit').onchange=e=>{state.limit=+e.target.value;delete state.condition;save()}
 $('offer').value=state.price||'once';$('offer').onchange=e=>{state.price=e.target.value;delete state.condition;save()}
 $('setupAgain').onclick=setup
 $('remind').onclick=()=>{
 const date=new Date();date.setDate(date.getDate()+1);date.setHours(18,0,0,0)
 const local=d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
 dialog('Listening reminder','<p>Choose a time. Add the downloaded event to Calendar and check that its alert is enabled. Calendar handles the reminder.</p><label>Local time<input type="datetime-local" id="when" value="'+local(date)+'" min="'+local(new Date())+'"></label><p role="alert" id="alert"></p>'+button('getEvent','Save calendar event','big')+'<p class="muted">No tracking or automatic messages. Delete the event in Calendar to cancel.</p>')
 $('getEvent').onclick=()=>{const date=new Date($('when').value);if(!(+date>Date.now())){$('alert').textContent='Pick a future time.';return}download('Listen.ics',calendar(date,location.origin+'/'),'text/calendar;charset=utf-8')}
 }
 $('backup').onclick=()=>{
 const pack={format:'marks2',tracks:tracks().filter(t=>!t.sheet&&marks(t).length).map(t=>({id:t.id,duration:t.duration,points:marks(t)})),
 guides:state.sheets.map(t=>({id:t.id,title:t.title,artist:t.artist,duration:t.duration,points:marks(t)}))}
 const json=JSON.stringify(pack)
 if(new Blob([json]).size>5000000){toast('This library is too large for a single 5 MB backup.');return}
 download('Checkpoints.json',json,'application/json')
 }
 $('restore').onclick=()=>$('restoreFile').click()
 $('restoreFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 try{
 if(file.size>5000000)throw Error()
 const pack=readPack(JSON.parse(await file.text()))
 const valid=pack.tracks.filter(t=>find(t.id)&&!find(t.id).sheet&&canApply(find(t.id),t))
 const sheets=pack.guides.filter(t=>!find(t.id)||sameSheet(find(t.id),t))
 if(!valid.length&&!sheets.length){toast('No matching recordings. Import the original audio first.');return}
 const skipped=pack.tracks.length+pack.guides.length-valid.length-sheets.length
 dialog('Restore checkpoints?','<p>Merge times into '+valid.length+' recordings and '+sheets.length+' guides on this device. Your existing times take priority.</p>'+(skipped?'<p>'+skipped+' unmatched recordings or versions will be skipped. Import the original files first.</p>':'')+'<p class="muted">'+sheets.slice(0,6).map(t=>escape(t.title)).join(' · ')+'</p>'+button('merge','Merge checkpoints','big'))
 $('merge').onclick=()=>{
 const merged={...state.points},saved=state.sheets.slice()
 for(const t of [...valid,...sheets]){
 const match=find(t.id)
 if(!match&&t.sheet)saved.push({...t,cues:[]})
 const available=match?marks(match).slice():[]
 const incoming=t.sheet?t.cues:t.points
 for(const p of incoming)if(p.time<(match||t).duration&&!available.some(x=>Math.abs(x.time-p.time)<.05))available.push(p)
 merged[t.id]=available.sort((a,b)=>a.time-b.time)
 }
 const previous=state
 state={...state,sheets:saved,points:merged}
 close()
 if(!save()){state=previous;return}
 renderMarks();$('search').value='';filter='all';scrollMemory.library=0;go('library')
 toast('Restored '+(valid.length+sheets.length)+' recordings and guides.')
 }
 }catch{toast('Use a valid Checkpoints export under 5 MB.')}finally{e.target.value=''}
 }
 $('friend').onclick=async()=>{const url=new URL('./',location.href).href;if(navigator.share)try{await navigator.share({title:'Try Song Checkpoints',url});return}catch(e){if(e.name==='AbortError')return}
 dialog('Invite a friend','<p>Only the app link is included.</p><input id="link" readonly value="'+escape(url)+'">');$('link').select()}
}
function download(name,text,type){const href=URL.createObjectURL(new Blob([text],{type})),el=document.createElement('a');el.href=href;el.download=name;document.body.append(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(href),90000)}
async function init(){
 const response=await fetch('demo.json')
 demos=(await response.json()).map((t,i)=>({...t,id:['night','coast','signal'][i],artist:'Checkpoints Originals'}))
 select(find(state.last)||demos[0],false,null,true)
 $('player').inert=false
 document.querySelector('nav').inert=false
 $('mini').inert=false
 $('home').disabled=false
 if($('tryNow'))$('tryNow').disabled=false
 if($('tryGuide'))$('tryGuide').disabled=false
 if($('backup'))$('backup').disabled=$('restore').disabled=false
 invitation()
}
init().catch(()=>{info('The player didn’t load. Check your connection and reload.');$('play').disabled=true})
