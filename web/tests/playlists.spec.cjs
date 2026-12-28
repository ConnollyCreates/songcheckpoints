const {test,expect}=require('@playwright/test')
const base='https://soundcloud.com/realname',first=base+'/sets/first',second=base+'/sets/second'
const listKey='checkpoints/playlist-links/v1',marksKey='checkpoints/sc/v1'
const rows='#imports .openSet'
function install(){
  const Widget=iframe=>{
    const src=new URL(iframe.src),id=new URL(src.searchParams.get('url')).pathname.split('/').at(-1);
    const rows=window.largeQueue?Array.from({length:275},(_,i)=>[i+501,88000]):id==='652'?[[93,150000],[41,80000],[71,85000]]:id==='55323442'?[[172374176,13529],[172374177,24862],[172374183,14857],[172374186,5432]]:
      (window.reverseList?[[43,80000],[41,80000],[42,80000]]:[[41,80000],[42,80000],[43,80000]]);
    const list=rows.map(([id,duration],i)=>({id,duration,title:id===41?'Live opening':id===43?'Finale':'Same title',user:{username:'Test'},
      last_modified:window.audioVersion||'2025-12-31T15:26:08Z',policy:window.blockedId===id?'BLOCK':window.shortPreview?'SNIP':'ALLOW',permalink_url:'https://soundcloud.com/recording/t-'+id}));
    let reading=false;
    let ix=Number(src.searchParams.get('start_track')||0),time=0,paused=true;
    const events={};
    function fire(name,data={}){events[name]?.({currentPosition:time,soundId:list[ix].id,...data});}
    const api={
      bind(name,fn){events[name]=fn;if(name==='READY')setTimeout(()=>fire(name),20)},
      unbind(name){delete events[name]},
      getSounds(fn){fn(list.map((t,i)=>window.holdTitles&&i>1&&ix!==i?{id:t.id}:t))},
      silent(i){ix=i},
      getCurrentSoundIndex(fn){
        // The real SDK does not re-enter a getter from its own callback.
        if(reading)return;
        reading=true;fn(ix);reading=false;
      },
      getCurrentSound(fn){const item=list[ix];if(window.delayRead)setTimeout(()=>fn(item),window.delayRead);else fn(item)},
      getDuration(fn){fn(list[ix].duration)},getPosition(fn){fn(time)},isPaused(fn){fn(paused)},
      play(){if(window.replaceOnPlay)ix=1;paused=false;fire('PLAY')},pause(){paused=true;fire('PAUSE')},
      seekTo(ms){window.seeks.push([list[ix].id,ms]);time=ms;fire('SEEK')},
      skip(i){if(i>=0&&i<list.length){const old=list[ix].id;ix=i;time=0;fire('PAUSE',{soundId:old});api.play()}},
      finish(){const old=list[ix].id;ix++;time=0;fire('FINISH',{soundId:old});api.play()},
      fire
    };
    window.fixture=api;window.seeks=[];return api;
  };
  Widget.Events=Object.fromEntries(['READY','PLAY_PROGRESS','PLAY','PAUSE','FINISH','SEEK','ERROR'].map(n=>[n,n]));
  window.SC={Widget};
}

async function prepare(page){
 page.errors=[]
 page.on('pageerror',error=>page.errors.push(error.message))
 page.external=[]
 await page.route('https://soundcloud.com/oembed**',route=>{
  const link=new URL(route.request().url()).searchParams.get('url')
  page.external.push(link)
  if(link.endsWith('/missing'))return route.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'unavailable'})
  if(link.endsWith('/slow'))return route.abort()
  const short=link.startsWith('https://on.soundcloud.com/')
  const profile=!link.includes('/sets/')&&!short
  const author=profile?link:base
  const id=profile?'10':link===first||short?'651':link===second?'652':link.split('/').at(-1)
  const title=id==='651'?'Morning':id==='652'?'Night':'Playlist '+id
  const description=link===base?'My lists '+first+' and '+second+' plus '+first+' https://soundcloud.com/other/sets/wrong https://unrelated.test/':link.endsWith('/many')?'':undefined
  const kind=profile?'users':'playlists'
  const src='https://w.soundcloud.com/player/?url='+encodeURIComponent('https://api.soundcloud.com/'+kind+'/'+id)
  return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{author_name:'Test',author_url:author,title:title+' by Test',description,html:'<iframe src="'+src+'"></iframe>'}})
 })
 await page.route('https://w.soundcloud.com/player/?**',route=>route.fulfill({contentType:'text/html',body:'Provider fixture'}))
 await page.route('https://w.soundcloud.com/player/api.js',route=>route.fulfill({contentType:'text/javascript',body:'('+install.toString()+')();'}))
 await page.goto('/friends/')
 await expect(page.locator('#open')).toBeEnabled()
}
test.beforeEach(async({page})=>prepare(page))
test.afterEach(async({page})=>expect(page.errors).toEqual([]))
const read=(page,key)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),key)
const ready=async p=>{await expect(p.locator('#player')).toBeVisible();await expect(p.locator('#drop')).toBeEnabled()}
const tap=(p,target)=>p.locator(target).first().tap()
async function search(page,text){
 if(!await page.locator('#link').isVisible())await tap(page,'#addMore')
 await page.locator('#link').fill(text)
 await tap(page,'#open')
}
async function seekAndMark(page,ms){
 await page.evaluate(t=>window.fixture.seekTo(t),ms)
 await tap(page,'#drop')
 await expect(page.locator('#source-info')).toContainText('My checkpoints')
}
test('profile lists only declared and known sets with uploads separate, no network until requested',async({page:p})=>{
 expect(p.external).toEqual([])
 await search(p,'@realname')
 await expect(p.locator('#choices .choice')).toHaveCount(3)
 expect(p.external.sort()).toEqual([base,first,second].sort())
 await expect(p.locator('#choices')).toContainText('Public uploads')
 await tap(p,'#allOptions')
 await expect(p.locator('#commitPicker')).toHaveText('Import 2 playlists')
 await expect(p.locator('#choices [data-key^="users:"]')).toHaveAttribute('aria-pressed','false')
 await tap(p,'#allOptions')
 await tap(p,'#choices [data-key="playlists:651"]')
 await tap(p,'#choices [data-key="playlists:652"]')
 await expect(p.locator('#commitPicker')).toHaveText('Import 2 playlists')
 await tap(p,'#commitPicker')
 await expect(p.locator(rows)).toHaveCount(2)
 await p.reload()
 await expect(p.locator(rows)).toHaveCount(2)
 await expect(p.locator('iframe')).toHaveCount(0)
 await search(p,'https://soundcloud.com/realname/sets/')
 await expect(p.locator('#choices .inList')).toHaveCount(2)
 await tap(p,'#choices [data-key="playlists:651"]')
 await ready(p)
 await expect(p.locator('#track-title')).toHaveText('Live opening')
 await expect(p.locator('#play')).toHaveAttribute('aria-label','Play')
})
test('one tap opens known short links, explicit removal keeps song marks and undo restores shortcut',async({page:p})=>{
 await p.locator('#link').evaluate(el=>{
  const event=new Event('paste',{bubbles:true,cancelable:true})
  Object.defineProperty(event,'clipboardData',{value:{getData:()=>'Listen on SoundCloud https://on.soundcloud.com/QWEert123?si=remove'}})
  el.dispatchEvent(event)
 })
 await ready(p)
 await seekAndMark(p,13000)
 expect((await read(p,listKey))[0].link).toBe('https://on.soundcloud.com/QWEert123')
 await tap(p,'#change')
 await tap(p,'.removeList')
 await expect(p.locator(rows)).toHaveCount(0)
 expect((await read(p,marksKey))['41'].points[0].time).toBe(13)
 await tap(p,'#undo')
 await expect(p.locator(rows)).toHaveCount(1)
 await tap(p,'.removeList')
 await p.reload()
 await expect(p.locator(rows)).toHaveCount(0)
 await search(p,first)
 await ready(p)
 await expect(p.locator('#marks .cue')).toHaveCount(1)
})
test('a saved checkpoint can be edited beside Drop without hunting for its row',async({page:p})=>{
 await p.setViewportSize({width:390,height:690})
 await search(p,first);await ready(p)
 await seekAndMark(p,24000)
 await seekAndMark(p,5000)
 const quick=p.getByRole('button',{name:'Edit saved checkpoint at 0:05.0',exact:true})
 await expect(quick).toBeInViewport({ratio:1})
 await expect(p.locator('#drop')).toBeInViewport({ratio:1})
 const box=await quick.boundingBox()
 expect(box.height).toBeGreaterThanOrEqual(44)
 await quick.tap()
 await expect(p.locator('#edit-time')).toHaveText('0:05.0')
 await tap(p,'[data-by="1"]')
 await p.fill('#label','First verse')
 await tap(p,'#save')
 const revised=p.getByRole('button',{name:'Edit saved checkpoint at 0:06.0',exact:true})
 await expect(revised).toBeInViewport({ratio:1})
 expect((await read(p,marksKey))['41'].points).toEqual([{time:6,label:'First verse'},{time:24,label:''}])
 await revised.tap();await tap(p,'#cancel')
 await expect(p.locator('#edit')).toBeHidden()
 await tap(p,'#next-song')
 await expect(p.locator('#track-title')).toHaveText('Same title')
 await expect(p.locator('#status button')).toHaveCount(0)
 await expect(p.locator('#marks .cue')).toHaveCount(0)
})
test('the quick edit target follows the latest drop and expires on deletion or an error',async({page:p})=>{
 await search(p,first);await ready(p)
 await seekAndMark(p,9500)
 await p.evaluate(()=>{window.oldSave=document.querySelector('#status button')})
 await seekAndMark(p,14700)
 await p.evaluate(()=>window.oldSave?.click())
 await expect(p.locator('#edit')).toBeHidden()
 await p.getByRole('button',{name:'Edit saved checkpoint at 0:14.7',exact:true}).tap()
 await expect(p.locator('#edit-time')).toHaveText('0:14.7')
 await tap(p,'#remove')
 await expect(p.locator('#status button')).toHaveCount(0)
 expect((await read(p,marksKey))['41'].points.map(m=>m.time)).toEqual([9.5])
 await seekAndMark(p,9500)
 await expect(p.locator('#status')).toContainText('Already marked')
 await expect(p.locator('#marks .cue')).toHaveCount(1)
 await expect(p.getByRole('button',{name:'Edit saved checkpoint at 0:09.5'})).toBeVisible()
 await p.evaluate(()=>window.dispatchEvent(new Event('offline')))
 await expect(p.locator('#status button')).toHaveCount(0)
})
test('an earlier remote drop keeps the editor on the chosen checkpoint',async({page:p})=>{
 await p.addInitScript(()=>{
  window.hostLog=[]
  Object.defineProperty(window,'webkit',{configurable:true,value:{messageHandlers:{checkpointHost:{postMessage:m=>window.hostLog.push(m)}}}})
 })
 await p.reload();await search(p,first);await ready(p)
 await seekAndMark(p,18000)
 await p.getByRole('button',{name:'Edit saved checkpoint at 0:18.0',exact:true}).tap()
 await p.fill('#label','Chorus')
 await p.evaluate(()=>{window.fixture.seekTo(4000);window.checkpointCommand('drop','Shortcut')})
 await expect(p.locator('#edit-time')).toHaveText('0:18.0')
 await tap(p,'#save')
 const points=await p.evaluate(()=>JSON.parse(window.hostLog.filter(m=>m.kind==='marks').at(-1).data)['41'].points)
 expect(points).toEqual([{time:4,label:''},{time:18,label:'Chorus'}])
})
test('on a short screen the confirmation remains within reach without moving Drop out of view',async({page:p})=>{
 await p.setViewportSize({width:320,height:500})
 await search(p,first);await ready(p)
 await seekAndMark(p,2000)
 await expect(p.getByRole('button',{name:'Edit saved checkpoint at 0:02.0'})).toBeInViewport({ratio:1})
 await expect(p.locator('#drop')).toBeInViewport({ratio:1})
 await p.getByRole('button',{name:'Edit saved checkpoint at 0:02.0'}).tap()
 await expect(p.locator('#edit-time')).toHaveText('0:02.0')
 await tap(p,'#cancel')
 await expect(p.locator('#edit')).toBeHidden()
})
test('same recording in two lists follows its exact ID, not its title or position',async({page:p})=>{
 await search(p,first+'\n'+second)
 await tap(p,'#allOptions');await tap(p,'#commitPicker')
 await tap(p,'#imports [data-key="playlists:651"]')
 await ready(p)
 await seekAndMark(p,9380)
 await tap(p,'.cue .edit')
 await p.locator('#label').fill('My drop')
 await tap(p,'#save')
 await tap(p,'#change')
 await tap(p,'#imports [data-key="playlists:652"]')
 await ready(p)
 await expect(p.locator('#marks .cue')).toHaveCount(0)
 await expect(p.locator('#queueBody [data-index="1"] .rowCount')).toHaveText('1')
 await tap(p,'#queueBody [data-index="1"]')
 await expect(p.locator('#marks')).toContainText('My drop')
 await tap(p,'.cue-play')
 expect(await p.evaluate(()=>window.seeks.at(-1))).toEqual([41,9380])
 await tap(p,'#change')
 await p.evaluate(()=>window.reverseList=true)
 await tap(p,'#imports [data-key="playlists:651"]')
 await ready(p)
 await expect(p.locator('#song-picker')).toHaveValue('1')
 await expect(p.locator('#marks')).toContainText('My drop')
 await expect(p.locator('#play')).toHaveAttribute('aria-label','Play')
})
test('replaced audio and previews never inherit a mark from a different cut',async({page:p})=>{
 await search(p,first);await ready(p)
 await seekAndMark(p,5250)
 await tap(p,'#change')
 await p.evaluate(()=>window.audioVersion='2026-03-04T00:00:00Z')
 await tap(p,rows);await ready(p)
 await expect(p.locator('#marks .cue')).toHaveCount(0)
 await seekAndMark(p,18220);await tap(p,'#change')
 await p.evaluate(()=>window.audioVersion=null)
 await tap(p,rows);await ready(p)
 await expect(p.locator('#marks .cue')).toHaveCount(1)
 await tap(p,'#marksMode');await tap(p,'.cue-play')
 expect(await p.evaluate(()=>window.seeks.at(-1))).toEqual([41,5250])
 await tap(p,'#change')
 await p.evaluate(()=>window.shortPreview=true)
 await tap(p,rows)
 await expect(p.locator('#artist')).toContainText('Preview')
 await expect(p.locator('#drop')).toBeDisabled()
 await expect(p.locator('#marks .cue')).toHaveCount(0)
})
test('a silent change just before Drop cannot save under the previous song',async({page:p})=>{
 await search(p,first);await ready(p)
 await p.evaluate(()=>{fixture.seekTo(6500);fixture.silent(1);document.querySelector('#drop').click()})
 await expect(p.locator('#song-picker')).toHaveValue('1')
 expect(await read(p,marksKey)).toBeNull()
 await seekAndMark(p,18000)
 expect(Object.keys(await read(p,marksKey))).toEqual(['42'])
})
test('select matches keeps earlier selections and survives a missing playlist',async({page:p})=>{
 const many=Array.from({length:9},(_,i)=>base+'/sets/'+(400+i))
 await search(p,[first,...many,base+'/sets/missing',first].join('\n'))
 await expect(p.locator('#choices button')).toHaveCount(10)
 await expect(p.locator('#profileHelp')).toContainText('1 link')
 await tap(p,'#choices [data-key="playlists:651"]')
 await p.locator('#pickQuery').fill('Playlist 40')
 await tap(p,'#allOptions')
 await expect(p.locator('#commitPicker')).toHaveText('Import 10 playlists')
 await p.locator('#pickQuery').fill('401')
 await tap(p,'#allOptions')
 await tap(p,'#commitPicker')
 await expect(p.locator(rows)).toHaveCount(9)
 await p.locator('#localQuery').fill('morning')
 await expect(p.locator(rows)).toHaveCount(1)
 await expect(p.locator(rows)).toContainText('Morning')
})
test('profile without linked sets never claims a full account import',async({page:p})=>{
 await search(p,'no-playlists')
 await expect(p.locator('#choices button')).toHaveCount(1)
 await expect(p.locator('#profileHelp')).toContainText('No playlist links')
 await expect(p.locator('#viewSets')).toHaveAttribute('href','https://soundcloud.com/no-playlists/sets')
 await tap(p,'#addLink')
 await expect(p.locator('#link')).toBeFocused()
 await search(p,'https://soundcloud.com/realname/sets/private/s-token')
 await expect(p.locator('#error')).toBeVisible()
 expect(p.external.length).toBe(1)
})
test('adding a copied selection keeps already chosen playlists and ignores unrelated anchors',async({page:p})=>{
 await search(p,'realname')
 await tap(p,'#choices [data-key="playlists:651"]')
 await tap(p,'#addLink')
 await p.locator('#link').evaluate((el,base)=>{
  const html='<a href="'+base+'/sets/802">Another</a><a href="'+base+'/sets/803?si=abc">A third</a>'+
   '<a href="https://other.test/sets/fake">Other</a><a href="'+base+'/sets/private/s-abcdef">Skip</a>'
  const e=new Event('paste',{bubbles:true,cancelable:true})
  Object.defineProperty(e,'clipboardData',{value:{getData:type=>type==='text/html'?html:'Another\nA third'}})
  el.dispatchEvent(e)
 },base)
 await expect(p.locator('#commitPicker')).toHaveText('Import 3 playlists')
 await tap(p,'#commitPicker')
 await expect(p.locator(rows)).toHaveCount(3)
 expect((await read(p,listKey)).map(r=>r.id)).toEqual(['651','802','803'])
 expect(p.external.length).toEqual(5)
})
test('native host gets an isolated library, imports old public sets once and routes a share safely',async({page:p})=>{
 await p.addInitScript(link=>{
  window.hostLog=[]
  Object.defineProperty(window,'webkit',{configurable:true,value:{messageHandlers:{checkpointHost:{postMessage:message=>window.hostLog.push(message)}}}})
  window.checkpointCollection=JSON.stringify({sets:[{id:'651',title:'Morning',link,recording:'41',index:0,subtitle:'Test'}]})
 },first)
 await p.reload()
 await expect(p.locator(rows)).toHaveCount(1)
 await expect(p.locator('#examples')).toBeHidden()
 await expect(p.locator('#back')).toHaveAccessibleName('Back to Library')
 await tap(p,'.removeList')
 expect(await p.evaluate(()=>window.hostLog.filter(m=>m.kind==='playlists').map(m=>JSON.parse(m.data).length))).toEqual([1,0])
 await tap(p,'#back')
 expect(await p.evaluate(()=>window.hostLog.at(-1).kind)).toBe('exit')
 await p.addInitScript(()=>{window.checkpointPlaylists='[]';window.checkpointIncoming='https://soundcloud.com/realname/sets/private/s-unlisted'})
 await p.reload()
 await expect(p.locator('#error')).toBeVisible()
 await expect(p.locator(rows)).toHaveCount(0)
 await expect(p.locator('#link')).toHaveValue('')
 expect(p.external.length).toEqual(0)
})
test('long queues show marked recordings and find the current track beyond the first 60',async({page:p})=>{
 await p.evaluate(()=>window.largeQueue=true)
 await search(p,first);await ready(p)
 await expect(p.locator('#queueBody .queueRow')).toHaveCount(60)
 await p.locator('#song-picker').selectOption('224')
 await expect(p.locator('#queue-label')).toContainText('225 of 275')
 await seekAndMark(p,12900)
 await tap(p,'#queueMode');await tap(p,'#withMarks')
 await expect(p.locator('#queueBody .queueRow')).toHaveCount(1)
 await expect(p.locator('#queueBody .queueRow')).toHaveAttribute('data-index','224')
 await p.locator('#queueQuery').fill('unmatched')
 await expect(p.locator('#queueBody .queueRow')).toHaveCount(0)
 await tap(p,'#currentTrack')
 await expect(p.locator('#queueQuery')).toHaveValue('')
 await expect(p.locator('#queueBody [aria-current="true"]')).toBeInViewport()
 await expect(p.locator('#queueBody [aria-current="true"] .rowCount')).toHaveText('1')
 await tap(p,'#change')
 await p.evaluate(()=>window.largeQueue=false);await search(p,second);await ready(p)
 await expect(p.locator('#queueBody .queueRow')).toHaveCount(3)
 await expect(p.locator('#trackFilters')).toBeHidden()
})
test('one unplayable recording leaves the other tracks available and never gets a mark',async({page:p})=>{
 await p.evaluate(()=>window.blockedId=41)
 await search(p,first)
 await expect(p.locator('#track-title')).toHaveText('Track 1 unavailable')
 await expect(p.locator('#drop')).toBeHidden()
 await expect(p.locator('#queueBody .queueRow')).toHaveCount(3)
 await expect(p.locator('[data-index="0"]')).toBeDisabled()
 await tap(p,'[data-index="1"]')
 await ready(p)
 await expect(p.locator('#song-picker')).toHaveValue('1')
 await seekAndMark(p,4200)
 expect(Object.keys(await read(p,marksKey))).toEqual(['42'])
 await tap(p,'#change')
 await expect(p.locator(rows)).toHaveCount(1)
})
test('a provider skipping the chosen track shows what happened and a way to open it',async({page:p})=>{
 await search(p,first);await ready(p)
 await p.evaluate(()=>window.replaceOnPlay=true)
 await tap(p,'#play')
 await expect(p.locator('#providerNotice')).toBeVisible()
 await expect(p.locator('#tryOriginal')).toHaveAttribute('href','https://soundcloud.com/recording/t-41')
 await expect(p.locator('#song-picker')).toHaveValue('1')
 await seekAndMark(p,3800)
 expect(Object.keys(await read(p,marksKey))).toEqual(['42'])
})
test('declining and immediately reopening an invitation keeps the active review intact',async({page:p})=>{
 await search(p,first);await ready(p);await seekAndMark(p,3600)
 await tap(p,'#share-set')
 const url=await p.locator('#invite-code').inputValue()
 expect(url).toContain('#cloud=')
 await tap(p,'#close-invite');await tap(p,'#change')
 await search(p,url)
 await expect(p.locator('#incoming')).toBeVisible()
 const before=p.external.length
 // HTML dialogs fire close on a later frame. A second invitation can already
 // be open when the first one's close fires, including on hash navigation.
 await p.evaluate(url=>new Promise(resolve=>{
   const dialog=document.getElementById('incoming')
   dialog.addEventListener('close',()=>resolve(),{once:true})
   document.getElementById('decline').click()
   document.getElementById('link').value=url
   document.getElementById('form').requestSubmit()
 }),url)
 await expect(p.locator('#incoming')).toBeVisible()
 expect(p.external.length).toBe(before)
 await tap(p,'#receive');await ready(p)
 await expect(p.locator('#track-title')).toHaveText('Live opening')
 await tap(p,'#marksMode')
 await expect(p.locator('#source-info')).toHaveText('My checkpoints')
 await expect(p.locator('#marks')).toContainText('0:03.6')
})

test('cancelling and immediately opening a different removal keeps the new choice',async({page:p})=>{
 await search(p,first);await ready(p);await seekAndMark(p,4500)
 await tap(p,'#next-song')
 await expect(p.locator('#song-picker')).toHaveValue('1')
 await seekAndMark(p,7300);await tap(p,'#change')
 await expect(p.locator('#recordings .forget')).toHaveCount(2)
 await tap(p,'#recordings .forget[aria-label="Forget Live opening"]')
 await p.evaluate(()=>new Promise(resolve=>{
   const dialog=document.getElementById('confirm')
   dialog.addEventListener('close',()=>resolve(),{once:true})
   document.getElementById('keep').click()
   document.querySelector('#recordings .forget[aria-label="Forget Same title"]').click()
 }))
 await expect(p.locator('#forget-title')).toHaveText('Same title')
 await tap(p,'#forget')
 await expect(p.locator('#recordings .forget')).toHaveCount(1)
 expect(Object.keys(await read(p,marksKey))).toEqual(['41'])
})

test('links to the original friends player and legacy invites still work',async({page:p})=>{
 await tap(p,'#examples')
 await expect(p).toHaveURL(/listen\.html(?:#player)?$/)
 await expect(p.locator('#play')).toBeEnabled()
 await p.goto('/friends/#install')
 await expect(p).toHaveURL(/listen\.html(?:#install)?$/)
 await expect(p.getByText('Get Jump45',{exact:true})).toBeVisible()
})
