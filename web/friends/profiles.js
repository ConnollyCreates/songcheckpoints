// The browser reads public metadata through SoundCloud oEmbed. The official
// widget owns playback. This code never requests audio files or account secrets.
(()=>{
'use strict'
const {entry,copiedPlaylists,profile,describe,collect,safeLoad,itemsFor,curated,route,sc,clean,sameAudio}=MusicCollections
const $=id=>document.getElementById(id)
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const cleanName=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const countText=(n,unit)=>n+' '+unit+(n===1?'':'s')
const matches=(a,q)=>cleanName(a).includes(cleanName(q))
const icon=id=>{
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS(s.namespaceURI,'use')
 s.setAttribute('aria-hidden','true');u.setAttribute('href','#i-'+id);s.append(u);return s
}
const key='checkpoints/playlist-links/v1'
const host=window.webkit?.messageHandlers?.checkpointHost
const shareRoot=host?'https://song-checkpoints-listen.vastcarol128.chatgpt.site/':location.origin+location.pathname
function art(p){
 const square=make('span','art')
 square.setAttribute('aria-hidden','true')
 square.dataset.color=String(Number(p.id.slice(-3))%5)
 const glyph=icon(p.kind==='users'?'wave':'meter')
 square.append(glyph)
 if(p.art){
  const im=make('img')
  im.alt='';im.referrerPolicy='no-referrer';im.loading='lazy';im.onerror=()=>im.remove();im.src=p.art;square.append(im)
 }
 return square
}
function caption(title,subtitle){
 const label=make('span','rowText')
 label.append(make('b','',title),make('small','',subtitle))
 return label
}
async function metadata(url,signal){
 const local=new AbortController()
 const stop=()=>local.abort()
 signal.addEventListener('abort',stop,{once:true})
 const timeout=setTimeout(stop,10500)
 try{
  const response=await fetch('https://soundcloud.com/oembed?format=json&url='+encodeURIComponent(url),{credentials:'omit',referrerPolicy:'no-referrer',signal:local.signal})
  if(!response.ok)throw Error('link')
  const data=await response.json()
  const row=describe(url,data)
  if(!row)throw Error('unsupported')
  return {row,bio:typeof data.description==='string'?data.description.slice(0,14000):''}
 }finally{clearTimeout(timeout);signal.removeEventListener('abort',stop)}
}
async function resolveMany(links,signal,progress){
 const result=new Array(links.length)
 let next=0,completed=0
 async function worker(){
  while(next<links.length&&!signal.aborted){
   const i=next++
   try{const r=await metadata(links[i],signal);result[i]=r.row}catch{}
   if(!signal.aborted)progress?.(++completed,links.length)
  }
 }
 await Promise.all(Array.from({length:Math.min(4,links.length)},worker))
 return {rows:result.filter(Boolean),skipped:links.length-result.filter(Boolean).length}
}
function mount({open,stop,active,choose,command,library,records,warning}){
 let saved=[],options=[],picked=new Set(),request,noticeTimer,queueLimit=60,mode='tracks',adding=false
 try{
  const raw=host?window.checkpointPlaylists:localStorage.getItem(key)
  if(raw==null){
   // Migrate the previous twelve recent sets once. An intentionally emptied
   // library must stay empty when the native view reopens.
   const before=JSON.parse((host?window.checkpointCollection:localStorage.getItem('checkpoints/sc/collection/v1'))||'{}')
   const sets=Array.isArray(before?.sets)?before.sets:[]
   const rows=sets.map(p=>({...p,kind:'playlists',key:'playlists:'+p?.id,owner:p?.link?.split?.('/')[3]}))
   save(safeLoad(JSON.stringify(rows)))
  }else saved=safeLoad(raw)
 }catch{warning()}
 const find=k=>saved.find(p=>p.key===k)
 function save(next){
  try{
   const data=JSON.stringify(next)
   if(host){
    if(new TextEncoder().encode(data).length>1500000)throw Error('full')
    host.postMessage({kind:'playlists',data})
   }else localStorage.setItem(key,data)
   saved=next;return true
  }
  catch{warning();return false}
 }
 function notice(text,undo){
  clearTimeout(noticeTimer)
  const box=$('flash')
  box.firstElementChild.textContent=text
  $('undo').hidden=!undo
  $('undo').onclick=()=>{box.hidden=true;undo?.()}
  box.hidden=false;noticeTimer=setTimeout(()=>box.hidden=true,undo?5700:2900)
 }
 function report(message,link){
  $('error').hidden=false;$('error').textContent=message
  $('expand').hidden=!link
  if(link)$('expand').href=link
  $('connect').hidden=false
 }
 const clearError=()=>{$('error').hidden=$('expand').hidden=true}
 function setBusy(value,text){
  const on=!!value
  $('opening').hidden=$('abort').hidden=!on
  $('opening').textContent=text||'Opening SoundCloud…'
  for(const id of ['paste-open','open','link','exampleProfile','addMore'])$(id).disabled=on
  $('homeLists').inert=on;$('chooser').inert=on
  $('form').classList.toggle('isLoading',on)
 }
 function resetSearch(){
  request?.abort();request=null;setBusy(false)
  picked.clear();options=[]
  $('chooser').hidden=true;$('homeLists').hidden=false
  $('choices').replaceChildren();$('profileHelp').textContent=''
  $('pickQuery').value=''
 }
 function renderHome(){
  const has=saved.length>0
  $('addMore').hidden=!has
  $('yourSets').hidden=!has
  $('connect').hidden=has&&!adding
  $('localQuery').hidden=saved.length<6
  $('starter').hidden=has
  $('setCount').textContent=countText(saved.length,saved.every(p=>p.kind==='playlists')?'playlist':'item')
  $('sendLists').hidden=!saved.some(p=>p.kind==='playlists')
  const q=$('localQuery').hidden?'':$('localQuery').value
  const area=$('imports')
  area.replaceChildren()
  for(const p of saved.filter(x=>matches(x.title+' '+x.author+' '+x.owner,q))){
   const row=make('div','savedSet')
   const load=make('button','openSet')
   load.dataset.key=p.key
   const name=p.kind==='users'?p.author+' · Uploads':p.title
   const subtitle=p.subtitle?'Resume · '+p.subtitle:(p.kind==='users'?'SoundCloud · Public uploads':p.author||'SoundCloud')
   load.append(art(p),caption(name,(p.count?countText(p.count,'track')+' · ':'')+subtitle))
   const arrow=icon('forward');arrow.classList.add('arrow');load.append(arrow)
   load.onclick=()=>launch(p)
   const remove=make('button','removeList');remove.setAttribute('aria-label','Remove '+name+' from playlists');remove.append(icon('x'))
   remove.onclick=()=>{
    const i=saved.findIndex(r=>r.key===p.key)
    if(!save(saved.filter(r=>r.key!==p.key)))return
    renderHome()
    notice('Removed here. Checkpoints kept.',()=>{
     if(find(p.key))return
     const next=saved.slice();next.splice(i,0,p);save(next);renderHome()
    })
   }
   row.append(load,remove);area.append(row)
  }
  if(!area.childElementCount&&has)area.append(make('p','muted','No matching playlists.'))
 }
 function revealInput(){
  adding=true;$('connect').hidden=false;$('link').value='';clearError();field()
  $('link').focus()
 }
 function launch(p){
  resetSearch();clearError();adding=false
  $('link').value=p.link;field()
  const current=find(p.key)||p
  open(p.link,{row:current,resume:current.recording?current:undefined})
 }
 function remember(s){
  if(s.blocked&&s.row&&!find(s.row.key))save([s.row,...saved])
  if(!s.track||!s.source)return
  const old=s.row||find(s.source.kind+':'+s.source.id)
  let p=old
  if(!p&&s.source.kind==='playlists'){
    p={...s.source,key:'playlists:'+s.source.id,title:s.listName||'SoundCloud playlist',author:s.track.artist,owner:s.link.split('/')[3]||'',link:s.link,art:''}
  }
  if(!p)return
  const next={...p}
  if(s.isSet)Object.assign(next,{index:s.index,recording:s.track.id,count:s.list.length,subtitle:s.track.title})
  if(p.kind==='tracks')next.title=s.track.title
  s.row=next
  save([next,...saved.filter(v=>v.key!==next.key)])
 }
 function inPicker(){return options.filter(o=>matches(o.title+' '+o.author,$('pickQuery').value))}
 // Select all applies to playlists. Public uploads are an optional feed.
 const selectable=()=>inPicker().filter(o=>!find(o.key)&&o.kind!=='users')
 function action(){
  const visible=selectable()
  $('allOptions').hidden=!visible.length
  $('allOptions').textContent=visible.length&&visible.every(o=>picked.has(o.key))?'Clear visible':$('pickQuery').value?'Select matches':'Select all'
  $('commitPicker').disabled=picked.size===0
  const units=options.filter(o=>picked.has(o.key))
  const what=units.every(o=>o.kind==='playlists')?'playlist':units.every(o=>o.kind==='tracks')?'track':'item'
  $('commitPicker').textContent=picked.size?'Import '+countText(picked.size,what):'Select to import'
  $('commitBox').hidden=options.every(o=>find(o.key))
 }
 function renderChoices(){
  const area=$('choices');area.replaceChildren()
  for(const p of inPicker()){
   const savedRow=find(p.key)
   const row=make('button','choice')
   row.dataset.key=p.key
   const desc=p.kind==='users'?'Optional · Recent uploads':p.kind==='tracks'?'Single track':p.author||'SoundCloud'
   const label=caption(p.title,desc)
   row.append(art(p),label)
   const control=make('span',savedRow?'inList':'choiceMark',savedRow?'Open':'')
   row.append(control)
   const paint=()=>{
    row.setAttribute('aria-pressed',String(picked.has(p.key)))
    control.textContent=picked.has(p.key)?'✓':''
   }
   if(savedRow)row.onclick=()=>launch(savedRow)
   else{
    paint()
    row.onclick=()=>{
     if(picked.has(p.key))picked.delete(p.key);else picked.add(p.key)
     paint();action()
    }
   }
   area.append(row)
  }
  if(!area.childElementCount)area.append(make('p','muted','No matching playlists.'))
  action()
 }
 function showChoices(rows,title,subtitle,note='',profileRow=null){
  options=collect([],rows,new Set(rows.map(x=>x.key)))
  picked.clear();$('pickQuery').value='';$('pickQuery').hidden=options.length<7
  $('profileTitle').textContent=title;$('profileBy').textContent=subtitle
  $('avatar').replaceChildren(art(profileRow||rows[0]))
  $('profileHelp').textContent=note;$('profileHelp').hidden=!note
  $('extraLinks').hidden=!profileRow
  if(profileRow)$('viewSets').href=profileRow.link+'/sets'
  $('whatChoices').textContent=options.some(p=>p.kind==='playlists')?'Choose playlists':'Available to import'
  $('homeLists').hidden=true;$('chooser').hidden=false;$('connect').hidden=true
  renderChoices();window.scrollTo(0,0)
 }
 async function profileOptions(data,req){
  const {row:p,bio}=data,owner=p.owner
  const known=itemsFor(saved,owner),published=[]
  for(const link of bio.match(/https?:\/\/[^\s<>"“”]+/gi)||[]){
   const url=CheckpointCloud.sourceLink(link)
   if(url&&url.startsWith(sc+owner+'/sets/'))published.push(url)
  }
  const samples=curated(owner)
  const urls=[...new Set([...published.slice(0,40),...samples])].filter(u=>!known.some(x=>x.link===u))
  const incoming=await resolveMany(urls,req.signal)
  if(req!==request)return
  const rows=collect(known,incoming.rows.filter(row=>row.kind==='playlists'&&row.owner===owner),new Set(incoming.rows.map(o=>o.key)))
  const note=rows.length?
   (samples.length?'These are example playlists and saved links. ':'Showing saved playlists and links in this profile’s bio. ')+'Paste links to add other playlists.':
   'No playlist links found in the bio or your library. Open this profile’s playlists, then paste the links you want.'
  showChoices([...rows,p],p.author||'@'+owner,'@'+owner+' · SoundCloud',note,p)
 }
 async function submit(raw){
  if(request||active())return
  clearError()
  if(/^SC-CUES:/.test(raw)||raw.includes('#cloud=')){
   library.receive(raw.replace('#cloud=','#cues='));return
  }
  if(raw.includes('#sets=')){
   try{raw=unpack(raw.slice(raw.indexOf('#sets=')+6)).join('\n')}
   catch{report('This shared playlist link is incomplete. Ask for a new one.');return}
  }
  const parsed=entry(raw)
  if(!parsed){
   if(/(?:open\.spotify\.com|spotify:)/i.test(raw))report('Spotify profile access isn’t connected. Use a public SoundCloud playlist link here.')
   else if(/music\.apple\.com/i.test(raw))report('For Apple Music, use Library → Apple Music in the iPhone build and select playlists from your account.')
   else report('Enter a SoundCloud @username or public link. Private links and mixed services can’t be imported.')
   $('link').focus();return
  }
  const append=!$('chooser').hidden&&!parsed.handle
  if(!append)resetSearch()
  const req=request=new AbortController()
  const one=parsed.handle||parsed.links.length===1&&parsed.links[0]
  setBusy(true,parsed.handle?'Finding profile…':one?'Checking link…':'Checking links…')
  try{
   if(one&&!append){
    const data=await metadata(one,req.signal)
    if(req!==request)return
    if(data.row.kind==='users'){await profileOptions(data,req);return}
    request=null;setBusy(false);launch(data.row);return
   }
   const result=await resolveMany(parsed.links,req.signal,(i,n)=>{$('opening').textContent='Checked '+i+' of '+n+' links…'})
   if(req!==request)return
   if(!result.rows.length)throw Error('No public links')
   const available=[...new Map(result.rows.map(r=>[r.key,r])).values()]
   const note=result.skipped?countText(result.skipped,'link')+' could not be opened.':''
   if(append){
    const valid=available.filter(p=>p.kind!=='users')
    if(!valid.length)throw Error('No available links')
    options=collect(options,valid,new Set(valid.map(p=>p.key)))
    for(const p of valid)if(!find(p.key))picked.add(p.key)
    $('whatChoices').textContent='Choose playlists'
    $('pickQuery').value='';$('pickQuery').hidden=options.length<7
    $('link').value='';$('connect').hidden=true
    if(note){$('profileHelp').textContent=note;$('profileHelp').hidden=false}
    renderChoices();window.scrollTo(0,0)
   }else showChoices(available,'Your links',countText(available.length,'result')+' · SoundCloud',note)
  }catch{
   if(req!==request)return
   const short=one&&!one.startsWith(sc)
   if(!append&&one&&!parsed.handle&&!short&&!one.includes('/sets/')&&CheckpointCloud.trackLink(one)){
    request=null;setBusy(false);open(one);return
   }
   if(!append&&one&&!parsed.handle&&!short&&one.includes('/sets/')){
    request=null;setBusy(false);open(one);return
   }
   const message=short?'SoundCloud couldn’t expand the short link. Open it and paste the full address.':
    parsed.handle?'Profile unavailable. Check the exact @username or paste a public playlist link.':
    'No public playlists could be opened. Check your connection and the full links.'
   report(message,short?one:'')
  }finally{if(request===req){request=null;setBusy(false)}}
 }
 function field(){
  const input=$('link'),value=input.value.trim(),parsed=entry(value)
  const label=!value||parsed?.handle?'Find playlists':!$('chooser').hidden?'Add links':parsed?.links?.length===1?'Open & save':'Review links'
  $('open').replaceChildren(document.createTextNode(label),icon('forward'))
  $('open').setAttribute('aria-label',label)
  input.style.height='auto';input.style.height=Math.min(input.scrollHeight+2,115)+'px'
 }
 $('form').onsubmit=e=>{e.preventDefault();submit($('link').value)}
 $('link').oninput=()=>{clearError();field()}
 $('link').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit(e.target.value)}}
 $('link').onpaste=e=>{
  const value=e.clipboardData?.getData('text/plain')||''
  const input=e.target
  if(input.value&&input.selectionEnd-input.selectionStart!==input.value.length)return
  const links=copiedPlaylists(e.clipboardData?.getData('text/html'))
  if(links.length>1||links.length===1&&!/https?:\/\//i.test(value)){
   e.preventDefault();input.value=links.join('\n');field()
   if(links.length>1){input.blur();submit(input.value)}
   return
  }
  const parsed=entry(value)
  if(!parsed)return
  // Pasting in the field is an explicit gesture. Keep multiple links editable.
  if(parsed.links?.length===1&&!value.includes('\n')){
    e.preventDefault();input.value=value;field();input.blur();submit(value)
  }
 }
 $('paste-open').onclick=async()=>{
  try{
   let raw=''
   if(navigator.clipboard?.read){
    const items=await navigator.clipboard.read()
    const selected=new Set(),plain=[]
    for(const item of items){
     if(item.types.includes('text/html')){
      const html=await (await item.getType('text/html')).text()
      for(const set of copiedPlaylists(html))selected.add(set)
     }
     if(item.types.includes('text/plain'))plain.push(await (await item.getType('text/plain')).text())
    }
    raw=(selected.size>1||selected.size&&!plain.some(v=>/https?:\/\//i.test(v)))?[...selected].join('\n'):plain.join('\n')
   }else raw=await navigator.clipboard.readText()
   if(!raw||active())throw Error()
   $('link').value=raw;field();submit(raw)
  }catch{$('link').focus();$('link').select();notice('Touch and hold the field, then choose Paste.')}
 }
 $('addMore').onclick=()=>{resetSearch();revealInput()}
 $('exampleProfile').onclick=()=>submit('@nasa')
 $('abort').onclick=()=>{
  if(!$('chooser').hidden&&request){request.abort();request=null;setBusy(false);return}
  resetSearch();stop();adding=true;renderHome();field()
 }
 $('addLink').onclick=()=>{revealInput();window.scrollTo(0,0)}
 $('localQuery').oninput=renderHome
 $('pickQuery').oninput=renderChoices
 $('closePicker').onclick=()=>{resetSearch();clearError();adding=false;renderHome();$('link').value='';field()}
 $('allOptions').onclick=()=>{
  const visible=selectable()
  const clear=visible.every(p=>picked.has(p.key))
  for(const p of visible)if(clear)picked.delete(p.key);else picked.add(p.key)
  renderChoices()
 }
 $('commitPicker').onclick=()=>{
  if(!picked.size)return
  const next=collect(saved,options,picked)
  const amount=next.length-saved.length
  if(!save(next))return
  resetSearch();adding=false;$('localQuery').value='';$('link').value='';renderHome();field()
  window.scrollTo(0,0)
  notice(amount+' imported · Saved on this device')
 }
 $('menuDone').onclick=()=>$('menu').close()
 $('utilities').onclick=()=>$('menu').showModal()
 $('shareDone').onclick=()=>$('batchShare').close()
 function pack(urls){
  const body=btoa(JSON.stringify(urls)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  if(body.length>16000)throw Error('large')
  return body
 }
 function unpack(code){
  if(code.length>16000||!/^[A-Za-z0-9_-]+$/.test(code))throw Error('invalid')
  const urls=JSON.parse(atob(code.replaceAll('-','+').replaceAll('_','/')))
  if(!Array.isArray(urls)||!urls.length||urls.length>200||urls.some(u=>!u||typeof u!=='string'||CheckpointCloud.sourceLink(u)!==u))throw Error('invalid')
  return urls
 }
 $('sendLists').onclick=()=>{
  const area=$('batchOptions');area.replaceChildren();$('outCode').hidden=true;$('sentInfo').textContent=''
  const update=()=>{
   $('sentInfo').textContent='';$('outCode').hidden=true
   const n=area.querySelectorAll('input:checked').length
   $('sendSelected').disabled=!n
   $('sendSelected').textContent=n?'Share '+countText(n,'playlist'):'Choose playlists'
  }
  for(const p of saved.filter(o=>o.kind==='playlists')){
   const label=make('label','checkRow'),input=make('input')
   input.type='checkbox';input.value=p.link;input.onchange=update
   label.append(input,caption(p.title,p.author));area.append(label)
  }
  update();$('batchShare').showModal()
 }
 $('sendSelected').onclick=async()=>{
  const links=[...$('batchOptions').querySelectorAll('input:checked')].map(i=>i.value)
  if(!links.length)return
  let url
  try{url=shareRoot+'#sets='+pack(links)}
  catch{$('sentInfo').textContent='Choose fewer playlists to fit one link.';return}
  if(navigator.share)try{await navigator.share({title:'Choose playlists',url});return}catch(e){if(e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(url);$('sentInfo').textContent='Link copied.'}
  catch{$('outCode').value=url;$('outCode').hidden=false;$('outCode').select();$('sentInfo').textContent='Copy the selected link to share it.'}
 }
 function handleHash(){
  const h=location.hash
  const legacy=route(h)
  if(legacy){location.replace(legacy);return}
  if(!h||active())return
  history.replaceState({},'',location.pathname+location.search)
  if(h.startsWith('#cloud=')){library.receive(h.replace('#cloud=','#cues='));return}
  if(h.startsWith('#sets=')){
   try{
    const urls=unpack(h.slice(6))
    // No third-party request until an explicit action by the recipient.
    adding=true;renderHome();$('link').value=urls.join('\n');field()
    $('oneLine').textContent='Shared with you · '+countText(urls.length,'public link')+'. Confirm to load details from SoundCloud.'
    $('open').replaceChildren(document.createTextNode('Review links'),icon('forward'))
    $('open').setAttribute('aria-label','Review links')
   }catch{report('This shared link is incomplete. Ask for a new one.')}
  }
  if(h==='#sample')$('exampleProfile').focus()
 }
 function listTracks(s){
  const area=$('queueBody')
  area.replaceChildren()
  if(!s.isSet)return
  const rows=s.list.map((item,i)=>{
   const id=String(item?.id||''),old=records[id]
   const title=clean(item?.title||old?.title||'Track '+(i+1))
   const artist=clean(item?.user?.username||'')
   let amount=0
   const unavailable=item?.policy==='BLOCK'||item?.streamable===false||item?.sharing==='private'||(s.blocked&&i===s.index)
   if(i===s.index)amount=s.points.length
   else if(!unavailable&&item?.duration>0){
    const key={id,duration:item.duration/1000}
    const target={durationMs:Math.round(item.duration),version:item.last_modified,preview:item.policy==='SNIP'}
    const own=sameAudio(old,target)?old.points:undefined
    amount=library.lookup(key,item,target.preview,own).match.points.length
   }
   return {i,title:item?.sharing==='private'?'Private track':title,artist,amount,unavailable}
  }).filter(t=>(!s.markedOnly||t.amount>0)&&matches(t.title+' '+t.artist,$('queueQuery').value))
  $('withMarks').setAttribute('aria-pressed',String(!!s.markedOnly))
  for(const {i,title,artist,amount,unavailable} of rows.slice(0,queueLimit)){
   const row=make('button','queueRow')
   row.dataset.index=String(i)
   row.setAttribute('aria-current',i===s.index?'true':'false')
   row.append(make('span','number',String(i+1)),caption(title,unavailable?'Unavailable in this player':artist||'SoundCloud'))
   if(unavailable){
    row.disabled=true
    area.append(row)
    continue
   }
   if(amount){
    const total=make('span','rowCount',String(amount))
    total.setAttribute('aria-label',countText(amount,'checkpoint'));total.prepend(icon('flag'))
    row.append(total)
   }
   row.append(icon('play'))
   row.onclick=()=>{
    if(active()!==s||(!s.track&&!s.blocked))return
    switchMode('marks')
    if(i===s.index)command('play')
    else choose(i)
    window.scrollTo({top:0})
   }
   area.append(row)
  }
  if(!rows.length)area.append(make('p','muted',s.markedOnly&&!$('queueQuery').value?'No marked tracks yet. Tap Marked tracks again to see all.':'No matching tracks.'))
  $('moreRows').hidden=queueLimit>=rows.length
 }
 function switchMode(next){
  mode=next
  $('queueMode').setAttribute('aria-pressed',String(mode==='tracks'))
  $('marksMode').setAttribute('aria-pressed',String(mode==='marks'))
  $('songList').hidden=mode!=='tracks'
  $('activeMarks').hidden=mode==='tracks'
  if(mode==='tracks'&&(active()?.track||active()?.blocked))listTracks(active())
 }
 function display(s){
  $('listTitle').textContent=s.isSet?s.listName||'Playlist':'SoundCloud'
  $('switcher').hidden=!s.isSet
  $('queueMode').textContent='Tracks · '+(s.list?.length||1)
  $('marksMode').textContent='Checkpoints · '+s.points.length
  $('queueQuery').hidden=$('trackFilters').hidden=!s.isSet||s.list.length<6
  if(!s.isSet||!s.uiReady){
    s.uiReady=true;queueLimit=60;$('queueQuery').value=''
    switchMode(s.isSet?'tracks':'marks')
  }else if(s.blocked)switchMode('tracks')
  else if(mode==='tracks')listTracks(s)
 }
 $('queueMode').onclick=()=>switchMode('tracks')
 $('marksMode').onclick=()=>switchMode('marks')
 const currentList=()=>active()?.isSet&&(active().track||active().blocked)?active():null
 $('withMarks').onclick=()=>{
  const s=currentList()
  if(!s)return
  s.markedOnly=!s.markedOnly
  queueLimit=60;listTracks(s)
 }
 $('currentTrack').onclick=()=>{
  const s=currentList()
  if(!s)return
  s.markedOnly=false;$('queueQuery').value='';queueLimit=Math.max(60,s.index+16)
  listTracks(s)
  $('queueBody').querySelector('[aria-current="true"]')?.scrollIntoView({block:'center',behavior:'instant'})
 }
 $('queueQuery').oninput=()=>{queueLimit=60;if(currentList())listTracks(currentList())}
 $('moreRows').onclick=()=>{queueLimit+=60;if(currentList())listTracks(currentList())}
 function home(){
  resetSearch()
  $('link').value='';$('localQuery').value='';$('queueBody').replaceChildren()
  adding=false;renderHome();field();window.scrollTo(0,0)
 }
 $('change').onclick=()=>{stop();home()}
 if(host){
  for(const a of document.querySelectorAll('a[href^="listen.html"]'))a.hidden=true
  $('back').setAttribute('aria-label','Back to Library')
  $('back').replaceChildren(icon('arrow'),document.createTextNode('Library'))
  $('musicInfo').hidden=true
  $('localNote').textContent='Your playlists and checkpoints stay on this iPhone.'
 }else $('back').onclick=e=>{e.preventDefault();stop();home()}
 window.addEventListener('hashchange',handleHash)
 window.addEventListener('pageshow',e=>{if(e.persisted){home();handleHash()}})
 renderHome();field();handleHash()
 if(window.checkpointIncoming){
  const raw=window.checkpointIncoming
  delete window.checkpointIncoming
  if(typeof raw==='string')submit(raw)
 }
 return {home,remember,display,mode:switchMode,report,field}
}
globalThis.ProfileUI=Object.freeze({mount})
})()
