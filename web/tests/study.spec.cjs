const {test,expect}=require('@playwright/test');
const {routes,strategies,action,openDesign,follow,checkGoal,finishDialog}=require('./study-routes.cjs');
for(const [design,steps] of Object.entries(routes)){
  test('first play and repeat · '+design,async({page})=>{
    await openDesign(page,design,'auto');
    await follow(page,steps);
    await checkGoal(page,steps.length);
    await action(page,'repeat');
    await follow(page,design==='follow'?['play-current','switch','cue-1']:['resume','cue-1']);
    await checkGoal(page,design==='follow'?3:2);
    expect(await page.evaluate(()=>localStorage.getItem('cue-study/v1'))).toBeNull();
  });
}
for(const [mode,steps] of Object.entries(strategies)){
  test('cue decision · '+mode,async({page})=>{
    await openDesign(page,'saved',mode);await follow(page,steps);await checkGoal(page,steps.length);
  });
}
test('same name and length never carry cues into an alternate recording',async({page})=>{
  await openDesign(page,'saved','auto');
  await follow(page,['resume','next-song']);
  await expect(page.locator('#origin')).toContainText('Community');
  await expect(page.getByText('Marimba',{exact:true})).toHaveCount(0);
  await action(page,'next-song');
  await expect(page.locator('#origin')).toContainText('No exact match');
  await expect(page.locator('[data-id^="cue-"]')).toHaveCount(0);
  await action(page,'previous-song');await action(page,'previous-song');
  await expect(page.locator('#origin')).toContainText('Creator');
  await action(page,'cue-0');await expect(page.locator('#feedback')).toContainText('Drums');
  await action(page,'cue-1');await expect(page.locator('#success')).toBeVisible();
  await expect(page.locator('#success')).toHaveAttribute('data-errors','1');
});
test('a paired run hides scores until preference, records failure and can erase data',async({page})=>{
  await page.goto('/playlist-lab.html');
  await page.locator('#pair').selectOption('cues');
  await action(page,'start');
  await expect(page.locator('#study-title')).toContainText('1 of 2');
  await action(page,'resume');
  if(await page.locator('[data-id="apply"]').isVisible())await action(page,'apply');
  await action(page,'cue-1');
  await expect(page.locator('#ease')).toBeVisible();
  await expect(page.locator('#success')).toHaveCount(0);
  await action(page,'ease-5');await action(page,'continue');
  await expect(page.locator('#study-title')).toContainText('2 of 2');
  await action(page,'give-up');await action(page,'ease-1');
  await action(page,'prefer-1');
  await expect(page.locator('#comparison')).toBeVisible();
  await action(page,'home');await page.reload();await action(page,'results');
  await expect(page.locator('#study-total')).toContainText('1 paired');
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('cue-study/v1')));
  expect(stored[0].results.map(r=>r.ok)).toEqual([true,false]);
  expect(stored[0].results.map(r=>r.ease)).toEqual([5,1]);
  expect(new Set(stored[0].results.map(r=>r.mode)).size).toBe(2);
  expect(stored[0].preference).toBe(1);
  await action(page,'clear');await action(page,'confirm-clear');
  await expect(page.locator('#study-total')).toContainText('0 paired');
});
test('denying library access can recover via a shared playlist or cancel privately',async({page})=>{
  await openDesign(page,'browse','auto');
  await follow(page,['library','deny','use-link',...routes.paste]);
  await expect(page.locator('#success')).toBeVisible();
  await action(page,'home');await action(page,'start');
  await action(page,'exit');await finishDialog(page);
  expect(await page.evaluate(()=>localStorage.getItem('cue-study/v1'))).toBeNull();
});
test('compact touch layout, offline fallback and no provider requests',async({page})=>{
  const third=[];
  page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).hostname!=='127.0.0.1')third.push(r.url())});
  // Native WebKit can load media outside the intercepted resource pipeline.
  // Use an absent file to ensure a genuine load failure in both engines.
  await page.route('**/playlist-lab.html',async r=>{
    const response=await r.fetch();
    await r.fulfill({response,body:(await response.text()).replace('SignalRun.m4a','absent.m4a')});
  });
  for(const width of [320,390,430,820]){
    await page.setViewportSize({width,height:715});
    await openDesign(page,'saved','auto');await action(page,'resume');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await action(page,'cue-1');await expect(page.locator('#success')).toBeVisible();
    await expect(page.locator('#sound-state')).toContainText('silent',{ignoreCase:true,timeout:9000});
  }
  expect(third).toEqual([]);
});

test('a second completed pair reverses order, with a portable anonymous export',async({page})=>{
  await page.goto('/playlist-lab.html');
  for(let i=0;i<2;i++){
    await page.locator('#pair').selectOption('handoff');await action(page,'start');
    for(let j=0;j<2;j++){
      await action(page,'share-list');
      if(await page.locator('[data-id="copy"]').count())await follow(page,['copy','switch','paste','open']);
      else await action(page,'extension');
      await action(page,'cue-1');await action(page,'ease-3');
      await action(page,j===0?'continue':'prefer-0');
    }
    await action(page,'home');
  }
  await action(page,'results');
  await expect(page.locator('#study-total')).toContainText('2 paired');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').tap()]);
  const file=JSON.parse(require('node:fs').readFileSync(await download.path(),'utf8'));
  expect(file.pairs.map(s=>s.preference)).toEqual([0,0]);
  expect(file.pairs[0].results.map(r=>r.entry)).toEqual(file.pairs[1].results.map(r=>r.entry).reverse());
  expect(file.pairs[0].results.map(r=>r.actions).sort()).toEqual([3,6]);
  expect(JSON.stringify(file)).not.toMatch(/https?:|userAgent|@|email/);
});
test('a server without byte ranges still plays the chosen 32 second excerpt',async({page})=>{
  const bytes=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../App/Resources/SignalRun.m4a'));
  await page.route('**/SignalRun.m4a',r=>r.fulfill({body:bytes,status:200,contentType:'application/octet-stream'}));
  await openDesign(page,'saved','auto');
  await action(page,'resume');await action(page,'cue-1');
  await expect(page.locator('#sound-state')).toContainText('Playing the demo from 0:32',{timeout:10000});
  const playhead=await page.locator('audio').evaluate(audio=>audio.currentTime);
  expect(playhead).toBeGreaterThanOrEqual(32);expect(playhead).toBeLessThan(36);
});
