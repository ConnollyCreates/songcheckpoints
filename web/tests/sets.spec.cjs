const {test,expect}=require('@playwright/test');
const url='https://soundcloud.com/nasa/sets/apollo-sounds';
const second='https://soundcloud.com/sample/sets/short';
const pack={format:'checkpoints.v1',name:'From Taylor',tracks:[
  {key:'soundcloud:41',durationMs:80000,points:[{time:10,label:'Build'},{time:35,label:'Break'}]},
  {key:'soundcloud:43',durationMs:80000,points:[{time:22,label:'Reprise'}]}]};
function install(){
  const Widget=iframe=>{
    const src=new URL(iframe.src),id=new URL(src.searchParams.get('url')).pathname.split('/').at(-1);
    const rows=id==='55323442'?[[172374176,13529],[172374177,24862],[172374183,14857],[172374186,5432]]:
      (window.reverseList?[[43,80000],[41,80000],[42,80000]]:[[41,80000],[42,80000],[43,80000]]);
    const list=rows.map(([id,duration],i)=>({id,duration,title:'Same title',user:{username:'Test'},
      last_modified:'2025-12-31T15:26:08Z',permalink_url:'https://soundcloud.com/recording/t-'+id}));
    let reading=false;
    let ix=Number(src.searchParams.get('start_track')||0),time=0,paused=true;
    const events={};
    function fire(name,data={}){events[name]?.({currentPosition:time,soundId:list[ix].id,...data});}
    const api={
      bind(name,fn){events[name]=fn;if(name==='READY')setTimeout(()=>fire(name),20)},
      unbind(name){delete events[name]},
      getSounds(fn){fn(list.map((t,i)=>i>1&&ix!==i?{id:t.id}:t))},
      getCurrentSoundIndex(fn){
        // The real SDK does not re-enter a getter from its own callback.
        if(reading)return;
        reading=true;fn(ix);reading=false;
      },
      getCurrentSound(fn){const item=list[ix];if(window.delayRead)setTimeout(()=>fn(item),window.delayRead);else fn(item)},
      getDuration(fn){fn(list[ix].duration)},getPosition(fn){fn(time)},isPaused(fn){fn(paused)},
      play(){paused=false;fire('PLAY')},pause(){paused=true;fire('PAUSE')},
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
test.beforeEach(async({page})=>{
  await page.route('https://soundcloud.com/oembed**',r=>{
    const link=new URL(r.request().url()).searchParams.get('url');
    const id=link===second?'345':'55323442';
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{title:id==='345'?'Second':'Apollo Sounds',
      html:'<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Fplaylists%2F'+id+'"></iframe>'}});
  });
  await page.route('https://w.soundcloud.com/player/?**',r=>r.fulfill({contentType:'text/html',body:'Test set'}));
  await page.route('https://w.soundcloud.com/player/api.js',r=>r.fulfill({contentType:'text/javascript',body:'('+install.toString()+')();'}));
  await page.goto('/soundcloud.html');
});
async function load(page,link=url){
  await page.locator('#link').fill(link);
  await page.locator('#open').tap();
  await expect(page.locator('#queue')).toBeVisible();
  await expect(page.locator('#drop')).toBeEnabled();
}
async function accept(page){
  await page.locator('#pack-tools summary').tap();
  await page.locator('#pack-json').fill(JSON.stringify(pack));
  await page.locator('#review-pack').tap();
  await expect(page.locator('#pack-summary')).toContainText('2 recordings');
  await page.locator('#accept-pack').tap();
}
test('a public set opens paused and follows provider changes without a second prompt',async({page})=>{
  await load(page);
  await expect(page.locator('#marks')).toContainText('Goodnight');
  await expect(page.locator('#source-info')).toContainText('Example');
  expect(await page.evaluate(()=>window.seeks)).toEqual([]);
  await expect(page.locator('#play')).toHaveAttribute('aria-label','Play');
  await page.locator('#next').tap();
  expect(await page.evaluate(()=>window.seeks)).toEqual([[172374176,2300]]);
  await page.evaluate(()=>fixture.finish());
  await expect(page.locator('#marks')).toContainText('Liftoff');
  await expect(page.locator('#marks')).not.toContainText('Goodnight');
  await page.locator('#marks .cue-play').last().tap();await page.locator('#next').tap();
  await expect(page.locator('#marks')).toContainText('Houston replies');
  await page.locator('#next-song').tap();
  await expect(page.locator('#marks')).not.toContainText('Houston replies');
  await expect(page.locator('#marks')).toContainText('Landing call');
  await page.locator('#prev-song').tap();
  await expect(page.locator('#marks')).toContainText('Houston replies');
  await expect(page.locator('#song-picker')).toHaveValue('2');
  await page.reload();await page.locator('#sets .resume').tap();
  await expect(page.locator('#song-picker')).toHaveValue('2');
  await expect(page.locator('#marks')).toContainText('Houston replies');
  expect(await page.evaluate(()=>window.seeks)).toEqual([]);
});
test('explicitly accepted cues match later playlists, survive a reorder and never leak to the remix',async({page})=>{
  await accept(page);await load(page,second);
  await expect(page.locator('#marks')).toContainText('Break');
  await expect(page.locator('#source-info')).toContainText('From Taylor');
  await page.locator('#next-song').tap();
  await expect(page.locator('#count')).toHaveText('0');
  await expect(page.locator('#source-info')).toContainText('No match');
  await page.locator('#next-song').tap();
  await expect(page.locator('#marks')).toContainText('Reprise');
  await page.locator('#change').tap();
  await page.evaluate(()=>window.reverseList=true);
  await page.locator('#sets .resume').tap();
  await expect(page.locator('#marks')).toContainText('Reprise');
  await expect(page.locator('#song-picker')).toHaveValue('0');
  await page.locator('#drop').tap();
  await expect(page.locator('#count')).toHaveText('2');
  await expect(page.locator('#source-info')).toContainText('My checkpoints');
  await page.locator('#change').tap();
  await page.locator('#sets .forget').tap();
  await expect(page.locator('#sets .resume')).toHaveCount(0);
  await expect(page.locator('#recordings .reopen')).toHaveCount(1);
  await page.reload();
  await page.locator('#pack-tools summary').tap();
  await page.locator('#export-pack').tap();
  const exported=JSON.parse(await page.locator('#pack-json').inputValue());
  expect(exported.tracks.map(t=>t.key)).toEqual(['soundcloud:43']);
  expect(exported.tracks[0].points.map(p=>p.time)).toEqual([0,22]);
  expect(JSON.stringify(exported)).not.toContain('https');
});
test('dismissing examples persists and an old read or open edit cannot touch the new track',async({page})=>{
  await page.locator('#sample-set').tap();
  await expect(page.locator('#marks')).toContainText('Goodnight');
  await page.locator('#toggle-suggestions').tap();await expect(page.locator('#count')).toHaveText('0');
  await page.reload();await page.locator('#sets .resume').tap();await expect(page.locator('#count')).toHaveText('0');
  await page.locator('#toggle-suggestions').tap();
  await page.locator('#marks .edit').first().tap();await expect(page.locator('#edit')).toBeVisible();
  await page.evaluate(()=>{window.delayRead=200;fixture.skip(1);window.delayRead=0;fixture.skip(2)});
  await expect(page.locator('#edit')).not.toBeVisible();
  await expect(page.locator('#marks')).toContainText('Houston replies');
  await page.waitForTimeout(400);
  await expect(page.locator('#marks')).toContainText('Houston replies');
  await page.evaluate(()=>fixture.fire('PLAY_PROGRESS',{soundId:172374176,currentPosition:11000}));
  await expect(page.locator('#time')).not.toHaveText('0:11.0');
});
test('review cannot silently approve modified data or fake authority',async({page})=>{
  await page.locator('#pack-tools summary').tap();
  await page.locator('#pack-json').fill(JSON.stringify({...pack,verified:true}));
  await page.locator('#review-pack').tap();
  await expect(page.locator('#accept-pack')).toBeVisible();
  await page.locator('#pack-json').fill('{');
  await expect(page.locator('#accept-pack')).not.toBeVisible();
  await page.locator('#review-pack').tap();await expect(page.locator('#pack-summary')).toContainText('valid');
  await load(page,second);await expect(page.locator('#count')).toHaveText('0');
});

test('a user-invoked Share action and explicit paste both open the correct set',async({page})=>{
  await page.addInitScript(value=>{window.checkpointIncoming=value},url);
  await page.reload();
  await expect(page.locator('#marks')).toContainText('Goodnight');
  await page.locator('#change').tap();
  await page.evaluate(value=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>value}});
  },second);
  await page.locator('#paste-open').tap();
  await expect(page.locator('#queue-label')).toHaveText(/1 of 3/);
  await expect(page.locator('#count')).toHaveText('0');
});
test('malformed or private shortcut input never leaves the page',async({page})=>{
  const requests=[];
  page.on('request',r=>{if(new URL(r.url()).hostname.endsWith('soundcloud.com'))requests.push(r.url())});
  await page.addInitScript(()=>{window.checkpointIncoming='https://soundcloud.com/artist/sets/drive/s-private'});
  await page.reload();
  await expect(page.locator('#error')).toBeVisible();
  await expect(page.locator('#link')).toHaveValue('');
  expect(requests).toEqual([]);
});
test('creator to listener handoff opens an exact set after review and excludes unrelated marks',async({page,browser})=>{
  await load(page,second);await page.locator('#next').tap();await page.locator('#drop').tap();
  await page.locator('#next-song').tap();await page.locator('#next').tap();await page.locator('#drop').tap();
  await page.locator('#share-set').tap();await expect(page.locator('#invite')).toBeVisible();
  const link=await page.locator('#invite-code').inputValue();
  expect(link).toContain('#cues=');
  const context=await browser.newContext({hasTouch:true,viewport:{width:390,height:844}});
  try{
    // Use an independent recipient with no local marks, app history or consent.
    const receiver=await context.newPage();
    const external=[];
    receiver.on('request',r=>{if(new URL(r.url()).hostname.endsWith('soundcloud.com'))external.push(r.url())});
    await receiver.goto(link);
    await expect(receiver.locator('#incoming')).toBeVisible();
    await expect(receiver.locator('#incoming-summary')).toContainText('2 recordings');
    await expect(receiver.locator('#incoming-link')).toHaveText(second);
    expect(external).toEqual([]);
    expect(await receiver.evaluate(()=>location.hash)).toBe('');
    expect(await receiver.evaluate(()=>localStorage.length)).toBe(0);
    await receiver.locator('#decline').tap();
    expect(await receiver.evaluate(()=>localStorage.length)).toBe(0);
    await receiver.locator('#link').fill(link);
    await receiver.locator('#open').tap();await expect(receiver.locator('#incoming')).toBeVisible();
    await receiver.locator('#decline').tap();
  }finally{await context.close()}
  await page.locator('#close-invite').tap();
  await page.locator('#change').tap();
  await page.evaluate(()=>localStorage.clear());await page.reload();await page.goto(link);
  await page.locator('#receive').tap();
  await expect(page.locator('#queue')).toBeVisible();
  await expect(page.locator('#source-info')).toContainText('Shared');
  await expect(page.locator('#count')).toHaveText('1');
  await page.locator('#next-song').tap();await expect(page.locator('#count')).toHaveText('1');
  await page.locator('#next-song').tap();await expect(page.locator('#count')).toHaveText('0');
});
test('a broken or off-provider invitation fails before fetching a player',async({page})=>{
  const payload=Buffer.from(JSON.stringify({url:'https://outside.test/song',id:'43',pack})).toString('base64url');
  for(const x of ['#cues='+payload,'#cues=abc%20','SC-CUES:abc']){
    await page.locator('#link').fill(x);
    await page.locator('#open').tap();
    await expect(page.locator('#error')).toBeVisible();await expect(page.locator('#incoming')).not.toBeVisible();
    expect(await page.locator('iframe').count()).toBe(0);
  }
});
