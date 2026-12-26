const {test,expect}=require('@playwright/test');
const canonical='https://soundcloud.com/artist/signal-run';
const openCloud=async page=>{
  await page.goto('/');
  await page.locator('#library').tap();
  await page.getByRole('link',{name:/SoundCloud/}).tap();
  await expect(page.getByRole('heading',{name:'SoundCloud'})).toBeVisible();
};
// Use the same published widget methods and events with the original fixture.
// The separate opt-in smoke test exercises the live provider.
async function fixture(page) {
  await page.route('https://soundcloud.com/oembed**',r=>{
    const link=new URL(r.request().url()).searchParams.get('url');
    const id=link?.endsWith('/alternate')?'56':'34';
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      html:'<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F'+id+'"></iframe>'}});
  });
  await page.route('https://w.soundcloud.com/player/?**',r=>r.fulfill({contentType:'text/html',body:'Fixture player'}));
  await page.route('https://w.soundcloud.com/player/api.js',r=>r.fulfill({contentType:'text/javascript',body:
    '('+installFixture.toString()+')();'}));
}
function installFixture(){
  const Widget=iframe=>{
    const id=Number(new URL(new URL(iframe.src).searchParams.get('url')).pathname.split('/').at(-1));
    const events={};let time=0,paused=true;
    const fire=(key,value)=>events[key]?.(value||{currentPosition:time});
    const player={
      bind(name,fn){events[name]=fn;if(name==='READY')setTimeout(()=>fire('READY'),30)},
      unbind(name){delete events[name]},
      getCurrentSound(fn){fn({title:id===56?'Alternate':'Signal Run',user:{username:'Test'},id:window.reportId||id,duration:80000,
        permalink_url:'https://soundcloud.com/artist/'+(id===56?'alternate':'signal-run')})},
      getDuration(fn){fn(window.shortPreview||80000)}, getPosition(fn){fn(time)}, isPaused(fn){fn(paused)},
      seekTo(ms){window.seeks.push(ms);if(!window.stall){
        time=ms;
        // The real widget can emit PLAY on an initial seek even when isPaused() is true.
        if(window.primeOnly){window.primeOnly=false;fire('PLAY');fire('PLAY_PROGRESS')}
        fire('SEEK')
      }},
      play(){paused=false;fire('PLAY')},pause(){paused=true;fire('PAUSE')},
      fire, progress(t){time=t;fire('PLAY_PROGRESS')}
    };
    window.seeks=[];window.fixture=player;return player;
  };
  Widget.Events=Object.fromEntries(['READY','PLAY_PROGRESS','PLAY','PAUSE','FINISH','SEEK','ERROR'].map(n=>[n,n]));
  window.SC={Widget};
}
const load=async(page,link=canonical)=>{
  await page.locator('#link').fill(link);
  await page.getByRole('button',{name:'Open in player',exact:true}).tap();
  await expect(page.locator('#drop')).toBeEnabled({timeout:15000});
};
test('SoundCloud is opt-in, rejects untrusted links locally and goes back to Library',async({page})=>{
  const thirdParty=[];
  page.on('request',r=>{if(new URL(r.url()).hostname.endsWith('soundcloud.com'))thirdParty.push(r.url())});
  await openCloud(page);
  for(const url of ['https://other.test/a/b','https://soundcloud.com/user/sets/song/s-private','https://soundcloud.com/test/track/s-private']){
    await page.locator('#link').fill(url);
    await page.getByRole('button',{name:'Open in player',exact:true}).tap();
    await expect(page.locator('#error')).toBeVisible();
  }
  expect(thirdParty).toEqual([]);
  await page.locator('#back').tap();await expect(page.locator('#library')).toBeVisible();
});
test('drop, rename, nudge, re-open and delete on a SoundCloud recording',async({page})=>{
  await fixture(page);await openCloud(page);await load(page,canonical+'?si=test');
  await page.locator('#play').tap();
  await page.evaluate(()=>fixture.progress(12300));
  await page.locator('#drop').tap();
  await expect(page.locator('#marks')).toContainText('0:12.0');
  await page.locator('.edit').first().tap();
  await page.locator('#label').fill('My cue');
  await page.locator('[data-by="1"]').tap();await page.locator('#save').tap();
  await expect(page.locator('#marks')).toContainText('0:13.0');
  await page.reload();
  await page.locator('.reopen').first().tap();
  await expect(page.locator('#marks')).toContainText('My cue');
  await page.locator('.cue-go').first().tap();
  await expect.poll(()=>page.evaluate(()=>seeks.at(-1))).toEqual(13000);
  await page.locator('.edit').first().tap();await page.locator('#remove').tap();
  await expect(page.locator('#marks')).not.toContainText('My cue');
  await page.reload();await expect(page.locator('.reopen')).toHaveCount(0);
});
test('rapid media commands seek, and changing tracks isolates saved times and late events',async({page})=>{
  await page.addInitScript(()=>{window.controls={};Object.defineProperty(navigator,'mediaSession',
    {value:{setActionHandler(k,f){window.controls[k]=f;}}});});
  await fixture(page);await openCloud(page);await load(page);
  await page.locator('#play').tap();
  for(const t of [8300,16300,32300]){
    await page.evaluate(t=>fixture.progress(t),t);
    await page.locator('#drop').tap();
  }
  await page.evaluate(()=>{fixture.progress(0);fixture.play();window.old=fixture;window.stall=true;
    controls.nexttrack();controls.nexttrack();controls.previoustrack()});
  expect(await page.evaluate(()=>seeks.slice(-3))).toEqual([8000,16000,8000]);
  await page.evaluate(()=>{window.stall=false;fixture.progress(8100)});
  await expect(page.locator('#time')).toHaveText('0:08.1');
  await expect(page.locator('#remote')).toContainText('3');
  await page.locator('#change').tap();await load(page,'https://soundcloud.com/artist/alternate');
  await page.evaluate(()=>{old.progress(32400);old.fire('ERROR')});
  await expect(page.locator('#track-title')).toContainText('Alternate');
  await expect(page.locator('#time')).toHaveText('0:00.0');
  await expect(page.locator('.cue-go')).toHaveCount(0);
});
test('a blocked widget offers retry without losing the input',async({page})=>{
  await openCloud(page);
  await page.route('https://w.soundcloud.com/**',r=>r.abort());
  await page.route('https://soundcloud.com/**',r=>r.abort());
  await page.locator('#link').fill(canonical);await page.locator('#open').tap();
  await expect(page.locator('#error')).toBeVisible({timeout:15000});
  await expect(page.locator('#link')).toHaveValue(canonical);
  await expect(page.locator('#open')).toBeEnabled();
});
test('resolve short links through SoundCloud and leave private tracks closed',async({page})=>{
  await fixture(page);await openCloud(page);
  await load(page,'https://on.soundcloud.com/demo1234?si=tracking');
  await expect(page.locator('#source-link')).toHaveAttribute('href',canonical);
  await page.locator('#change').tap();
  await page.route('https://soundcloud.com/oembed**',r=>r.fulfill({
    headers:{'access-control-allow-origin':'*'},json:{html:
      '<iframe src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F34&amp;secret_token=s-private"></iframe>'}}));
  await page.locator('#link').fill('https://on.soundcloud.com/priv123');
  await page.locator('#open').tap();
  await expect(page.locator('#error')).toContainText('public');
  await expect(page.locator('iframe')).toHaveCount(0);
});
test('the layout fits a compact iPhone, before and after loading',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await fixture(page);await openCloud(page);
  for(const step of ['entry','player','edit']){
    if(step==='player')await load(page);
    if(step==='edit'){await page.locator('#drop').tap();await page.locator('.edit').tap();}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
});
test('Next before first Play stays paused and records the exact time',async({page})=>{
  await fixture(page);await openCloud(page);await load(page);
  await page.evaluate(()=>{window.primeOnly=true});
  await page.locator('#next').tap();
  await expect(page.locator('#time')).toHaveText('0:15.0');
  await expect(page.locator('#play')).toHaveAttribute('aria-label','Play');
  await page.locator('#drop').tap();
  await expect(page.locator('.cue-text')).toHaveText('0:15.0');
  await page.locator('#play').tap();
  await expect(page.locator('#play')).toHaveAttribute('aria-label','Pause');
  await page.locator('#play').tap();
  await expect(page.locator('#play')).toHaveAttribute('aria-label','Play');
  await expect(page.locator('#status')).toHaveText('Paused · 0:15.0 · Tap Play to continue.');
  await page.evaluate(()=>fixture.fire('FINISH'));
  await expect(page.locator('#status')).toContainText('End of track');
  await page.locator('#play').tap();
  await expect(page.locator('#status')).toContainText('Playing');
  await expect(page.locator('#time')).toHaveText('0:00.0');
});
test('an unexpected widget track cannot overwrite saved moments',async({page})=>{
  await fixture(page);await openCloud(page);await load(page);
  await page.locator('#drop').tap();
  await page.evaluate(()=>{window.reportId=56;fixture.play()});
  await expect(page.locator('#error')).toContainText('changed');
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.locator('.reopen')).toContainText('1 checkpoint');
});
test('editing during a short preview preserves marks outside the preview',async({page})=>{
  await fixture(page);await openCloud(page);await load(page);
  await page.evaluate(()=>fixture.progress(56000));
  await page.locator('#drop').tap();await page.locator('#change').tap();
  await page.evaluate(()=>{window.shortPreview=30000});
  await load(page);await expect(page.locator('#artist')).toContainText('Preview');
  await page.locator('#drop').tap();await page.locator('#change').tap();
  await page.evaluate(()=>{window.shortPreview=0});
  await load(page);
  await expect(page.locator('.cue-text')).toHaveText(['0:00.0','0:56.0']);
});
test('a removed or inaccessible track can be forgotten from the device',async({page})=>{
  await fixture(page);await openCloud(page);await load(page);
  await page.locator('#drop').tap();await page.locator('#change').tap();
  const forget=page.getByRole('button',{name:'Forget Signal Run'});
  await forget.tap({timeout:2500});await page.locator('#keep').tap();
  await expect(page.locator('.reopen')).toHaveCount(1);
  await forget.tap();await page.locator('#forget').tap();
  await page.reload();await expect(page.locator('.reopen')).toHaveCount(0);
});
test('paused skips and scrubs update the iPhone clock only after confirmation',async({page})=>{
  await page.addInitScript(()=>{
    window.posts=[];
    Object.defineProperty(window,'webkit',{value:{messageHandlers:{
      checkpointHost:{postMessage:event=>window.posts.push(event)}
    }}});
  });
  await fixture(page);await openCloud(page);await load(page);
  const trace=await page.evaluate(()=>{
    const states=()=>posts.filter(m=>m.kind==='state');
    const timeline=[];
    const note=()=>timeline.push(states().at(-1).position);
    fixture.play();fixture.progress(2200);fixture.pause();note();
    checkpointCommand('next','Remote');note();
    checkpointCommand('next','Remote');note();
    checkpointCommand('scrub','Remote',71);note();
    window.stall=true;
    checkpointCommand('previous','Remote');note();
    fixture.progress(71000);note();
    fixture.progress(0);note();
    return {timeline,paused:!states().at(-1).playing,jumps:posts.filter(m=>m.kind==='jump').length};
  });
  expect(trace).toEqual({timeline:[2.2,17.2,32.2,71,71,71,0],paused:true,jumps:3});
});
