(()=>{
'use strict'
const {sourceLink,embedSource}=globalThis.CheckpointCloud
const sc='https://soundcloud.com/',valid=/^[1-9]\d{0,19}$/
const reserved=new Set('discover stream search you charts upload settings stations pages groups tags sets signin messages terms-of-use people playlists tracks likes popular-tracks user privacy go library creators connect login logout'.split(' '))
const clean=(s,n=180)=>String(s??'').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n)
function profile(input){
 if(typeof input!=='string'||input.length>2000)return null
 let v=input.trim().toLowerCase()
 if(/^(?:https?:\/\/)?(?:(?:www|m)\.)?soundcloud\.com\//.test(v)){
  if(/[\\]|\/\.\.?(\/|$)|secret_token/i.test(v))return null
  const match=v.match(/^(?:https?:\/\/)?(?:(?:www|m)\.)?soundcloud\.com\/([a-z0-9_-]{1,150})(?:\/sets)?\/?(?:\?[^#\s]*)?(?:#\S*)?$/)
  if(!match)return null
  v=match[1]
 }else v=v.replace(/^@/,'')
 return /^[a-z0-9_-]{1,150}$/.test(v)&&!reserved.has(v)?sc+v:null
}
function entry(input){
 if(typeof input!=='string'||input.length>75000||/secret_token|[\x00\b]/i.test(input))return null
 const v=input.trim(),handle=profile(v)
 if(handle)return {handle}
 const tokens=v.match(/https?:\/\/[^\s<>"“”]+/gi)||[v]
 if(tokens.length>200)return null
 if(tokens.length===1&&profile(tokens[0]))return {handle:profile(tokens[0])}
 const links=tokens.map(x=>sourceLink(x))
 if(links.some(x=>!x)||!links.length)return null
 return {links:[...new Set(links)]}
}
// A user can copy several links from a note, message or browser selection.
// Accept only full public set permalinks. Never render the pasted HTML.
function copiedPlaylists(html){
 if(typeof html!=='string'||html.length>2000000)return []
 const urls=new Set()
 for(const [_,raw] of html.matchAll(/<a\s[^<>]*?\bhref\s*=\s*["'](https?:\/\/(?:(?:m|www)\.)?soundcloud\.com\/[^"'<> ]+)["']/gi)){
  if(/secret_token|\/s-\w+(?:[?&#]|$)/i.test(raw))continue
  const link=sourceLink(raw.replaceAll('&amp;','&'))
  if(link?.includes('/sets/'))urls.add(link)
  if(urls.size>200)return []
 }
 return [...urls]
}
function imageURL(value){
 if(typeof value!=='string'||value.length>600)return ''
 try{
  const u=new URL(value)
  if(u.protocol!=='https:'||!/^i\d+\.sndcdn\.com$/.test(u.hostname)||u.port||u.username||u.password)return ''
  return u.origin+u.pathname
 }catch{return ''}
}
function userSource(data){
 const src=typeof data?.html==='string'&&data.html.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i)
 if(!src)return null
 try{
  const url=new URL(src[1].replaceAll('&amp;','&'))
  if(url.origin!=='https://w.soundcloud.com'||url.pathname!=='/player/')return null
  const match=(url.searchParams.get('url')||'').match(/^https?:\/\/api\.soundcloud\.com\/users\/([1-9]\d{0,19})$/)
  return match?{kind:'users',id:match[1]}:null
 }catch{return null}
}
function describe(link,data){
 const source=embedSource(data)||userSource(data)
 if(!source)return null
 const ownerLink=profile(data.author_url),url=profile(link)||sourceLink(link)
 if(!url)return null
 const short=!url.startsWith(sc)
 const expected=profile(url)?'users':url.includes('/sets/')?'playlists':'tracks'
 if(!short&&source.kind!==expected)return null
 const owner=(ownerLink||(!short?sc+url.slice(sc.length).split('/')[0]:'')).slice(sc.length)
 if(!short&&owner&&url.split('/')[3].toLowerCase()!==owner)return null
 const author=clean(data.author_name||owner,110)
 let title=clean(data.title,190)
 if(author&&title.endsWith(' by '+author))title=title.slice(0,-author.length-4)
 if(source.kind==='users'&&!ownerLink)return null
 return {key:source.kind+':'+source.id,kind:source.kind,id:source.id,owner,author,title:source.kind==='users'?'Public uploads':title||'Untitled',
   link:source.kind==='users'?ownerLink:url,art:imageURL(data.thumbnail_url)}
}
function safeLoad(raw){
 try{
  const data=JSON.parse(raw)
  if(!Array.isArray(data))return []
  const entries=new Map()
  for(const p of data){
   if(!p||!['playlists','users','tracks'].includes(p.kind)||typeof p.id!=='string'||!valid.test(p.id)||p.key!==p.kind+':'+p.id||entries.has(p.key))continue
   const url=p.kind==='users'?profile(p.link):sourceLink(p.link)
   if(!url||url!==p.link)continue
   if(url.startsWith(sc)&&p.kind!=='users'&&(url.includes('/sets/')!==(p.kind==='playlists')))continue
   const row={key:p.key,kind:p.kind,id:p.id,owner:profile(p.owner)?.slice(sc.length)||'',author:clean(p.author,110),title:clean(p.title,190)||'Untitled',link:url,art:imageURL(p.art)}
   if(valid.test(p.recording)&&Number.isSafeInteger(p.index)&&p.index>=0){row.recording=String(p.recording);row.index=p.index;row.subtitle=clean(p.subtitle)}
   if(Number.isSafeInteger(p.count)&&p.count>0)row.count=p.count
   entries.set(p.key,row)
  }
  return [...entries.values()]
 }catch{return []}
}
function collect(current,options,picked){
 const map=new Map(current.map(item=>[item.key,item]))
 for(const p of options)if(picked.has(p.key))map.set(p.key,{...map.get(p.key),...p})
 return [...map.values()]
}
function itemsFor(saved,owner){return saved.filter(p=>p.kind==='playlists'&&p.owner===owner)}
function curated(owner){
 // A few public-domain spoken-word examples, never presented as a complete feed.
 return owner==='nasa'?['apollo-sounds','mercury-sounds'].map(v=>sc+'nasa/sets/'+v):[]
}
function sameAudio(old,target){
 if(!old||!target)return false
 if(old.preview||target.preview)return !!(old.preview&&target.preview&&old.version===target.version&&Math.abs(old.durationMs-target.durationMs)<=350)
 return (!old.durationMs||Math.abs(old.durationMs-target.durationMs)<=350)&&(!old.version||old.version===target.version)
}
function route(hash){
 if(/^#(?:(?:guide|cues)=[a-zA-Z0-9_-]{1,28000}|(?:install|guides|results|player|files|preferences)|try=[012]-(?:year|once))$/.test(hash))return 'listen.html'+hash
 return null
}
globalThis.MusicCollections=Object.freeze({sc,profile,entry,copiedPlaylists,describe,collect,curated,itemsFor,safeLoad,sameAudio,route,userSource,imageURL,clean})
})()
