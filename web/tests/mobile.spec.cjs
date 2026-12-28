const { test, expect } = require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
test.beforeEach(async({page})=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.appErrors=errors;
  await page.goto('/');
});
test.afterEach(async({page})=>{expect(page.appErrors).toEqual([])});
async function ready(page){
  await expect(page.locator('#title')).toHaveText('Signal Run');
  await expect(page.locator('#total')).toHaveText('1:20');
}
const elapsed=page=>page.locator('audio').evaluate(a=>a.currentTime);
async function playing(page){
  await expect.poll(async()=>await page.locator('audio').evaluate(a=>!a.paused&&a.readyState>=2)).toBeTruthy();
}
test('actual audio, paused seeks, double press, wrap and resume',async({page})=>{
  await ready(page);
  await page.locator('#play').tap();
  await playing(page);
  await expect.poll(()=>elapsed(page)).toBeGreaterThan(.1);
  await page.locator('#play').tap();
  await page.locator('#next').tap();
  await expect.poll(()=>elapsed(page)).toBeCloseTo(16,1);
  await page.locator('#next').tap();
  await expect.poll(()=>elapsed(page)).toBeCloseTo(32,1);
  await page.locator('#previous').tap();
  await expect.poll(()=>elapsed(page)).toBeCloseTo(16,1);
  await page.locator('#next').tap();
  await page.locator('#next').tap();
  await expect.poll(()=>elapsed(page)).toBeCloseTo(48,1);
  await page.locator('#next').tap();
  await page.locator('#next').tap();
  await expect.poll(()=>elapsed(page)).toBeLessThan(.1);
  await page.locator('#play').tap();
  await playing(page);
});
test('remembers consecutive jumps before Safari permits the first seek',async({page})=>{
  await ready(page);
  await page.locator('audio').evaluate(audio=>{
    const prop=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
    Object.defineProperty(audio,'currentTime',{
      get(){return this.paused ? 0 : prop.get.call(this)},
      set(t){if(!this.paused)prop.set.call(this,t)}
    });
  });
  await page.locator('#next').tap();
  await page.locator('#next').tap();
  await expect(page.locator('#status')).toContainText('Marimba');
  await page.locator('#previous').tap();
  await expect(page.locator('#time')).toHaveText('0:16.0');
  await page.locator('#play').tap();
  await playing(page);
  await expect.poll(()=>elapsed(page)).toBeGreaterThan(16.12);
  expect(await elapsed(page)).toBeLessThan(21);
});
test('prepares the whole wheel test for seeking with a non-streaming host',async({page})=>{
  await ready(page);
  await expect.poll(()=>page.locator('audio').evaluate(a=>a.src.startsWith('blob:') && a.readyState>0)).toBe(true);
  const format=await page.locator('audio').evaluate(async a=>(await fetch(a.src)).headers.get('content-type'));
  expect(format).toBe('audio/mp4');
  await page.locator('#play').tap();
  await playing(page);
  await page.locator('#next').tap();
  await expect.poll(()=>elapsed(page)).toBeGreaterThanOrEqual(15.98);
});
test('falls back to the stream if the local media source fails',async({page})=>{
  await ready(page);
  await page.locator('audio').evaluate(a=>{ a.src='missing-local-audio.m4a'; a.load(); });
  await expect.poll(()=>page.locator('audio').evaluate(a=>a.src.endsWith('SignalRun.m4a') && a.readyState>0)).toBe(true);
  await page.locator('#play').tap();
  await playing(page);
});
test('media session callbacks act on the audio element',async({page})=>{
  await page.addInitScript(()=>{
    const handlers=new Map();
    Object.defineProperty(navigator,'mediaSession',{value:{setActionHandler(name,fn){handlers.set(name,fn)}}});
    window.command=(name,event)=>handlers.get(name)(event);
  });
  await page.reload();await ready(page);
  await page.locator('#play').tap();await playing(page);
  await page.evaluate(()=>{ window.command('pause'); window.command('nexttrack');window.command('nexttrack'); });
  await expect.poll(()=>elapsed(page)).toBeCloseTo(32,1);
  await page.evaluate(()=>window.command('previoustrack'));
  await expect.poll(()=>elapsed(page)).toBeCloseTo(16,1);
  await expect(page.locator('#status')).toContainText('Remote');
  await page.evaluate(()=>window.command('seekto',{seekTime:11}));
  await expect.poll(()=>elapsed(page)).toBeCloseTo(11,1);
  await page.evaluate(()=>window.command('play'));
  await playing(page);
  await page.evaluate(()=>window.command('stop'));
  await expect.poll(()=>elapsed(page)).toBeCloseTo(0,1);
});
test('serializes bursts that revisit an unfinished seek while playing or paused',async({page})=>{
  await ready(page);
  const audio=page.locator('audio');
  await page.locator('#play').tap();await playing(page);
  await audio.evaluate(a=>{
    const time=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
    a.overlaps=[];
    Object.defineProperty(a,'currentTime',{
      get(){return time.get.call(this)},
      set(t){if(this.seeking)this.overlaps.push(t);time.set.call(this,t)}
    });
  });
  for(const paused of [false,true]){
    if(paused)await page.locator('#play').tap();
    // Several commands can arrive without waiting for a decoder callback.
    // The third target revisits the first, the fourth must still win.
    await page.evaluate(()=>{
      for(const id of ['next','next','previous','next'])document.getElementById(id).click();
    });
    expect(await audio.evaluate(a=>a.overlaps)).toEqual([]);
    const target=paused?64:32;
    await expect.poll(()=>audio.evaluate((a,t)=>!a.seeking && a.currentTime>=t-.04 && a.currentTime<t+3,target)).toBe(true);
    expect(await audio.evaluate(a=>a.paused)).toBe(paused);
  }
  await page.locator('#play').tap();
  await expect.poll(()=>elapsed(page)).toBeGreaterThan(64.1);
});
test('drop, name, nudge, preview, persist, delete and restore',async({page})=>{
  await ready(page);
  await page.locator('#drop').tap();
  await expect(page.locator('.cue')).toHaveCount(5);
  await page.locator('.edit').first().tap();
  await page.locator('#label').fill('Soundcheck');
  await page.getByRole('button',{name:'+1s',exact:true}).tap();
  await page.locator('#preview').tap();
  await playing(page);
  await page.locator('#save').tap();
  await expect(page.locator('.cue').first()).toContainText('Soundcheck');
  await expect(page.locator('.cue').first()).toContainText('0:01.0');
  await page.reload();await ready(page);
  await expect(page.locator('.cue').first()).toContainText('Soundcheck');
  await page.locator('.edit').first().tap();
  await page.locator('#remove').tap();
  await expect(page.locator('.cue')).toHaveCount(4);
  await page.locator('.cue-play').nth(1).tap();
  await playing(page);
  await expect.poll(()=>elapsed(page)).toBeGreaterThan(31.9);
});
// A valid 10-second 24 kHz PCM WAV, generated in memory to avoid network fixtures.
function wavFile() {
  const pcmBytes=10*24000*2, buf=Buffer.alloc(44+pcmBytes);
  buf.write('RIFF');buf.writeUInt32LE(36+pcmBytes,4);buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(24000,24);buf.writeUInt32LE(48000,28);
  buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(pcmBytes,40);
  return {name:'My recording.wav',mimeType:'audio/wav',buffer:buf};
}
for (const [name,total,file] of [
    ['My recording','0:10',wavFile()],
    ['SignalSample','0:10',path.resolve(__dirname,'../../AppTests/SignalSample.mp3')],
    ['SignalRun','1:20',path.resolve(__dirname,'../../App/Resources/SignalRun.m4a')]
]) test('store and replay a user-selected file with its own cues: '+name,async({page})=>{
  await ready(page);
  await page.locator('#library').tap();
  await page.locator('#audio-files').setInputFiles(file);
  await expect(page.locator('#title')).toHaveText(name);
  await expect(page.locator('#total')).toHaveText(total);
  await expect(page.locator('#storage')).toBeHidden();
  await expect(page.locator('.cue')).toHaveCount(0);
  await page.locator('#drop').tap();
  await expect(page.locator('.cue')).toHaveCount(1);
  await page.reload();
  await page.locator('#library').tap();
  const replay=page.locator('.pick-track').filter({hasText:name});
  await expect(replay).toBeVisible();
  await replay.tap();
  await expect(page.locator('#title')).toHaveText(name);
  await expect(page.locator('.cue')).toHaveCount(1);
  await page.locator('.cue-play').tap();await playing(page);
  await page.locator('#library').tap();
  await page.locator('.pick-track').filter({hasText:'Signal Run'}).tap();await ready(page);
  await expect(page.locator('.cue')).toHaveCount(4);
});
test('reject a broken file and keep demo usable',async({page})=>{
  await ready(page);
  await page.locator('#library').tap();
  await page.locator('#audio-files').setInputFiles({name:'bad.wav',mimeType:'audio/wav',buffer:Buffer.from('123')});
  await expect(page.locator('#file-status')).toContainText(/couldn.t|can.t|unreadable|unsupported/i);
  await page.locator('#close-library').tap();
  await ready(page);
  await page.locator('#play').tap();
  await playing(page);
});
for(const [width,height] of [[320,568],[375,667],[390,844],[430,932],[844,390],[1024,760]]){
  test('layout '+width+'x'+height,async({page,browserName})=>{
    await page.setViewportSize({width,height});await ready(page);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    for(const id of ['play','next','previous','drop','library']){
      const box=await page.locator('#'+id).boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
      if(height>width) expect(box.y+box.height).toBeLessThanOrEqual(height);
    }
    await page.screenshot({path:'shots/'+browserName+'-'+width+'.png',fullPage:true});
    if(width===390){
      await page.locator('.edit').first().tap();await page.screenshot({path:'shots/'+browserName+'-edit.png'});
      await page.locator('#cancel').tap();await page.locator('#library').tap();await page.screenshot({path:'shots/'+browserName+'-library.png'});
    }
  })
}
