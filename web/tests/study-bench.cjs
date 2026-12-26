// Run after "npm run preview". Prints one JSON document with no visitor data.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('@playwright/test');
const {routes,strategies,action,openDesign}=require('./study-routes.cjs');
const baseURL='http://127.0.0.1:48226';
const output=[];
async function run(name,browserType){
  const browser=await browserType.launch({headless:true});
  try{
    for(const [width,height] of [[320,568],[390,844],[430,932]]){
      const page=await browser.newPage({baseURL,viewport:{width,height},isMobile:true,hasTouch:true});
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      const once=async(entry,mode,warm,steps)=>{
        const visibility=[];
        for(const id of steps){
          const el=page.locator(id==='scrub'?'#scrub':'[data-id="'+id+'"]');
          if(await el.count()!==1)throw Error([name,entry,mode,width,id,'missing control'].join(' '));
          const size=await el.evaluate(el=>{
            const r=el.getBoundingClientRect();
            return [document.documentElement.scrollWidth<=innerWidth,r.height,r.width,r.bottom<=innerHeight&&r.top>=0];
          });
          assert.ok(size[0],entry+' horizontal overflow '+width);
          assert.ok(size[1]>=44&&size[2]>=44,entry+' small target '+id+' '+size);
          if(!size[3])visibility.push(id);
          await action(page,id);
        }
        const panel=page.locator('#success');
        if(!await panel.count())throw Error([name,entry,mode,width,'missed goal',await page.locator('body').innerText()].join(' '));
        const actions=Number(await panel.getAttribute('data-actions'));
        assert.equal(actions,steps.length);
        assert.equal(await panel.getAttribute('data-at'),'32');
        assert.equal(await panel.getAttribute('data-errors'),'0');
        output.push({engine:name,width,height,entry,mode,visit:warm?'return':'first',actions,steps,offscreen:visibility,atSeconds:32});
      };
      for(const [entry,entrySteps] of Object.entries(routes)){
        for(const [mode,cueSteps] of Object.entries(strategies)){
          await openDesign(page,entry,mode);
          await once(entry,mode,false,[...entrySteps.slice(0,-1),...cueSteps.slice(1)]);
          await action(page,'repeat');
          const toCue=entry==='follow'?['play-current','switch']:['resume'];
          await once(entry,mode,true,[...toCue,mode==='manual'?'cue-0':'cue-1']);
        }
        console.error('completed',name,width,entry,output.length);
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close()}
}
Promise.allSettled([run('chromium',chromium),run('webkit',webkit)]).then(status=>{
  if(status.some(r=>r.status==='rejected')){console.error(status.map(r=>r.reason));process.exitCode=1;return}
  output.sort((a,b)=>a.engine.localeCompare(b.engine)||a.width-b.width||a.entry.localeCompare(b.entry)||a.mode.localeCompare(b.mode)||a.visit.localeCompare(b.visit));
  console.log(JSON.stringify({format:'playlist-bench.v1',kind:'scripted navigation trials',rows:output},null,2));
});
