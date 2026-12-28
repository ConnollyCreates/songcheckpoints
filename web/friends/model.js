export function estimatedTime(timer,now,duration){
 const elapsed=timer.anchor===null?0:Math.max(0,now-timer.anchor)/1000
 return Math.min(duration,timer.time+elapsed)
}
export function seekURL(seconds){
 if(!Number.isFinite(seconds)||seconds<0||seconds>=86400)throw Error('Invalid seek time.')
 return 'shortcuts://run-shortcut?name=CheckpointSeek&input=text&text='+Math.min(86399,Math.round(seconds))
}
export function durationText(t,precise=false){
 const d=Math.round(Math.max(0,Number(t)||0)*10)
 return Math.floor(d/600)+':'+String(Math.floor(d/10)%60).padStart(2,'0')+(precise?'.'+d%10:'')
}
export function parseClock(text){
 const s=String(text).trim()
 if(!/^(?:\d+:){0,2}\d+(?:[.,]\d{1,3})?$/.test(s))return null
 const parts=s.replace(',','.').split(':').map(Number)
 if(parts.slice(1).some(x=>x>=60))return null
 const sum=parts.reduce((a,x)=>60*a+x,0)
 return sum<86400?sum:null
}
export function pick(time,points,dir,duration){
 if(dir===1)return points.find(p=>p.time>time+.25&&p.time<duration)?.time??null
 return points.findLast(p=>p.time<=time-2)?.time??0
}
export function byTime(points,t){return points.findLast(p=>p.time<=t+.03)}
export function place(points,when,duration,limit=0,label='',offset=.3){
 if(!Number.isFinite(when)||when<0||when>duration||!(duration>.5))return {status:'invalid',points}
 const time=Math.round(100*Math.max(0,Math.min(duration-.5,when-offset)))/100
 const dup=points.find(p=>Math.abs(time-p.time)<.25)
 if(dup)return {status:'duplicate',point:dup,points}
 const count=points.filter(p=>p.personal).length
 if(limit>0&&count>=limit)return {status:'limit',points}
 const point={time,label:label.trim().slice(0,60)||('Moment '+(count+1)),personal:true}
 return {status:'saved',point,points:[...points,point].sort((a,b)=>a.time-b.time)}
}
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
export function visible(tracks,{query='',sort='recent',filter='',pinned=[],points={},recent=[]}={}){
 const q=fold(query.trim()),star=new Set(pinned),rank=new Map(recent.map((id,i)=>[id,i]))
 return tracks.filter(t=>(!q||fold([t.title,t.artist].join(' ')).includes(q))&&
  (filter==='pinned'?star.has(t.id):filter==='marked'?points[t.id]?.length:filter==='files'?t.local:filter==='sheets'?t.sheet:true))
 .sort((a,b)=>Number(star.has(b.id))-Number(star.has(a.id))||(sort==='name'?collator.compare(a.title,b.title):sort==='artist'?collator.compare(a.artist,b.artist)||collator.compare(a.title,b.title):(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)))
}
function clean({id,duration,points}){
 if(typeof id!=='string'||!/^(?:night|coast|signal|file:[a-f0-9]{64})$/.test(id)||!Number.isFinite(duration)||duration<1||duration>86400||!Array.isArray(points)||!points.length||points.length>60)throw Error('Cannot share this sheet. Choose 1 to 60 marks on a playable recording.')
 let last=-1
 return {id,duration,points:points.map(({time,label})=>{
 if(!Number.isFinite(time)||time<0||time>=duration||time-last<.049||typeof label!=='string'||label.length>70)throw Error('Invalid checkpoint.')
 last=time;return {time,label}
 })}
}
export function canApply(t,offer){return t.id===offer.id&&Math.abs(t.duration-offer.duration)<.36}
export function shareCode(track,points){
 return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(clean({...track,points}))))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export function readInvite(code){
 if(code.length>28000||!/^[\w-]+$/.test(code))throw Error('Invalid invitation.')
 return clean(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)))))
}
// Suggestions only. The chosen sheet is bound to the exact file hash after review.
export function swipeDirection(dx,dy,elapsed){
 return elapsed>700||elapsed<0||Math.abs(dx)<60||Math.abs(dy)>Math.abs(dx)*.45?0:dx<0?1:-1
}
export function letterIndex(list,sort,pinned=[]){
 if(!['name','artist'].includes(sort))return []
 const pin=new Set(pinned),index=new Map()
 list.forEach((t,i)=>{
 if(pin.has(t.id))return
 const letter=fold(sort==='artist'?t.artist:t.title).trim().slice(0,1).toUpperCase()
 const key=/^[A-Z]$/.test(letter)?letter:'#'
 if(!index.has(key))index.set(key,i)
 })
 return Array.from(index.entries())
}
export function suggestFiles(files,guides,known={}){
 const normal=v=>fold(v).replace(/[\s_.–—-]+/gu,' ').trim()
 const index=new Map()
 for(const g of guides){
 const title=normal(g.title),artist=normal(g.artist)
 for(const name of new Set([title,artist+' '+title,title+' '+artist])){
 if(!index.has(name))index.set(name,[])
 index.get(name).push(g)
 }
 }
 const result=[]
 for(const file of files){
 const key=normal(file.title)
 const suggestions=index.get(key)||index.get(key.replace(/^\d{1,3} /,''))||[]
 const possible=suggestions.filter(g=>Math.abs(g.duration-file.duration)<2)
 if(possible.length!==1)continue
 const guide=possible[0],pts=known[file.id]||[]
 if(guide.points.some(g=>g.time<file.duration-.1&&!pts.some(p=>Math.abs(p.time-g.time)<.25)))result.push({file,guide})
 }
 return result
}
const seekResponses={both:'Reached 0:45 twice',one:'Only one direction',ignore:'Ignored the jump',track:'Changed track',blocked:'No full track available'}
export const trialFields={
 install:['iPhone shortcuts',{ok:'Both installed',single:'Only Jump45',error:'Could not install'}],
 music:['Apple Music',seekResponses],
 spotify:['Spotify',seekResponses],
 cloud:['SoundCloud',seekResponses],
 custom:['Saved-time jump',{ok:'Reached the chosen time',manual:'Used manual seek',no:'Did not work'}],
 steering:['Parked media buttons',{mark:'Jumped to a mark',track:'Changed track',no:'No action'}],
 ease:['Saving a checkpoint',{easy:'Easy first try',help:'Needed help',no:'Could not save'}],
 return:['Would you reopen it?',{yes:'Yes',maybe:'Maybe',no:'No'}],
 value:['Would you buy the offer?',{yes:'Yes',maybe:'Maybe',no:'No',none:'Saw no offer'}]
}
export function trialOptions(hash){
 const matched=/^#try=([012])-(year|once)$/.exec(hash)
 return matched?{limit:Number(matched[1]),price:matched[2]}:null
}
export function trialReport(state){
 const choice=trialOptions('#try='+state.limit+'-'+state.price)
 const lines=['Song Checkpoints · iPhone test']
 if(choice)lines.push(choice.limit===0?'Free unlimited test':choice.limit+' free per recording · '+(choice.price==='year'?'$9.99 / year':'$6.99 once'))
 for(const [key,[label,answers]] of Object.entries(trialFields)){
 const value=state.answers?.[key]
 if(Object.hasOwn(answers,value))lines.push(label+' — '+answers[value])
 }
 return lines.join('\n')
}
function boundedPoints(points,duration,shared,max=5000){
 if(!Array.isArray(points)||points.length>max)throw Error('Too many checkpoints.')
 let last=-1
 return points.map(p=>{
 if(!p||typeof p.label!=='string'||p.label.length>70||!Number.isFinite(p.time)||p.time<0||p.time>=duration||p.time-last<.048)throw Error('Invalid checkpoint in guide.')
 last=p.time
 return shared?{time:p.time,label:p.label,shared:true}:{time:p.time,label:p.label,shared:!!p.shared,personal:!!p.personal}
 })
}
function sheetDetails({id,title,artist,duration,points},shared){
 if(typeof id!=='string'||!/^(?:salami:\d{1,7}:\d{1,3}|manual:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(id)||typeof title!=='string'||!title.trim()||title.length>180||typeof artist!=='string'||artist.length>180||!Number.isFinite(duration)||duration<1||duration>86400)throw Error('Check the song and version in this guide.')
 const cues=boundedPoints(points,duration,shared,shared?60:5000)
 return {id,title,artist,duration,sheet:true,cues}
}
export function sameSheet(t,g){return !!t.sheet&&!!g.sheet&&t.id===g.id&&t.title===g.title&&t.artist===g.artist&&Math.abs(t.duration-g.duration)<.35}
export function bundleGuide(t,points){
 if(!points.length||points.length>60)throw Error('Share between 1 and 60 saved times.')
 const {id,title,artist,duration,cues}=sheetDetails({...t,points},true)
 const data={id,title,artist,duration,points:cues.map(({time,label})=>({time,label}))}
 const value=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 if(value.length>28000)throw Error('Long guide. Export it from Settings instead.')
 return value
}
export function parseGuide(value){
 if(value.length>28000||!/^[\w-]+$/.test(value))throw Error('Invalid guide.')
 const g=sheetDetails(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)))),true)
 if(!g.cues.length)throw Error('Nothing to import.')
 return g
}
export function readPack(pack){
 if(!['marks1','marks2'].includes(pack.format)||!Array.isArray(pack.tracks)||pack.tracks.length>4000)throw Error('Invalid export.')
 const proposed=pack.format==='marks1'?[]:pack.guides
 if(!Array.isArray(proposed)||proposed.length>4000)throw Error('Invalid guide list.')
 const guides=proposed.map(t=>sheetDetails(t,false))
 const tracks=pack.tracks.map(({id,duration,points})=>{
 if(typeof id!=='string'||!/^(?:night|coast|signal|file:[a-f0-9]{64})$/.test(id)||!Number.isFinite(duration)||duration<1||duration>86400)throw Error('Invalid recording.')
 return {id,duration,points:boundedPoints(points,duration,false)}
 })
 const ids=[...guides,...tracks].map(t=>t.id)
 if(new Set(ids).size!==ids.length)throw Error('Duplicate recording.')
 return {tracks,guides}
}
export function calendar(date,url){
 const toICS=t=>t.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z')
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Song Checkpoints//Reminder//EN','BEGIN:VEVENT','UID:listen-'+date.getTime()+'@songcheckpoints','DTSTAMP:'+toICS(new Date()),'DTSTART:'+toICS(date),'DTEND:'+toICS(new Date(+date+600000)),'SUMMARY:Revisit your checkpoints','DESCRIPTION:Tap the link to open your library. '+url,'URL:'+url,'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:Revisit your checkpoints','END:VALARM','END:VEVENT','END:VCALENDAR',''].map(s=>s.replace(/(.{70})(?=.)/g,'$1\r\n ')).join('\r\n')
}
